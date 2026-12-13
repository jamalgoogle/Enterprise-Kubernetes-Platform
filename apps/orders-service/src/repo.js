'use strict';

const map = (r) => r && {
  id: r.id, userId: r.user_id, status: r.status, totalCents: r.total_cents, items: r.items,
  paymentReference: r.payment_reference, createdAt: r.created_at, updatedAt: r.updated_at,
};

function createOrderRepo(pool) {
  return {
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS orders (
        id SERIAL PRIMARY KEY,
        user_id INTEGER NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDING',
        total_cents INTEGER NOT NULL,
        items JSONB NOT NULL,
        payment_reference TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query('CREATE INDEX IF NOT EXISTS orders_user_idx ON orders (user_id)');
    },
    async create({ userId, items, totalCents }) {
      const { rows } = await pool.query(
        'INSERT INTO orders (user_id, items, total_cents) VALUES ($1,$2,$3) RETURNING *',
        [userId, JSON.stringify(items), totalCents],
      );
      return map(rows[0]);
    },
    async get(id) {
      const { rows } = await pool.query('SELECT * FROM orders WHERE id = $1', [id]);
      return map(rows[0]);
    },
    async list({ userId }) {
      const { rows } = userId
        ? await pool.query('SELECT * FROM orders WHERE user_id = $1 ORDER BY id DESC LIMIT 100', [userId])
        : await pool.query('SELECT * FROM orders ORDER BY id DESC LIMIT 100');
      return rows.map(map);
    },
    async updateStatus(id, status, paymentReference) {
      const { rows } = await pool.query(
        'UPDATE orders SET status=$2, payment_reference=COALESCE($3, payment_reference), updated_at=now() WHERE id=$1 RETURNING *',
        [id, status, paymentReference || null],
      );
      return map(rows[0]);
    },
    async ping() { await pool.query('SELECT 1'); },
  };
}
module.exports = { createOrderRepo };
