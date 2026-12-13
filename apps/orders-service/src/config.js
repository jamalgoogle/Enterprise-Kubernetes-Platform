'use strict';
const { str, int, required } = require('./env');

function loadConfig(env = process.env) {
  const rabbitUser = str(env, 'RABBITMQ_DEFAULT_USER', '');
  const rabbitPass = str(env, 'RABBITMQ_DEFAULT_PASS', '');
  return {
    port: int(env, 'PORT', 3003),
    internalToken: required(env, 'INTERNAL_SERVICE_TOKEN'),
    productsServiceUrl: str(env, 'PRODUCTS_SERVICE_URL', 'http://products-service:3002'),
    paymentsServiceUrl: str(env, 'PAYMENTS_SERVICE_URL', 'http://payments-service:3004'),
    httpTimeoutMs: int(env, 'HTTP_TIMEOUT_MS', 5000),
    rabbitmq: {
      url: `amqp://${encodeURIComponent(rabbitUser)}:${encodeURIComponent(rabbitPass)}@${str(env, 'RABBITMQ_HOST', 'rabbitmq')}:${int(env, 'RABBITMQ_PORT', 5672)}`,
      exchange: str(env, 'RABBITMQ_EXCHANGE', 'orders.events'),
    },
    db: {
      host: str(env, 'POSTGRES_HOST', 'postgresql'),
      port: int(env, 'POSTGRES_PORT', 5432),
      database: str(env, 'DB_NAME', 'orders_db'),
      user: required(env, 'POSTGRES_USER'),
      password: required(env, 'POSTGRES_PASSWORD'),
      ssl: str(env, 'POSTGRES_SSL', 'false') === 'true',
    },
  };
}
module.exports = { loadConfig };
