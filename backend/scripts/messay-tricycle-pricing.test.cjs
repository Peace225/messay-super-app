const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('../node_modules/typescript');

function load(file, mockedRequire = require, env = {}) {
  const source = fs.readFileSync(
    path.join(__dirname, '../src', file),
    'utf8'
  );

  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true
    }
  }).outputText;

  const mod = { exports: {} };

  new Function(
    'require', 'module', 'exports', 'process',
    compiled
  )(
    mockedRequire, mod, mod.exports, { env }
  );

  return mod.exports;
}

const pricing = load('utils/tricyclePricing.ts');
const distance = load('utils/distance.ts');

const PASSENGER =
  '00000000-0000-4000-8000-000000000001';

const DRIVER =
  '00000000-0000-4000-8000-000000000002';

const MARKER = 'MESSAY-STAGING-TRICYCLE-TEST:';

const categories = [
  ['AUCUN', 500],
  ['PETIT', 600],
  ['MOYEN', 700],
  ['GRAND', 1000]
];

for (const [category, expected] of categories) {
  test(`tarif ${category} = ${expected} FCFA`, () => {
    assert.equal(
      pricing.calculateTricyclePrice(category),
      expected
    );
  });
}

for (const [index, invalid] of [
  null, undefined, '', 'INVALID',
  '__proto__', 'constructor', -100, 0, {}, []
].entries()) {
  test(`categorie invalide refusee ${index}`, () => {
    assert.throws(
      () => pricing.calculateTricyclePrice(invalid)
    );
  });
}

function fixture(options = {}) {
  const calls = {
    created: [],
    tariffs: 0,
    transactions: 0,
    activeChecks: []
  };

  const tariff = {
    prixBase: 500,
    prixParKm: 200,
    prixParMinute: 50,
    fraisService: 0.15
  };

  const prisma = {
    user: {
      findFirst: async ({ where }) => options.approved?.includes(where.id) ? { id: where.id } : null,
      findUnique: async () => ({
        role: 'USER',
        isBlocked: options.blocked ?? false
      })
    },
    tarifCourse: {
      findFirst: async () => {
        calls.tariffs++;
        return tariff;
      }
    },
    course: {
      count: async ({ where }) => {
        calls.activeChecks.push(where.userId);
        return options.activeByUser?.[where.userId] ?? options.active ?? 0;
      },
      create: async ({ data }) => {
        calls.created.push(data);
        return { id: 'course-test', ...data };
      }
    },
    $queryRaw: async () => [{ acquired: 1 }],
    $transaction: async callback => {
      calls.transactions++;
      return callback(prisma);
    }
  };

  const env = {
    MESSAY_DEPLOY_ENV: 'staging',
    MESSAY_STAGING_TRICYCLE_COURSES_ENABLED: 'true',
    MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID: PASSENGER,
    MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID: DRIVER,
    ...options.env
  };

  const { CourseService } = load(
    'services/course.service.ts',
    name => {
      if (name === '../config/messayTricycleAccess') {
        const policy = { exports: {} };
        const source = fs.readFileSync(path.join(__dirname, '../src/config/messayTricycleAccess.ts'), 'utf8');
        const code = ts.transpileModule(source, { compilerOptions: {
          module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022
        }}).outputText;
        new Function('module', 'exports', 'process', code)(policy, policy.exports, { env });
        return policy.exports;
      }
      if (name === '../config/database') {
        return {
          __esModule: true,
          default: prisma
        };
      }

      if (name === '../utils/distance') {
        return distance;
      }

      if (name === '../utils/tricyclePricing') {
        return pricing;
      }

      throw new Error('Unexpected import: ' + name);
    },
    env
  );

  return {
    service: new CourseService(),
    calls,
    tariff
  };
}

function input(category, delta = 0.01) {
  return {
    departLatitude: 5.35995,
    departLongitude: -3.98410,
    departAdresse: MARKER + ' Cocody',
    destinationLatitude: 5.35995 + delta,
    destinationLongitude: -3.98410,
    destinationAdresse: 'Destination TEST',
    baggageSize: category
  };
}

for (const [category, expected] of categories) {
  for (const delta of [0.01, 0.05, 0.15]) {
    test(
      `course ${category} distance ${delta} prix ${expected}`,
      async () => {
        const f = fixture();

        const course = await f.service.createCourse(
          PASSENGER,
          input(category, delta)
        );

        assert.equal(course.prix, expected);
        assert.equal(f.calls.created.length, 1);
        assert.equal(f.calls.created[0].prix, expected);
        assert.equal(course.baggageSize, category);
        assert.equal(course.basePrice, 500);
        assert.equal(
          course.baggageSupplement,
          expected - 500
        );
        assert.equal(f.calls.tariffs, 0);
        assert.equal(f.calls.transactions, 1);
        assert.ok(course.distance > 0);
      }
    );
  }
}

test('prix arbitraire du client ignore', async () => {
  const f = fixture();

  const course = await f.service.createCourse(
    PASSENGER,
    {
      ...input('GRAND'),
      prix: 1,
      prixFinal: 1,
      estimatedPrice: 1
    }
  );

  assert.equal(course.prix, 1000);
  assert.equal(f.calls.created[0].prix, 1000);
  assert.equal(f.calls.created[0].prixFinal, undefined);
});

test('bagage absent refuse', async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.createCourse(
      PASSENGER, input(undefined)
    ),
    error => error.statusCode === 400
  );

  assert.equal(f.calls.created.length, 0);
});

test('bagage falsifie refuse', async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.createCourse(
      PASSENGER, input('__proto__')
    ),
    error => error.statusCode === 400
  );

  assert.equal(f.calls.created.length, 0);
});

test('passager etranger refuse', async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.createCourse(
      DRIVER, input('AUCUN')
    ),
    error => error.statusCode === 403
  );

  assert.equal(f.calls.created.length, 0);
});

test('passager bloque refuse', async () => {
  const f = fixture({ blocked: true });

  await assert.rejects(
    () => f.service.createCourse(
      PASSENGER, input('AUCUN')
    ),
    error => error.statusCode === 403
  );

  assert.equal(f.calls.created.length, 0);
});

test('course active interdit une nouvelle commande', async () => {
  const f = fixture({ active: 1 });

  await assert.rejects(
    () => f.service.createCourse(
      PASSENGER, input('PETIT')
    ),
    error => error.statusCode === 409
  );

  assert.equal(f.calls.created.length, 0);
});

test('production conserve le calcul historique', async () => {
  const f = fixture({
    env: { MESSAY_DEPLOY_ENV: 'production' }
  });

  const course = await f.service.createCourse(
    PASSENGER, input(undefined)
  );

  assert.equal(
    course.prix,
    distance.calculateCoursePrice(
      course.distance,
      course.dureeEstimee,
      f.tariff
    )
  );

  assert.equal(course.baggageSize, undefined);
  assert.equal(course.basePrice, undefined);
  assert.equal(course.baggageSupplement, undefined);
  assert.equal(f.calls.tariffs, 1);
  assert.equal(f.calls.transactions, 0);
});

test('multi: deux passagers distincts, tarif fixe et verrou par propriétaire', async () => {
  const second = '00000000-0000-4000-8000-000000000003';
  const stranger = '00000000-0000-4000-8000-000000000004';
  const opts = {
    approved: [PASSENGER, second],
    env: {
      MESSAY_STAGING_TRICYCLE_MULTI_TESTERS_ENABLED:'true',
      MESSAY_STAGING_PERSISTENT_ACCESS_ENABLED:'true',
      MESSAY_DEMO_ENABLED:'true'
    }
  };
  const f = fixture(opts);
  assert.equal((await f.service.createCourse(PASSENGER, input('PETIT'))).prix, 600);
  assert.equal((await f.service.createCourse(second, input('GRAND'))).prix, 1000);
  assert.deepEqual(f.calls.activeChecks, [PASSENGER, second]);
  assert.deepEqual(f.calls.created.map(c => c.userId), [PASSENGER, second]);
  await assert.rejects(() => f.service.createCourse(stranger, input('AUCUN')), e => e.statusCode === 403);
  const active = fixture({...opts, activeByUser: {[PASSENGER]:1}});
  await assert.rejects(() => active.service.createCourse(PASSENGER, input('PETIT')), e => e.statusCode === 409);
  await active.service.createCourse(second, input('MOYEN'));
  assert.equal(active.calls.created.length, 1);
});
