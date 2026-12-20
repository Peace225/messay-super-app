'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const root = path.resolve(__dirname, '..');

function compile(file) {
  return ts.transpileModule(
    fs.readFileSync(path.join(root, file), 'utf8'),
    {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
    }
  ).outputText;
}

function loadUtility(file) {
  const mod = { exports: {} };

  new Function(
    'require', 'module', 'exports',
    compile(file)
  )(require, mod, mod.exports);

  return mod.exports;
}

const pricing = loadUtility(
  'src/utils/tricyclePricing.ts'
);

const distance = loadUtility(
  'src/utils/distance.ts'
);

const PASSENGER = 'passenger-test';
const DRIVER = 'driver-test';
const CONDUCTEUR = 'conducteur-test';
const COURSE = 'course-test';

function fixture(options = {}) {
  const calls = {
    reads: [],
    writes: [],
    drivers: [],
    transactions: 0,
  };

  const category = options.category ?? 'AUCUN';

  const supplement =
    pricing.BAGGAGE_SUPPLEMENTS[category] ?? 0;

  const current = {
    id: COURSE,
    userId: PASSENGER,
    conducteurId: CONDUCTEUR,
    departAdresse:
      'MESSAY-STAGING-TRICYCLE-TEST: Abidjan',
    statut: 'EN_COURS',
    baggageSize: category,
    basePrice: 500,
    baggageSupplement: supplement,
    prix: 500 + supplement,
    prixFinal: null,
    ...options.course,
  };

  const tx = {
    course: {
      async findFirst(query) {
        calls.reads.push(query);

        if (options.missing) return null;

        return { ...current };
      },

      async updateMany(query) {
        calls.writes.push(query);

        if (options.conflict) {
          return { count: 0 };
        }

        Object.assign(current, query.data);

        return { count: 1 };
      },

      async findUniqueOrThrow() {
        return { ...current };
      },
    },

    conducteur: {
      async update(query) {
        calls.drivers.push(query);

        if (options.driverFailure) {
          throw new Error('Driver update failed');
        }

        return {};
      },
    },
  };

  const prisma = {
    async $transaction(callback) {
      calls.transactions++;

      const snapshot = { ...current };

      try {
        return await callback(tx);
      } catch (error) {
        Object.assign(current, snapshot);
        throw error;
      }
    },
  };

  const env = {
    MESSAY_DEPLOY_ENV: 'staging',
    MESSAY_STAGING_TRICYCLE_COURSES_ENABLED: 'true',
    MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID:
      PASSENGER,
    MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID:
      DRIVER,
    ...options.env,
  };

  function mockedRequire(name) {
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
        default: prisma,
      };
    }

    if (name === '../utils/distance') {
      return distance;
    }

    if (name === '../utils/tricyclePricing') {
      return pricing;
    }

    throw new Error(
      'Unexpected dependency: ' + name
    );
  }

  const mod = { exports: {} };

  new Function(
    'require', 'module', 'exports', 'process',
    compile('src/services/course.service.ts')
  )(
    mockedRequire,
    mod,
    mod.exports,
    { env }
  );

  const service = new mod.exports.CourseService();

  service.getVerifiedConducteur = async () => ({
    id: CONDUCTEUR,
  });

  return {
    calls,
    current,
    finish: (userId = DRIVER) =>
      service.terminerCourse(COURSE, userId),
  };
}

async function rejectWithoutWrite(f, userId) {
  await assert.rejects(
    () => f.finish(userId)
  );

  assert.equal(f.calls.writes.length, 0);
  assert.equal(f.calls.drivers.length, 0);
  assert.equal(f.current.statut, 'EN_COURS');
}

for (const [category, expected] of [
  ['AUCUN', 500],
  ['PETIT', 600],
  ['MOYEN', 700],
  ['GRAND', 1000],
]) {
  test(
    `finalisation ${category} = ${expected} FCFA`,
    async () => {
      const f = fixture({ category });

      const result = await f.finish();

      assert.equal(result.prix, expected);
      assert.equal(result.prixFinal, expected);
      assert.equal(result.statut, 'TERMINEE');

      assert.equal(f.calls.transactions, 1);
      assert.equal(f.calls.reads.length, 1);
      assert.equal(f.calls.writes.length, 1);
      assert.equal(f.calls.drivers.length, 1);

      const read = f.calls.reads[0].where;
      const write = f.calls.writes[0];

      assert.equal(read.id, COURSE);
      assert.equal(read.userId, PASSENGER);
      assert.equal(read.conducteurId, CONDUCTEUR);
      assert.equal(read.statut, 'EN_COURS');

      assert.equal(write.where.prix, expected);
      assert.equal(write.where.prixFinal, null);
      assert.equal(write.where.baggageSize, category);
      assert.equal(write.where.basePrice, 500);
      assert.equal(
        write.where.baggageSupplement,
        expected - 500
      );

      assert.equal(
        write.data.prixFinal,
        expected
      );

      assert.equal(
        f.calls.drivers[0].data.nombreCourses.increment,
        1
      );
    }
  );
}

for (const [label, course] of [
  ['prix initial falsifie', { prix: 1 }],
  ['prix final falsifie', { prixFinal: 999 }],
  ['base falsifiee', { basePrice: 100 }],
  ['supplement falsifie', { baggageSupplement: 999 }],
  ['categorie invalide', { baggageSize: 'FAUX' }],
  ['categorie absente', { baggageSize: null }],
  ['base absente', { basePrice: null }],
  ['supplement absent', { baggageSupplement: null }],
]) {
  test(`refus ${label}`, async () => {
    const f = fixture({ course });
    await rejectWithoutWrite(f);
  });
}

test('conducteur etranger refuse', async () => {
  const f = fixture();
  await rejectWithoutWrite(f, 'foreign-driver');
});

for (const [label, env] of [
  [
    'finalisation desactivee',
    { MESSAY_STAGING_TRICYCLE_COURSES_ENABLED: 'false' },
  ],
  [
    'passager non configure',
    { MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID: '' },
  ],
  [
    'conducteur non configure',
    { MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID: '' },
  ],
  [
    'identites identiques',
    { MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID: PASSENGER },
  ],
]) {
  test(`refus ${label}`, async () => {
    const f = fixture({ env });
    await rejectWithoutWrite(f);
  });
}

test('course introuvable ou deja terminee', async () => {
  const f = fixture({ missing: true });
  await rejectWithoutWrite(f);
});

test('conflit concurrent refuse', async () => {
  const f = fixture({ conflict: true });

  await assert.rejects(() => f.finish());

  assert.equal(f.calls.writes.length, 1);
  assert.equal(f.calls.drivers.length, 0);
  assert.equal(f.current.statut, 'EN_COURS');
});

test('echec conducteur annule la transaction simulee', async () => {
  const f = fixture({ driverFailure: true });

  await assert.rejects(() => f.finish());

  assert.equal(f.current.statut, 'EN_COURS');
  assert.equal(f.current.prixFinal, null);
});

test('prix final coherent preexistant accepte', async () => {
  const f = fixture({
    category: 'GRAND',
    course: { prixFinal: 1000 },
  });

  const result = await f.finish();

  assert.equal(result.prixFinal, 1000);
  assert.equal(result.statut, 'TERMINEE');
});

test('production conserve la finalisation historique', async () => {
  const f = fixture({
    env: { MESSAY_DEPLOY_ENV: 'production' },
    course: {
      baggageSize: null,
      basePrice: null,
      baggageSupplement: null,
      prix: 1850,
    },
  });

  const result = await f.finish();

  assert.equal(f.calls.reads.length, 0);
  assert.equal(result.prix, 1850);
  assert.equal(result.prixFinal, null);
  assert.equal(result.statut, 'TERMINEE');

  assert.equal(
    Object.hasOwn(
      f.calls.writes[0].data,
      'prixFinal'
    ),
    false
  );
});
