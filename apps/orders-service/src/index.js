'use strict';
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { createPool, waitForDb } = require('./db');
const { createOrderRepo } = require('./repo');
const { createCatalogClient, createPaymentsClient } = require('./clients');
const { createEventPublisher } = require('./events');
const { createApp } = require('./app');
const { startServer } = require('./server');

async function main() {
  const logger = createLogger('orders-service');
  const config = loadConfig();
  const lifecycle = { shuttingDown: false };
  const pool = createPool(config.db);
  await waitForDb(pool, logger);
  const repo = createOrderRepo(pool);
  await repo.init();
  const events = createEventPublisher(config.rabbitmq, logger);
  const common = { token: config.internalToken, timeoutMs: config.httpTimeoutMs };
  const catalog = createCatalogClient({ baseUrl: config.productsServiceUrl, ...common });
  const payments = createPaymentsClient({ baseUrl: config.paymentsServiceUrl, ...common });
  const app = createApp({ config, logger, metrics: createMetrics('orders-service'), repo, catalog, payments, events, lifecycle });
  startServer(app, { port: config.port, logger, lifecycle, onShutdown: async () => { await events.close(); await pool.end(); } });
}

main().catch((err) => {
  process.stderr.write(`${JSON.stringify({ level: 'error', service: 'orders-service', msg: 'fatal startup error', error: err.message })}\n`);
  process.exit(1);
});
