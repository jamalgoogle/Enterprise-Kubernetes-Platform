'use strict';
const { Pool } = require('pg');

function createPool(cfg) {
  return new Pool({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database,
    user: cfg.user,
    password: cfg.password,
    max: cfg.max || 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 5000,
    ssl: cfg.ssl ? { rejectUnauthorized: false } : undefined, // RDS: use the AWS CA bundle in real prod
  });
}

// The database may still be starting when the pod starts; retry instead of crash-looping.
async function waitForDb(pool, logger, { retries = 60, delayMs = 2000 } = {}) {
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      await pool.query('SELECT 1');
      return;
    } catch (err) {
      logger.warn('database not ready', { attempt, reason: err.message });
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw new Error('database never became ready');
}

module.exports = { createPool, waitForDb };
