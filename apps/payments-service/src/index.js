'use strict';
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { createPool, waitForDb } = require('./db');
const { createPaymentRepo } = require('./repo');
const { createOrdersClient } = require('./ordersClient');
const { createApp } = require('./app');
const { startServer } = require('./server');

async function main() {
  const logger = createLogger('payments-service');
  const config = loadConfig();
  const lifecycle = { shuttingDown: false };
  const pool = createPool(config.db);
  await waitForDb(pool, logger);
  const repo = createPaymentRepo(pool);
  await repo.init();
  const orders = createOrdersClient({ baseUrl: config.ordersServiceUrl, token: config.internalToken, timeoutMs: config.callbackTimeoutMs });
  const app = createApp({ config, logger, metrics: createMetrics('payments-service'), repo, orders, lifecycle });
  startServer(app, { port: config.port, logger, lifecycle, onShutdown: () => pool.end() });
}

main().catch((err) => {
  process.stderr.write(`${JSON.stringify({ level: 'error', service: 'payments-service', msg: 'fatal startup error', error: err.message })}\n`);
  process.exit(1);
});
