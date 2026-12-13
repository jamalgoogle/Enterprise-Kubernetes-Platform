'use strict';
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { createPool, waitForDb } = require('./db');
const { createProductRepo } = require('./repo');
const { createRedisCache } = require('./cache');
const { createApp } = require('./app');
const { startServer } = require('./server');

async function main() {
  const logger = createLogger('products-service');
  const config = loadConfig();
  const lifecycle = { shuttingDown: false };
  const pool = createPool(config.db);
  await waitForDb(pool, logger);
  const repo = createProductRepo(pool);
  await repo.init();
  if (config.seedSampleData && (await repo.seed())) logger.info('sample products seeded');
  const cache = createRedisCache(config.redis, logger);
  const app = createApp({ config, logger, metrics: createMetrics('products-service'), repo, cache, lifecycle });
  startServer(app, { port: config.port, logger, lifecycle, onShutdown: async () => { await cache.close(); await pool.end(); } });
}

main().catch((err) => {
  process.stderr.write(`${JSON.stringify({ level: 'error', service: 'products-service', msg: 'fatal startup error', error: err.message })}\n`);
  process.exit(1);
});
