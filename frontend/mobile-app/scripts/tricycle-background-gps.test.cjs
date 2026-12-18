const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const file = path.join(
  __dirname,
  '../src/services/tricycleBackgroundGps.ts'
);

const compiled = ts.transpileModule(
  fs.readFileSync(file, 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }
).outputText;

const COURSE = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function setup(options = {}) {
  const calls = [];
  const dialogs = [];
  const storage = new Map();
  let running = false;

  const location = {
    Accuracy: { High: 4 },

    async requestForegroundPermissionsAsync() {
      calls.push('foreground');
      return {
        status: options.foreground || 'granted',
      };
    },

    async requestBackgroundPermissionsAsync() {
      calls.push('background');
      return {
        status: options.background || 'granted',
      };
    },

    async hasStartedLocationUpdatesAsync() {
      return running;
    },

    async startLocationUpdatesAsync() {
      calls.push('start');
      running = true;
    },

    async stopLocationUpdatesAsync() {
      calls.push('stop');
      running = false;
    },
  };

  const modules = {
    '@react-native-async-storage/async-storage': {
      async multiGet(keys) {
        return keys.map(k => [
          k, storage.get(k) ?? null
        ]);
      },

      async multiSet(entries) {
        for (const [k, v] of entries) {
          storage.set(k, v);
        }
      },

      async multiRemove(keys) {
        for (const k of keys) storage.delete(k);
      },
    },

    'expo-location': location,

    'expo-task-manager': {
      defineTask() {},
    },

    'react-native': {
      Platform: {
        OS: options.platform || 'android',
      },

      Alert: {
        alert(title, message, buttons) {
          calls.push('disclosure');
          dialogs.push(buttons);
        },
      },
    },
  };

  const exports = {};

  vm.runInNewContext(compiled, {
    exports,
    require(name) {
      if (!(name in modules)) {
        throw new Error(`Module inattendu: ${name}`);
      }
      return modules[name];
    },
    process: {
      env: {
        EXPO_PUBLIC_API_URL:
          'https://messay-api-staging.onrender.com/api',
        EXPO_PUBLIC_MESSAY_TARGET_ENV: 'staging',
      },
    },
    URL,
    console,
  });

  return {
    calls,
    dialogs,
    storage,
    start: exports.startTricycleBackgroundGps,
    stop: exports.stopTricycleBackgroundGps,

    accept(index = 0) {
      dialogs[index]
        .find(b => b.text === 'Accepter et continuer')
        .onPress();
    },

    refuse(index = 0) {
      dialogs[index]
        .find(b => b.text === 'Refuser')
        .onPress();
    },

    running: () => running,
  };
}

const tick = () => new Promise(
  resolve => setImmediate(resolve)
);

test('01 - Information avant permission Android', async () => {
  const s = setup();
  const pending = s.start(COURSE, 'driver-1');
  await tick();

  assert.deepEqual(s.calls, ['disclosure']);

  s.accept();
  await pending;

  assert.deepEqual(s.calls, [
    'disclosure',
    'foreground',
    'background',
    'start',
  ]);

  assert.equal(s.running(), true);
});

test('02 - Refus du consentement', async () => {
  const s = setup();
  const pending = s.start(COURSE, 'driver-1');
  await tick();

  s.refuse();
  await pending;

  assert.deepEqual(s.calls, ['disclosure']);
  assert.equal(s.running(), false);
});

test('03 - Refus permission foreground', async () => {
  const s = setup({ foreground: 'denied' });
  const pending = s.start(COURSE, 'driver-1');
  await tick();

  s.accept();

  await assert.rejects(pending);

  assert.equal(s.calls.includes('background'), false);
  assert.equal(s.calls.includes('start'), false);
});

test('04 - Refus permission background', async () => {
  const s = setup({ background: 'denied' });
  const pending = s.start(COURSE, 'driver-1');
  await tick();

  s.accept();

  await assert.rejects(pending);

  assert.equal(s.calls.includes('start'), false);
});

test('05 - Arret pendant le consentement', async () => {
  const s = setup();
  const pending = s.start(COURSE, 'driver-1');
  await tick();

  await s.stop();

  s.accept();
  await pending;

  assert.equal(s.calls.includes('foreground'), false);
  assert.equal(s.calls.includes('start'), false);
});

test('06 - Isolation entre conducteurs', async () => {
  const s = setup();

  const first = s.start(COURSE, 'driver-1');
  await tick();
  const second = s.start(COURSE, 'driver-2');

  s.accept(0);

  await first;
  await tick();

  assert.equal(s.dialogs.length, 2);
  assert.equal(s.calls.includes('foreground'), false);

  s.refuse(1);
  await second;

  assert.equal(s.running(), false);
});

test('07 - Isolation entre courses', async () => {
  const s = setup();

  const first = s.start(COURSE, 'driver-1');
  await tick();
  const second = s.start(OTHER, 'driver-1');

  s.accept(0);

  await first;
  await tick();

  assert.equal(s.dialogs.length, 2);
  assert.equal(s.calls.includes('start'), false);

  s.accept(1);
  await second;

  assert.equal(s.running(), true);
  assert.equal(
    s.storage.get('messay:gps:active-course'),
    OTHER
  );
});

test('08 - Arret du GPS actif', async () => {
  const s = setup();

  const pending = s.start(COURSE, 'driver-1');
  await tick();

  s.accept();
  await pending;

  await s.stop();

  assert.equal(s.running(), false);
  assert.equal(
    s.storage.has('messay:gps:active-course'),
    false
  );
  assert.equal(
    s.storage.has('messay:gps:driver-user'),
    false
  );
});

test('09 - Aucun service GPS Android sur iOS', async () => {
  const s = setup({ platform: 'ios' });

  await s.start(COURSE, 'driver-1');

  assert.deepEqual(s.calls, []);
});

test('10 - Identifiant de course invalide', async () => {
  const s = setup();

  await assert.rejects(
    s.start('invalid-course', 'driver-1')
  );

  assert.deepEqual(s.calls, []);
});


test('11 - Ancien GPS arrete avant nouveau consentement', async () => {
  const s = setup();

  const first = s.start(COURSE, 'driver-1');
  await tick();
  s.accept(0);
  await first;

  assert.equal(s.running(), true);

  const second = s.start(OTHER, 'driver-1');
  await tick();

  assert.equal(s.running(), false);
  assert.equal(s.storage.size, 0);

  s.refuse(1);
  await second;

  assert.equal(s.running(), false);
});

test('12 - Ancien GPS arrete si foreground refuse', async () => {
  const options = {};
  const s = setup(options);

  const first = s.start(COURSE, 'driver-1');
  await tick();
  s.accept(0);
  await first;

  options.foreground = 'denied';

  const second = s.start(OTHER, 'driver-1');
  await tick();
  s.accept(1);

  await assert.rejects(second);

  assert.equal(s.running(), false);
  assert.equal(s.storage.size, 0);
});

test('13 - Ancien GPS arrete si background refuse', async () => {
  const options = {};
  const s = setup(options);

  const first = s.start(COURSE, 'driver-1');
  await tick();
  s.accept(0);
  await first;

  options.background = 'denied';

  const second = s.start(OTHER, 'driver-1');
  await tick();
  s.accept(1);

  await assert.rejects(second);

  assert.equal(s.running(), false);
  assert.equal(s.storage.size, 0);
});
