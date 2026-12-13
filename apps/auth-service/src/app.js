'use strict';
const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { AppError, asyncHandler, notFound, errorHandler } = require('./errors');
const { requireInternal, requireUser } = require('./internalAuth');
const { mountOperationalRoutes } = require('./health');
const { requestLogger } = require('./logger');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Compared against when the email is unknown so response time does not reveal which emails exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 4);

const publicUser = (u) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

function createApp({ config, logger, metrics, repo, lifecycle }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use(requestLogger(logger));
  app.use(metrics.middleware);
  mountOperationalRoutes(app, { lifecycle, metrics, readiness: () => repo.ping() });

  app.use(requireInternal(config.internalToken));

  app.post('/register', asyncHandler(async (req, res) => {
    const { email, password, name } = req.body || {};
    if (typeof email !== 'string' || !EMAIL_RE.test(email)) throw new AppError(400, 'A valid email is required', 'validation_error');
    if (typeof password !== 'string' || password.length < 8 || password.length > 72) {
      throw new AppError(400, 'Password must be 8-72 characters', 'validation_error');
    }
    if (typeof name !== 'string' || name.trim().length < 1 || name.length > 100) throw new AppError(400, 'Name is required', 'validation_error');

    const passwordHash = await bcrypt.hash(password, config.bcryptRounds);
    const user = await repo.create({ email: email.toLowerCase(), name: name.trim(), passwordHash, role: 'customer' });
    logger.info('user registered', { userId: user.id });
    res.status(201).json({ user: publicUser(user) });
  }));

  app.post('/login', asyncHandler(async (req, res) => {
    const { email, password } = req.body || {};
    if (typeof email !== 'string' || typeof password !== 'string') throw new AppError(400, 'Email and password are required', 'validation_error');
    const user = await repo.findByEmail(email.toLowerCase());
    const ok = await bcrypt.compare(password, user ? user.passwordHash : DUMMY_HASH);
    if (!user || !ok) throw new AppError(401, 'Invalid email or password', 'invalid_credentials');

    const token = jwt.sign({ role: user.role, email: user.email }, config.jwtSecret, {
      subject: String(user.id), issuer: config.jwtIssuer, expiresIn: config.jwtTtl,
    });
    res.json({ token, user: publicUser(user) });
  }));

  app.get('/me', requireUser, asyncHandler(async (req, res) => {
    const user = await repo.findById(req.user.id);
    if (!user) throw new AppError(404, 'User not found', 'not_found');
    res.json({ user: publicUser(user) });
  }));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}

// Seeds the admin account (needed to manage the catalogue) when ADMIN_EMAIL/ADMIN_PASSWORD are set.
async function seedAdmin({ config, repo, logger }) {
  if (!config.adminEmail || !config.adminPassword) return;
  if (await repo.findByEmail(config.adminEmail.toLowerCase())) return;
  const passwordHash = await bcrypt.hash(config.adminPassword, config.bcryptRounds);
  await repo.create({ email: config.adminEmail.toLowerCase(), name: 'Administrator', passwordHash, role: 'admin' });
  logger.info('admin account seeded');
}

module.exports = { createApp, seedAdmin };
