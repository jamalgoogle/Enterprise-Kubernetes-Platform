'use strict';
// Runs against a REAL PostgreSQL. Skipped unless INTEGRATION_DB_HOST is set (CI provides a service container).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPool } = require('../../src/db');
const { createUserRepo } = require('../../src/repo');

const enabled = Boolean(process.env.INTEGRATION_DB_HOST);

test('users repository against real PostgreSQL', { skip: !enabled && 'INTEGRATION_DB_HOST not set' }, async () => {
  const pool = createPool({
    host: process.env.INTEGRATION_DB_HOST, port: 5432, database: process.env.INTEGRATION_DB_NAME,
    user: process.env.INTEGRATION_DB_USER, password: process.env.INTEGRATION_DB_PASSWORD,
  });
  try {
    const repo = createUserRepo(pool);
    await pool.query('DROP TABLE IF EXISTS users');
    await repo.init();
    await repo.init(); // idempotent

    const email = `it-${Date.now()}@example.com`;
    const created = await repo.create({ email, name: 'Integration', passwordHash: 'hash', role: 'customer' });
    assert.ok(created.id > 0);
    assert.equal((await repo.findByEmail(email)).id, created.id);
    assert.equal((await repo.findById(created.id)).email, email);
    await assert.rejects(() => repo.create({ email, name: 'Dup', passwordHash: 'x', role: 'customer' }), { status: 409 });
    await repo.ping();
  } finally {
    await pool.end();
  }
});
