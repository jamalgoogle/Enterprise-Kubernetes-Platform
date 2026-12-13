'use strict';
const { loadConfig } = require('./config');
const { createLogger } = require('./logger');
const { createMetrics } = require('./metrics');
const { createApp } = require('./app');
const { startServer } = require('./server');

try {
  const logger = createLogger('api-gateway');
  const config = loadConfig();
  const lifecycle = { shuttingDown: false };
  const app = createApp({ config, logger, metrics: createMetrics('api-gateway'), lifecycle });
  startServer(app, { port: config.port, logger, lifecycle });
} catch (err) {
  process.stderr.write(`${JSON.stringify({ level: 'error', service: 'api-gateway', msg: 'fatal startup error', error: err.message })}\n`);
  process.exit(1);
}
