'use strict';
const { createClient } = require('redis');

// Cache-aside with a version counter: any write bumps the version, which implicitly invalidates every
// cached list (keys embed the version). The cache is optional - if Redis is down we serve from PostgreSQL.
function createRedisCache({ host, port, password, tls }, logger) {
  const client = createClient({
    socket: { host, port, tls: Boolean(tls), reconnectStrategy: (retries) => Math.min(retries * 200, 5000) },
    password: password || undefined,
  });
  client.on('error', (err) => logger.warn('redis error', { reason: err.message }));
  client.connect().catch((err) => logger.warn('redis initial connect failed', { reason: err.message }));

  const safe = async (fn, fallback) => {
    if (!client.isReady) return fallback;
    try { return await fn(); } catch (err) { logger.warn('redis command failed', { reason: err.message }); return fallback; }
  };

  return {
    async version() { return safe(async () => (await client.get('products:version')) || '0', '0'); },
    async get(key) { return safe(async () => { const v = await client.get(key); return v ? JSON.parse(v) : null; }, null); },
    async set(key, value, ttl) { return safe(() => client.set(key, JSON.stringify(value), { EX: ttl }), null); },
    async bump() { return safe(() => client.incr('products:version'), null); },
    async ping() { return client.isReady; },
    async close() { if (client.isOpen) await client.quit(); },
  };
}

module.exports = { createRedisCache };
