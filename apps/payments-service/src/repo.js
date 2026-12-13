'use strict';

const map = (r) => r && {
  id: r.id, reference: r.reference, orderId: r.order_id, userId: r.user_id,
  amountCents: r.amount_cents, status: r.status, createdAt: r.created_at,
};

// NOTE: this table intentionally has NO card columns. The service is a simulation and never receives card data.
function createPaymentRepo(pool) {
  return {
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS payments (
        id SERIAL PRIMARY KEY,
        reference TEXT NOT NULL UNIQUE,
        order_id INTEGER NOT NULL,
        user_id INTEGER NOT NULL,
        amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
        status TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query('CREATE INDEX IF NOT EXISTS payments_order_idx ON payments (order_id)');
    },
    async create(p) {
      const { rows } = await pool.query(
        'INSERT INTO payments (reference, order_id, user_id, amount_cents, status) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [p.reference, p.orderId, p.userId, p.amountCents, p.status],
      );
      return map(rows[0]);
    },
    async listByOrder(orderId) {
      const { rows } = await pool.query('SELECT * FROM payments WHERE order_id = $1 ORDER BY id', [orderId]);
      return rows.map(map);
    },
    async ping() { await pool.query('SELECT 1'); },
  };
}
module.exports = { createPaymentRepo };
