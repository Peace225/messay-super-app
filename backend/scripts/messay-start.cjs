'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawn } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..');

const MIGRATION = '20261219000000_messay_baseline';

const CHECKSUM =
  '014050871ca89f27825a26eb3a97fd94fc' +
  'bd84cd2bff6f6cfd9293a93e1839bf';

const DIRECT_HOST =
  'ep-dark-rice-bgysljaa.c-9.eu-central-1.aws.neon.tech';

const POOLER_HOST =
  'ep-dark-rice-bgysljaa-pooler.c-9.eu-central-1.aws.neon.tech';

const HOSTS = new Set([
  DIRECT_HOST,
  POOLER_HOST
]);

function requireCondition(condition, code) {
  if (!condition) throw new Error(code);
}

function parseDatabaseUrl(value) {
  requireCondition(
    typeof value === 'string' && value.length > 0,
    'MESSAY_DATABASE_URL_MISSING'
  );

  let url;

  try {
    url = new URL(value);
  } catch {
    throw new Error('MESSAY_DATABASE_URL_INVALID');
  }

  requireCondition(
    ['postgresql:', 'postgres:'].includes(url.protocol),
    'MESSAY_DATABASE_PROTOCOL_INVALID'
  );

  return url;
}

function validateStagingUrl(value) {
  const url = parseDatabaseUrl(value);

  requireCondition(
    HOSTS.has(url.hostname),
    'MESSAY_STAGING_DATABASE_HOST_INVALID'
  );

  requireCondition(
    url.pathname === '/neondb',
    'MESSAY_STAGING_DATABASE_NAME_INVALID'
  );

  requireCondition(
    !url.port || url.port === '5432',
    'MESSAY_STAGING_DATABASE_PORT_INVALID'
  );

  requireCondition(
    ['require', 'verify-ca', 'verify-full'].includes(
      url.searchParams.get('sslmode')
    ),
    'MESSAY_STAGING_SSL_REQUIRED'
  );

  const parameters = new Set();

  for (const [key] of url.searchParams) {
    const normalized = key.toLowerCase();

    requireCondition(
      !parameters.has(normalized),
      'MESSAY_STAGING_DUPLICATE_PARAMETER'
    );

    parameters.add(normalized);
  }

  const schema = url.searchParams.get('schema');

  requireCondition(
    schema === null || schema === 'public',
    'MESSAY_STAGING_SCHEMA_INVALID'
  );

  requireCondition(
    !parameters.has('host') &&
    !parameters.has('hostaddr') &&
    !parameters.has('options'),
    'MESSAY_STAGING_DATABASE_OVERRIDE_FORBIDDEN'
  );

  return url;
}

function selectMode(env) {
  const mode = env.MESSAY_DEPLOY_ENV;

  if (mode === 'staging') {
    validateStagingUrl(env.DATABASE_URL);

    if (env.DIRECT_URL) {
      validateStagingUrl(env.DIRECT_URL);
    }

    if (env.MESSAY_STAGING_MIGRATION_URL) {
      validateStagingUrl(
        env.MESSAY_STAGING_MIGRATION_URL
      );
    }

    return 'staging';
  }

  requireCondition(
    !mode || mode === 'production',
    'MESSAY_DEPLOY_ENV_INVALID'
  );

  for (const key of [
    'DATABASE_URL',
    'DIRECT_URL',
    'MESSAY_STAGING_MIGRATION_URL'
  ]) {
    if (!env[key]) continue;

    const url = parseDatabaseUrl(env[key]);

    requireCondition(
      !HOSTS.has(url.hostname),
      'MESSAY_STAGING_REQUIRES_EXPLICIT_ENV'
    );
  }

  return 'legacy';
}

function validateHistory(rows) {
  requireCondition(
    Array.isArray(rows) && rows.length === 1,
    'MESSAY_STAGING_HISTORY_INVALID'
  );

  const row = rows[0];

  requireCondition(
    row.migration_name === MIGRATION,
    'MESSAY_STAGING_MIGRATION_INVALID'
  );

  requireCondition(
    row.checksum === CHECKSUM,
    'MESSAY_STAGING_CHECKSUM_INVALID'
  );

  requireCondition(
    row.finished === true &&
    row.rolled_back === false,
    'MESSAY_STAGING_MIGRATION_INCOMPLETE'
  );
}

function validateBaseline() {
  const directory = path.join(
    ROOT, 'prisma-staging', 'migrations'
  );

  const migrations = fs.readdirSync(
    directory,
    { withFileTypes: true }
  ).filter(entry => entry.isDirectory())
    .map(entry => entry.name);

  requireCondition(
    migrations.length === 1 &&
    migrations[0] === MIGRATION,
    'MESSAY_STAGING_MIGRATION_FILES_INVALID'
  );

  const file = path.join(
    directory, MIGRATION, 'migration.sql'
  );

  const checksum = crypto
    .createHash('sha256')
    .update(fs.readFileSync(file))
    .digest('hex');

  requireCondition(
    checksum === CHECKSUM,
    'MESSAY_STAGING_BASELINE_FILE_INVALID'
  );
}

async function verifyStagingDatabase() {
  const { PrismaClient } = require('@prisma/client');

  const prisma = new PrismaClient({
    datasourceUrl: process.env.DATABASE_URL
  });

  try {
    await prisma.$transaction(async tx => {
      await tx.$executeRaw`
        SET TRANSACTION READ ONLY
      `;

      const context = await tx.$queryRaw`
        SELECT
          current_database() AS database_name,
          current_setting(
            'transaction_read_only'
          ) AS read_only,
          to_regclass(
            'public._prisma_migrations'
          ) IS NOT NULL AS history_exists
      `;

      requireCondition(
        context.length === 1 &&
        context[0].database_name === 'neondb' &&
        context[0].read_only === 'on',
        'MESSAY_STAGING_DATABASE_CONTEXT_INVALID'
      );

      requireCondition(
        context[0].history_exists === true,
        'MESSAY_STAGING_HISTORY_MISSING'
      );

      const rows = await tx.$queryRaw`
        SELECT
          migration_name,
          checksum,
          finished_at IS NOT NULL AS finished,
          rolled_back_at IS NOT NULL AS rolled_back
        FROM public._prisma_migrations
      `;

      validateHistory(rows);

      const counts = await tx.$queryRaw`
        SELECT count(*)::integer AS total
        FROM pg_tables
        WHERE schemaname IN (
          'public', 'auth', 'messay_demo'
        )
        AND NOT (
          schemaname = 'public'
          AND tablename = '_prisma_migrations'
        )
      `;

      requireCondition(
        counts[0]?.total === 64,
        'MESSAY_STAGING_TABLE_COUNT_INVALID'
      );
    }, {
      maxWait: 10000,
      timeout: 20000
    });

  } finally {
    await prisma.$disconnect();
  }
}

let shutdownSignal = null;

function execute(command, args) {
  return new Promise((resolve, reject) => {
    if (shutdownSignal) {
      resolve(false);
      return;
    }

    const child = spawn(command, args, {
      cwd: ROOT,
      env: process.env,
      stdio: 'inherit'
    });

    let settled = false;

    const cleanup = () => {
      process.removeListener('SIGTERM', onTerm);
      process.removeListener('SIGINT', onInt);
    };

    const finish = (error, value) => {
      if (settled) return;

      settled = true;
      cleanup();

      if (error) reject(error);
      else resolve(value);
    };

    const forward = signal => {
      shutdownSignal = shutdownSignal || signal;

      try {
        child.kill(signal);
      } catch {
        finish(
          new Error('MESSAY_START_SIGNAL_FAILED')
        );
      }
    };

    const onTerm = () => forward('SIGTERM');
    const onInt = () => forward('SIGINT');

    process.on('SIGTERM', onTerm);
    process.on('SIGINT', onInt);

    child.once('error', () => {
      finish(
        new Error('MESSAY_START_COMMAND_FAILED')
      );
    });

    child.once('close', (code, signal) => {
      if (shutdownSignal) {
        process.exitCode =
          code !== null && code !== 0
            ? code
            : signal === 'SIGTERM'
              ? 143
              : signal === 'SIGINT'
                ? 130
                : 0;

        finish(null, false);
        return;
      }

      if (code !== 0 || signal) {
        finish(
          new Error('MESSAY_START_COMMAND_FAILED')
        );
        return;
      }

      finish(null, true);
    });
  });
}

async function main() {
  const mode = selectMode(process.env);

  if (mode === 'staging') {
    validateBaseline();
    await verifyStagingDatabase();

    console.log(
      '[MESSAY] STAGING baseline verified.'
    );

    console.log(
      '[MESSAY] Automatic migrations disabled.'
    );

  } else {
    const migrated = await execute(
      process.execPath,
      [
        require.resolve('prisma/build/index.js'),
        'migrate',
        'deploy'
      ]
    );

    if (!migrated) return;
  }

  await execute(
    process.execPath,
    ['dist/server.js']
  );
}

module.exports = {
  execute,
  selectMode,
  validateStagingUrl,
  validateHistory,
  validateBaseline,
  MIGRATION,
  CHECKSUM,
  DIRECT_HOST,
  POOLER_HOST
};

if (require.main === module) {
  main().catch(error => {
    const message = error?.message || '';

    console.error(
      /^MESSAY_[A-Z_]+$/.test(message)
        ? message
        : 'MESSAY_STARTUP_VERIFICATION_FAILED'
    );

    process.exitCode = 1;
  });
}
