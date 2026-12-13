'use strict';
const { AppError } = require('./errors');

const map = (r) => r && {
  id: r.id, name: r.name, description: r.description, category: r.category,
  priceCents: r.price_cents, stock: r.stock, createdAt: r.created_at, updatedAt: r.updated_at,
};

const SAMPLE = [
  ['Mechanical Keyboard', 'Tenkeyless, hot-swappable switches', 'electronics', 8999, 40],
  ['Wireless Mouse', 'Ergonomic, 2.4GHz + Bluetooth', 'electronics', 3499, 80],
  ['USB-C Hub', '7-in-1 hub with HDMI and card reader', 'electronics', 4599, 60],
  ['Standing Desk Mat', 'Anti-fatigue, 90x60cm', 'office', 3999, 35],
  ['Notebook (A5, dotted)', 'Hardcover, 192 pages', 'office', 1299, 200],
  ['Insulated Bottle 750ml', 'Keeps drinks cold 24h', 'lifestyle', 2199, 120],
];

function createProductRepo(pool) {
  return {
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS products (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'general',
        price_cents INTEGER NOT NULL CHECK (price_cents >= 0),
        stock INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query('CREATE INDEX IF NOT EXISTS products_category_idx ON products (category)');
    },
    async seed() {
      const { rows } = await pool.query('SELECT count(*)::int AS n FROM products');
      if (rows[0].n > 0) return false;
      for (const [name, description, category, price, stock] of SAMPLE) {
        await pool.query('INSERT INTO products (name, description, category, price_cents, stock) VALUES ($1,$2,$3,$4,$5)', [name, description, category, price, stock]);
      }
      return true;
    },
    async list({ q, category, minPriceCents, maxPriceCents, limit, offset }) {
      const where = [];
      const params = [];
      if (q) { params.push(`%${q}%`); where.push(`(name ILIKE $${params.length} OR description ILIKE $${params.length})`); }
      if (category) { params.push(category); where.push(`category = $${params.length}`); }
      if (minPriceCents !== undefined) { params.push(minPriceCents); where.push(`price_cents >= $${params.length}`); }
      if (maxPriceCents !== undefined) { params.push(maxPriceCents); where.push(`price_cents <= $${params.length}`); }
      params.push(limit, offset);
      const sql = `SELECT * FROM products ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
                   ORDER BY id LIMIT $${params.length - 1} OFFSET $${params.length}`;
      const { rows } = await pool.query(sql, params);
      return rows.map(map);
    },
    async get(id) {
      const { rows } = await pool.query('SELECT * FROM products WHERE id = $1', [id]);
      return map(rows[0]);
    },
    async create(p) {
      const { rows } = await pool.query(
        'INSERT INTO products (name, description, category, price_cents, stock) VALUES ($1,$2,$3,$4,$5) RETURNING *',
        [p.name, p.description, p.category, p.priceCents, p.stock],
      );
      return map(rows[0]);
    },
    async update(id, p) {
      const { rows } = await pool.query(
        `UPDATE products SET name=$2, description=$3, category=$4, price_cents=$5, stock=$6, updated_at=now()
         WHERE id=$1 RETURNING *`,
        [id, p.name, p.description, p.category, p.priceCents, p.stock],
      );
      return map(rows[0]);
    },
    async remove(id) {
      const { rowCount } = await pool.query('DELETE FROM products WHERE id = $1', [id]);
      return rowCount > 0;
    },
    // Atomic stock reservation: succeeds only if enough stock remains (no overselling under concurrency).
    async reserve(id, quantity) {
      const { rows } = await pool.query(
        'UPDATE products SET stock = stock - $2, updated_at = now() WHERE id = $1 AND stock >= $2 RETURNING *',
        [id, quantity],
      );
      if (rows[0]) return map(rows[0]);
      const exists = await this.get(id);
      if (!exists) throw new AppError(404, 'Product not found', 'not_found');
      throw new AppError(409, 'Insufficient stock', 'insufficient_stock');
    },
    async release(id, quantity) {
      const { rows } = await pool.query('UPDATE products SET stock = stock + $2, updated_at = now() WHERE id = $1 RETURNING *', [id, quantity]);
      return map(rows[0]);
    },
    async ping() { await pool.query('SELECT 1'); },
  };
}
module.exports = { createProductRepo };
