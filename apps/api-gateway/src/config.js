'use strict';
const { str, int, required } = require('./env');

function loadConfig(env = process.env) {
  return {
    port: int(env, 'PORT', 3000),
    jwtSecret: required(env, 'JWT_SECRET'),
    jwtIssuer: str(env, 'JWT_ISSUER', 'enterprise-k8s-platform'),
    internalToken: required(env, 'INTERNAL_SERVICE_TOKEN'),
    corsOrigins: str(env, 'CORS_ORIGINS', '').split(',').map((s) => s.trim()).filter(Boolean),
    rateLimitPerMinute: int(env, 'RATE_LIMIT_PER_MINUTE', 300),
    authRateLimitPerMinute: int(env, 'AUTH_RATE_LIMIT_PER_MINUTE', 20),
    upstreamTimeoutMs: int(env, 'UPSTREAM_TIMEOUT_MS', 8000),
    upstreams: {
      auth: str(env, 'AUTH_SERVICE_URL', 'http://auth-service:3001'),
      products: str(env, 'PRODUCTS_SERVICE_URL', 'http://products-service:3002'),
      orders: str(env, 'ORDERS_SERVICE_URL', 'http://orders-service:3003'),
      payments: str(env, 'PAYMENTS_SERVICE_URL', 'http://payments-service:3004'),
    },
  };
}
module.exports = { loadConfig };
