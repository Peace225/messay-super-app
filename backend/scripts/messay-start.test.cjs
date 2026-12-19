'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');

const {
  selectMode,
  validateStagingUrl,
  validateHistory,
  validateBaseline,
  MIGRATION,
  CHECKSUM,
  DIRECT_HOST,
  POOLER_HOST
} = require('./messay-start.cjs');

function url(host = DIRECT_HOST) {
  return (
    'postgresql://qa:qa@' +
    host +
    '/neondb?sslmode=require'
  );
}

function staging(overrides = {}) {
  return {
    MESSAY_DEPLOY_ENV: 'staging',
    DATABASE_URL: url(),
    ...overrides
  };
}

function history(overrides = {}) {
  return [{
    migration_name: MIGRATION,
    checksum: CHECKSUM,
    finished: true,
    rolled_back: false,
    ...overrides
  }];
}

test('accept direct staging host', () => {
  assert.equal(selectMode(staging()), 'staging');
});

test('accept staging pooler', () => {
  assert.equal(
    selectMode(staging({
      DATABASE_URL: url(POOLER_HOST)
    })),
    'staging'
  );
});

test('reject missing database URL', () => {
  assert.throws(() => selectMode(staging({
    DATABASE_URL: ''
  })));
});

test('reject production database in staging', () => {
  assert.throws(() => selectMode(staging({
    DATABASE_URL: url('production.example.com')
  })));
});

test('reject incorrect database name', () => {
  assert.throws(() => validateStagingUrl(
    url().replace('/neondb', '/other')
  ));
});

test('reject missing SSL', () => {
  assert.throws(() => validateStagingUrl(
    url().replace('?sslmode=require', '')
  ));
});

test('reject incorrect port', () => {
  assert.throws(() => validateStagingUrl(
    url().replace('/neondb', ':5433/neondb')
  ));
});

test('reject incorrect schema', () => {
  assert.throws(() => validateStagingUrl(
    url() + '&schema=auth'
  ));
});

test('reject host override', () => {
  assert.throws(() => validateStagingUrl(
    url() + '&host=other.example.com'
  ));
});

test('reject wrong direct URL', () => {
  assert.throws(() => selectMode(staging({
    DIRECT_URL: url('other.example.com')
  })));
});

test('reject wrong migration URL', () => {
  assert.throws(() => selectMode(staging({
    MESSAY_STAGING_MIGRATION_URL:
      url('other.example.com')
  })));
});

test('reject staging without explicit mode', () => {
  assert.throws(() => selectMode({
    DATABASE_URL: url()
  }));
});

test('reject staging declared as production', () => {
  assert.throws(() => selectMode({
    MESSAY_DEPLOY_ENV: 'production',
    DATABASE_URL: url()
  }));
});

test('reject unknown deployment mode', () => {
  assert.throws(() => selectMode({
    MESSAY_DEPLOY_ENV: 'unknown'
  }));
});

test('preserve legacy production mode', () => {
  assert.equal(selectMode({
    MESSAY_DEPLOY_ENV: 'production',
    DATABASE_URL: url('production.example.com')
  }), 'legacy');
});

test('accept certified baseline history', () => {
  assert.doesNotThrow(() => validateHistory(history()));
});

test('reject empty history', () => {
  assert.throws(() => validateHistory([]));
});

test('reject duplicate history', () => {
  assert.throws(() => validateHistory([
    ...history(), ...history()
  ]));
});

test('reject wrong migration name', () => {
  assert.throws(() => validateHistory(history({
    migration_name: 'incorrect'
  })));
});

test('reject wrong checksum', () => {
  assert.throws(() => validateHistory(history({
    checksum: 'incorrect'
  })));
});

test('reject unfinished migration', () => {
  assert.throws(() => validateHistory(history({
    finished: false
  })));
});

test('reject rolled back migration', () => {
  assert.throws(() => validateHistory(history({
    rolled_back: true
  })));
});

test('verify installed baseline checksum', () => {
  assert.doesNotThrow(() => validateBaseline());
});
