const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('../node_modules/typescript');

const PASSENGER = '00000000-0000-4000-8000-000000000001';
const DRIVER = '00000000-0000-4000-8000-000000000002';
const OTHER = '00000000-0000-4000-8000-000000000003';

const LAT = 5.35995;
const LNG = -3.98410;

const source = fs.readFileSync(
  path.join(__dirname, '../src/services/course.service.ts'),
  'utf8'
);

const compiled = ts.transpileModule(source, {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true
  }
}).outputText;

function fixture(options = {}) {
  const calls = {
    users: [],
    drivers: []
  };

  const env = {
    MESSAY_DEPLOY_ENV: 'staging',
    MESSAY_STAGING_TRICYCLE_READS_ENABLED: 'true',
    MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID: PASSENGER,
    MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID: DRIVER,
    ...options.env
  };

  const requester = Object.hasOwn(options, 'requester')
    ? options.requester
    : { role: 'USER', isBlocked: false };

  const rows = options.rows ?? [
    {
      id: 'driver-test',
      userId: DRIVER,
      statut: 'DISPONIBLE',
      disponible: true,
      isAvailable: true,
      isVerified: true,
      positionLatitude: LAT,
      positionLongitude: LNG,
      user: {
        role: 'CONDUCTEUR',
        isBlocked: false
      }
    }
  ];

  const prisma = {
    user: {
      findUnique: async query => {
        calls.users.push(query);
        return requester;
      }
    },
    conducteur: {
      findMany: async query => {
        calls.drivers.push(query);

        const w = query.where;

        return rows.filter(row =>
          (!w.userId || row.userId === w.userId) &&
          row.statut === w.statut &&
          row.disponible === w.disponible &&
          row.isAvailable === w.isAvailable &&
          row.isVerified === w.isVerified &&
          row.positionLatitude !== null &&
          row.positionLongitude !== null &&
          row.user.isBlocked === w.user.isBlocked &&
          (!w.user.role || row.user.role === w.user.role)
        );
      }
    }
  };

  const distanceSource = fs.readFileSync(
    path.join(__dirname, '../src/utils/distance.ts'),
    'utf8'
  );

  const distanceCode = ts.transpileModule(distanceSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText;

  const distanceModule = { exports: {} };

  new Function('module', 'exports', distanceCode)(
    distanceModule,
    distanceModule.exports
  );

  const mod = { exports: {} };

  const pricingSource = fs.readFileSync(
    path.join(__dirname, '../src/utils/tricyclePricing.ts'),
    'utf8'
  );

  const pricingCode = ts.transpileModule(pricingSource, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText;

  const pricingModule = { exports: {} };

  new Function('module', 'exports', pricingCode)(
    pricingModule,
    pricingModule.exports
  );

  function mockedRequire(name) {
    if (name === '../utils/tricyclePricing') {
      return pricingModule.exports;
    }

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
      return { __esModule: true, default: prisma };
    }

    if (name === '../utils/distance') {
      return distanceModule.exports;
    }

    throw new Error('Unexpected import: ' + name);
  }

  new Function(
    'require',
    'module',
    'exports',
    'process',
    compiled
  )(
    mockedRequire,
    mod,
    mod.exports,
    { env }
  );

  return {
    service: new mod.exports.CourseService(),
    calls,
    rows
  };
}

function nearby(f, requester = PASSENGER, radius = 5) {
  return f.service.findNearbyDrivers(
    LAT, LNG, radius, requester
  );
}

async function forbidden(f, requester = PASSENGER) {
  await assert.rejects(
    () => nearby(f, requester),
    error => error.statusCode === 403
  );

  assert.equal(f.calls.drivers.length, 0);
}

test('authorized passenger receives test driver', async () => {
  const f = fixture();
  const result = await nearby(f);

  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'driver-test');
  assert.equal(f.calls.drivers[0].where.userId, DRIVER);
  assert.equal(f.calls.users[0].where.id, PASSENGER);
});

test('foreign passenger forbidden', async () => {
  await forbidden(fixture(), OTHER);
});

test('driver cannot impersonate passenger', async () => {
  await forbidden(fixture(), DRIVER);
});

test('missing requester forbidden', async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.findNearbyDrivers(LAT, LNG, 5),
    error => error.statusCode === 403
  );

  assert.equal(f.calls.drivers.length, 0);
});

test('administrator role forbidden', async () => {
  await forbidden(fixture({
    requester: { role: 'ADMIN', isBlocked: false }
  }));
});

test('blocked passenger forbidden', async () => {
  await forbidden(fixture({
    requester: { role: 'USER', isBlocked: true }
  }));
});

test('unknown passenger forbidden', async () => {
  await forbidden(fixture({ requester: null }));
});

test('disabled staging reads forbidden', async () => {
  await forbidden(fixture({
    env: {
      MESSAY_STAGING_TRICYCLE_READS_ENABLED: 'false'
    }
  }));
});

test('missing passenger configuration forbidden', async () => {
  await forbidden(fixture({
    env: {
      MESSAY_STAGING_TRICYCLE_PASSENGER_USER_ID: ''
    }
  }));
});

test('missing driver configuration forbidden', async () => {
  await forbidden(fixture({
    env: {
      MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID: ''
    }
  }));
});

test('identical staging identities forbidden', async () => {
  await forbidden(fixture({
    env: {
      MESSAY_STAGING_TRICYCLE_DRIVER_USER_ID: PASSENGER
    }
  }));
});

test('foreign driver excluded', async () => {
  const f = fixture();

  f.rows.push({
    ...f.rows[0],
    id: 'foreign-driver',
    userId: OTHER
  });

  const result = await nearby(f);

  assert.equal(result.length, 1);
  assert.equal(result[0].id, 'driver-test');
});

test('blocked driver excluded', async () => {
  const f = fixture();
  f.rows[0].user.isBlocked = true;

  assert.deepEqual(await nearby(f), []);
});

test('unverified driver excluded', async () => {
  const f = fixture();
  f.rows[0].isVerified = false;

  assert.deepEqual(await nearby(f), []);
});

test('unavailable driver excluded', async () => {
  const f = fixture();
  f.rows[0].isAvailable = false;

  assert.deepEqual(await nearby(f), []);
});

test('offline driver excluded', async () => {
  const f = fixture();
  f.rows[0].statut = 'HORS_LIGNE';

  assert.deepEqual(await nearby(f), []);
});

test('incorrect driver role excluded', async () => {
  const f = fixture();
  f.rows[0].user.role = 'USER';

  assert.deepEqual(await nearby(f), []);
});

test('driver without GPS excluded', async () => {
  const f = fixture();
  f.rows[0].positionLatitude = null;

  assert.deepEqual(await nearby(f), []);
});

test('driver outside search radius excluded', async () => {
  const f = fixture();
  f.rows[0].positionLatitude = LAT + 1;

  assert.deepEqual(await nearby(f), []);
});

test('invalid radius rejected before database query', async () => {
  const f = fixture();

  await assert.rejects(
    () => nearby(f, PASSENGER, 31),
    error => error.statusCode === 400
  );

  assert.equal(f.calls.drivers.length, 0);
});

test('invalid coordinates rejected', async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.findNearbyDrivers(
      91, LNG, 5, PASSENGER
    ),
    error => error.statusCode === 400
  );

  assert.equal(f.calls.drivers.length, 0);
});

test('production does not apply staging identity filter', async () => {
  const f = fixture({
    env: {
      MESSAY_DEPLOY_ENV: 'production'
    }
  });

  f.rows.push({
    ...f.rows[0],
    id: 'second-driver',
    userId: OTHER
  });

  const result = await nearby(f, OTHER);

  assert.equal(result.length, 2);
  assert.equal(f.calls.users.length, 0);

  assert.equal(
    Object.hasOwn(
      f.calls.drivers[0].where,
      'userId'
    ),
    false
  );
});

test('production keeps blocked driver protection', async () => {
  const f = fixture({
    env: {
      MESSAY_DEPLOY_ENV: 'production'
    }
  });

  f.rows[0].user.isBlocked = true;

  assert.deepEqual(await nearby(f), []);
});
