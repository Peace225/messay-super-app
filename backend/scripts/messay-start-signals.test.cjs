'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const path = require('node:path');

const {
  execute,
  validateStagingUrl,
  DIRECT_HOST
} = require('./messay-start.cjs');

const startup = path.join(
  __dirname, 'messay-start.cjs'
);

const base =
  `postgresql://qa:qa@${DIRECT_HOST}/neondb`;

test('reject duplicate SSL parameter', () => {
  assert.throws(
    () => validateStagingUrl(
      base + '?sslmode=require&sslmode=disable'
    ),
    /MESSAY_STAGING_DUPLICATE_PARAMETER/
  );
});

test('reject duplicate schema parameter', () => {
  assert.throws(
    () => validateStagingUrl(
      base + '?sslmode=require&schema=public&schema=auth'
    ),
    /MESSAY_STAGING_DUPLICATE_PARAMETER/
  );
});

test('reject case insensitive host override', () => {
  assert.throws(
    () => validateStagingUrl(
      base + '?sslmode=require&HOST=invalid'
    ),
    /MESSAY_STAGING_DATABASE_OVERRIDE_FORBIDDEN/
  );
});

test('accept successful child process', async () => {
  assert.equal(
    await execute(
      process.execPath,
      ['-e', 'process.exit(0)']
    ),
    true
  );
});

test('reject failed child process', async () => {
  await assert.rejects(
    execute(
      process.execPath,
      ['-e', 'process.exit(7)']
    ),
    /MESSAY_START_COMMAND_FAILED/
  );
});

test('reject missing executable', async () => {
  await assert.rejects(
    execute(
      '/__messay_qa_missing_executable__',
      []
    ),
    /MESSAY_START_COMMAND_FAILED/
  );
});

for (const signal of ['SIGTERM', 'SIGINT']) {
  test(
    `forward ${signal} and stop child`,
    { timeout: 10000 },
    async () => {
      const childCode = `
        process.on('${signal}', () => {
          console.log('SIGNAL_RECEIVED');
          process.exit(0);
        });

        console.log('CHILD_READY');
        setInterval(() => {}, 100);
      `;

      const parentCode = `
        const { execute } =
          require(${JSON.stringify(startup)});

        execute(
          process.execPath,
          ['-e', ${JSON.stringify(childCode)}]
        ).then(result => {
          if (result !== false) {
            process.exitCode = 1;
          }
        }).catch(() => {
          process.exitCode = 1;
        });
      `;

      const parent = spawn(
        process.execPath,
        ['-e', parentCode],
        {
          detached: true,
          stdio: ['ignore', 'pipe', 'pipe']
        }
      );

      let output = '';
      let sent = false;

      try {
        await new Promise((resolve, reject) => {
          const timer = setTimeout(() => {
            reject(new Error('SIGNAL_TEST_TIMEOUT'));
          }, 8000);

          parent.stdout.on('data', chunk => {
            output += chunk.toString();

            if (!sent &&
                output.includes('CHILD_READY')) {
              sent = true;
              parent.kill(signal);
            }
          });

          parent.once('error', error => {
            clearTimeout(timer);
            reject(error);
          });

          parent.once('close', (code, killedBy) => {
            clearTimeout(timer);

            try {
              assert.equal(code, 0);
              assert.equal(killedBy, null);
              assert.equal(sent, true);

              assert.match(
                output,
                /SIGNAL_RECEIVED/
              );

              resolve();
            } catch (error) {
              reject(error);
            }
          });
        });
      } finally {
        try {
          process.kill(-parent.pid, 'SIGKILL');
        } catch {}
      }
    }
  );
}
