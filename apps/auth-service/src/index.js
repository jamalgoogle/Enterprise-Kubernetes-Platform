'use strict';
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { createPool, waitForDb } = require('./db');
const { createUserRepo } = require('./repo');
const { createApp, seedAdmin } = require('./app');
const { startServer } = require('./server');

async function main() {
  const logger = createLogger('auth-service');
  const config = loadConfig();
  const lifecycle = { shuttingDown: false };
  const pool = createPool(config.db);
  await waitForDb(pool, logger);
  const repo = createUserRepo(pool);
  await repo.init();
  await seedAdmin({ config, repo, logger });
  const app = createApp({ config, logger, metrics: createMetrics('auth-service'), repo, lifecycle });
  startServer(app, { port: config.port, logger, lifecycle, onShutdown: () => pool.end() });
}

main().catch((err) => {
  process.stderr.write(`${JSON.stringify({ level: 'error', service: 'auth-service', msg: 'fatal startup error', error: err.message })}\n`);
  process.exit(1);
});
