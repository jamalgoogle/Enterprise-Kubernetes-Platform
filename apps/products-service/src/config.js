'use strict';
const { str, int, required } = require('./env');

function loadConfig(env = process.env) {
  return {
    port: int(env, 'PORT', 3002),
    internalToken: required(env, 'INTERNAL_SERVICE_TOKEN'),
    seedSampleData: str(env, 'SEED_SAMPLE_DATA', 'false') === 'true',
    cacheTtlSeconds: int(env, 'CACHE_TTL_SECONDS', 60),
    redis: {
      host: str(env, 'REDIS_HOST', 'redis'),
      port: int(env, 'REDIS_PORT', 6379),
      password: str(env, 'REDIS_PASSWORD', ''),
      tls: str(env, 'REDIS_TLS', 'false') === 'true',   // true for ElastiCache with in-transit encryption
    },
    db: {
      host: str(env, 'POSTGRES_HOST', 'postgresql'),
      port: int(env, 'POSTGRES_PORT', 5432),
      database: str(env, 'DB_NAME', 'products_db'),
      user: required(env, 'POSTGRES_USER'),
      password: required(env, 'POSTGRES_PASSWORD'),
      ssl: str(env, 'POSTGRES_SSL', 'false') === 'true',
    },
  };
}
module.exports = { loadConfig };
