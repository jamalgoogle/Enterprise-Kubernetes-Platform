'use strict';
const { str, int, required } = require('./env');

function loadConfig(env = process.env) {
  return {
    port: int(env, 'PORT', 3001),
    jwtSecret: required(env, 'JWT_SECRET'),
    jwtIssuer: str(env, 'JWT_ISSUER', 'enterprise-k8s-platform'),
    jwtTtl: str(env, 'JWT_TTL', '1h'),
    internalToken: required(env, 'INTERNAL_SERVICE_TOKEN'),
    bcryptRounds: int(env, 'BCRYPT_ROUNDS', 10),
    adminEmail: str(env, 'ADMIN_EMAIL', ''),
    adminPassword: str(env, 'ADMIN_PASSWORD', ''),
    db: {
      host: str(env, 'POSTGRES_HOST', 'postgresql'),
      port: int(env, 'POSTGRES_PORT', 5432),
      database: str(env, 'DB_NAME', 'auth_db'),
      user: required(env, 'POSTGRES_USER'),
      password: required(env, 'POSTGRES_PASSWORD'),
      ssl: str(env, 'POSTGRES_SSL', 'false') === 'true',
    },
  };
}
module.exports = { loadConfig };
