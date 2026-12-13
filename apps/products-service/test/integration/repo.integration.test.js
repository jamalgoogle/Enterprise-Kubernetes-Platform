'use strict';
// Runs against a REAL PostgreSQL. Skipped unless INTEGRATION_DB_HOST is set (CI provides a service container).
const test = require('node:test');
const assert = require('node:assert/strict');
const { createPool } = require('../../src/db');
const { createProductRepo } = require('../../src/repo');

const enabled = Boolean(process.env.INTEGRATION_DB_HOST);

test('products repository: CRUD, filters and atomic stock reservation', { skip: !enabled && 'INTEGRATION_DB_HOST not set' }, async () => {
  const pool = createPool({
    host: process.env.INTEGRATION_DB_HOST, port: 5432, database: process.env.INTEGRATION_DB_NAME,
    user: process.env.INTEGRATION_DB_USER, password: process.env.INTEGRATION_DB_PASSWORD,
  });
  try {
    const repo = createProductRepo(pool);
    await pool.query('DROP TABLE IF EXISTS products');
    await repo.init();
    assert.equal(await repo.seed(), true);
    assert.equal(await repo.seed(), false); // seeds only an empty table

    const all = await repo.list({ limit: 50, offset: 0 });
    assert.ok(all.length >= 6);
    assert.ok((await repo.list({ q: 'keyboard', limit: 10, offset: 0 })).length >= 1);
    assert.ok((await repo.list({ category: 'office', limit: 10, offset: 0 })).every((p) => p.category === 'office'));
    assert.ok((await repo.list({ maxPriceCents: 2000, limit: 10, offset: 0 })).every((p) => p.priceCents <= 2000));

    const p = await repo.create({ name: 'Widget', description: '', category: 'test', priceCents: 100, stock: 2 });
    const updated = await repo.update(p.id, { name: 'Widget 2', description: 'x', category: 'test', priceCents: 150, stock: 2 });
    assert.equal(updated.priceCents, 150);

    // concurrent reservations must never oversell: stock 2, five parallel requests for 1 unit
    const results = await Promise.allSettled(Array.from({ length: 5 }, () => repo.reserve(p.id, 1)));
    assert.equal(results.filter((r) => r.status === 'fulfilled').length, 2);
    assert.equal((await repo.get(p.id)).stock, 0);
    await repo.release(p.id, 1);
    assert.equal((await repo.get(p.id)).stock, 1);

    assert.equal(await repo.remove(p.id), true);
    assert.equal(await repo.get(p.id), undefined);
  } finally {
    await pool.end();
  }
});
