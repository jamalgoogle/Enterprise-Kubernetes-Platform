'use strict';
const { AppError } = require('./errors');

const map = (r) => r && {
  id: r.id, email: r.email, name: r.name, role: r.role, passwordHash: r.password_hash, createdAt: r.created_at,
};

function createUserRepo(pool) {
  return {
    async init() {
      await pool.query(`CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'customer',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    },
    async create({ email, name, passwordHash, role }) {
      try {
        const { rows } = await pool.query(
          'INSERT INTO users (email, name, password_hash, role) VALUES ($1,$2,$3,$4) RETURNING *',
          [email, name, passwordHash, role],
        );
        return map(rows[0]);
      } catch (err) {
        if (err.code === '23505') throw new AppError(409, 'Email already registered', 'email_taken');
        throw err;
      }
    },
    async findByEmail(email) {
      const { rows } = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
      return map(rows[0]);
    },
    async findById(id) {
      const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [id]);
      return map(rows[0]);
    },
    async ping() { await pool.query('SELECT 1'); },
  };
}
module.exports = { createUserRepo };
