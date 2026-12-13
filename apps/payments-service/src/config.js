'use strict';
const { str, int, required } = require('./env');

function loadConfig(env = process.env) {
  return {
    port: int(env, 'PORT', 3004),
    internalToken: required(env, 'INTERNAL_SERVICE_TOKEN'),
    ordersServiceUrl: str(env, 'ORDERS_SERVICE_URL', 'http://orders-service:3003'),
    // SIMULATION ONLY: payments above this amount are declined; a random failure rate can be configured.
    maxAmountCents: int(env, 'PAYMENT_MAX_AMOUNT_CENTS', 1000000),
    failureRatePercent: int(env, 'PAYMENT_FAILURE_RATE_PERCENT', 0),
    callbackTimeoutMs: int(env, 'CALLBACK_TIMEOUT_MS', 3000),
    db: {
      host: str(env, 'POSTGRES_HOST', 'postgresql'),
      port: int(env, 'POSTGRES_PORT', 5432),
      database: str(env, 'DB_NAME', 'payments_db'),
      user: required(env, 'POSTGRES_USER'),
      password: required(env, 'POSTGRES_PASSWORD'),
      ssl: str(env, 'POSTGRES_SSL', 'false') === 'true',
    },
  };
}
module.exports = { loadConfig };
