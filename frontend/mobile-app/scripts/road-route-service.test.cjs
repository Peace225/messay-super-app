const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const BASE =
  'https://messay-api-staging.onrender.com/api';

const ORIGIN = {
  latitude: 5.389,
  longitude: -3.984,
};

const DESTINATION = {
  latitude: 5.352,
  longitude: -3.970,
};

const VALID_ROUTE = {
  coordinates: [ORIGIN, DESTINATION],
  distanceMeters: 7070,
  durationSeconds: 684,
};

const compiled = ts.transpileModule(
  fs.readFileSync(
    path.join(
      __dirname,
      '../src/services/roadRouteService.ts'
    ),
    'utf8'
  ),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }
).outputText;

function setup(options = {}) {
  const calls = [];

  let session = {
    isAuthenticated: true,
    accessToken: 'mock-token',
    user: {
      id: 'driver-test-1',
      role: 'CONDUCTEUR',
    },
    ...options.session,
  };

  const api = {
    defaults: {
      baseURL: options.baseURL ?? BASE,
    },

    async post(url, body, config) {
      calls.push({ url, body, config });

      if (options.onPost) {
        await options.onPost({
          setSession(value) {
            session = value;
          },
        });
      }

      if (options.failure) {
        throw new Error('NETWORK_ERROR');
      }

      return {
        data: options.response ?? VALID_ROUTE,
      };
    },
  };

  const exports = {};

  vm.runInNewContext(compiled, {
    exports,

    require(name) {
      if (name === './api') return api;

      if (name === '../store/authStore') {
        return {
          useAuthStore: {
            getState: () => session,
          },
        };
      }

      throw new Error(`Module inattendu: ${name}`);
    },

    process: {
      env: {
        EXPO_PUBLIC_MESSAY_TARGET_ENV:
          options.environment ?? 'staging',
      },
    },

    console,
    AbortController,
  });

  return {
    calls,
    service: exports.roadRouteService,
    isCoordinate: exports.isRoadCoordinate,
    isRoute: exports.isRoadRoute,
  };
}

test('01 - Itineraire valide', async () => {
  const s = setup();

  const result = await s.service.getRoute(
    ORIGIN,
    DESTINATION
  );

  assert.equal(result.distanceMeters, 7070);
  assert.equal(result.durationSeconds, 684);
  assert.equal(s.calls.length, 1);
  assert.equal(
    s.calls[0].url,
    '/itineraires/route'
  );
  assert.equal(
    s.calls[0].config.timeout,
    20000
  );
});

test('02 - Refus environnement production', async () => {
  const s = setup({
    environment: 'production',
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_STAGING_ONLY/
  );

  assert.equal(s.calls.length, 0);
});

test('03 - Refus URL non STAGING', async () => {
  const s = setup({
    baseURL: 'https://example.invalid/api',
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_STAGING_ONLY/
  );

  assert.equal(s.calls.length, 0);
});

test('04 - Latitude invalide', async () => {
  const s = setup();

  await assert.rejects(
    s.service.getRoute(
      { latitude: 91, longitude: 0 },
      DESTINATION
    ),
    /MESSAY_ROUTING_INVALID_COORDINATES/
  );

  assert.equal(s.calls.length, 0);
});

test('05 - Longitude invalide', async () => {
  const s = setup();

  await assert.rejects(
    s.service.getRoute(
      ORIGIN,
      { latitude: 0, longitude: 181 }
    ),
    /MESSAY_ROUTING_INVALID_COORDINATES/
  );

  assert.equal(s.calls.length, 0);
});

test('06 - Coordonnees non finies', () => {
  const s = setup();

  assert.equal(
    s.isCoordinate({
      latitude: NaN,
      longitude: 0,
    }),
    false
  );

  assert.equal(
    s.isCoordinate({
      latitude: 0,
      longitude: Infinity,
    }),
    false
  );
});

test('07 - Points identiques', async () => {
  const s = setup();

  await assert.rejects(
    s.service.getRoute(ORIGIN, ORIGIN),
    /MESSAY_ROUTING_IDENTICAL_POINTS/
  );

  assert.equal(s.calls.length, 0);
});

test('08 - Session non authentifiee', async () => {
  const s = setup({
    session: {
      isAuthenticated: false,
      accessToken: null,
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_UNAUTHORIZED/
  );

  assert.equal(s.calls.length, 0);
});

test('09 - Role non autorise', async () => {
  const s = setup({
    session: {
      user: {
        id: 'admin-test',
        role: 'ADMIN',
      },
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_UNAUTHORIZED/
  );

  assert.equal(s.calls.length, 0);
});

test('10 - Annulation avant requete', async () => {
  const s = setup();
  const controller = new AbortController();

  controller.abort();

  await assert.rejects(
    s.service.getRoute(
      ORIGIN,
      DESTINATION,
      controller.signal
    ),
    /MESSAY_ROUTING_CANCELLED/
  );

  assert.equal(s.calls.length, 0);
});

test('11 - Annulation pendant requete', async () => {
  const controller = new AbortController();

  const s = setup({
    onPost() {
      controller.abort();
    },
  });

  await assert.rejects(
    s.service.getRoute(
      ORIGIN,
      DESTINATION,
      controller.signal
    ),
    /MESSAY_ROUTING_SESSION_CHANGED/
  );

  assert.equal(
    s.calls[0].config.signal,
    controller.signal
  );
});

test('12 - Changement de compte', async () => {
  const s = setup({
    onPost({ setSession }) {
      setSession({
        isAuthenticated: true,
        accessToken: 'other-token',
        user: {
          id: 'driver-test-2',
          role: 'CONDUCTEUR',
        },
      });
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_SESSION_CHANGED/
  );
});

test('13 - Deconnexion pendant requete', async () => {
  const s = setup({
    onPost({ setSession }) {
      setSession({
        isAuthenticated: false,
        accessToken: null,
        user: null,
      });
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_SESSION_CHANGED/
  );
});

test('14 - Trace invalide', async () => {
  const s = setup({
    response: {
      ...VALID_ROUTE,
      coordinates: [ORIGIN],
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_INVALID_RESPONSE/
  );
});

test('15 - Distance negative', async () => {
  const s = setup({
    response: {
      ...VALID_ROUTE,
      distanceMeters: -1,
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_INVALID_RESPONSE/
  );
});

test('16 - Duree invalide', async () => {
  const s = setup({
    response: {
      ...VALID_ROUTE,
      durationSeconds: NaN,
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_INVALID_RESPONSE/
  );
});

test('17 - Erreur reseau sans trajet fictif', async () => {
  const s = setup({ failure: true });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /NETWORK_ERROR/
  );

  assert.equal(s.calls.length, 1);
});

test('18 - Coordonnees invalides dans le trace', async () => {
  const s = setup({
    response: {
      ...VALID_ROUTE,
      coordinates: [
        ORIGIN,
        { latitude: 100, longitude: 0 },
      ],
    },
  });

  await assert.rejects(
    s.service.getRoute(ORIGIN, DESTINATION),
    /MESSAY_ROUTING_INVALID_RESPONSE/
  );
});
