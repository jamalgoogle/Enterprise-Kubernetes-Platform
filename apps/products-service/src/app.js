'use strict';
const express = require('express');
const { AppError, asyncHandler, notFound, errorHandler } = require('./errors');
const { requireInternal, requireRole } = require('./internalAuth');
const { mountOperationalRoutes } = require('./health');
const { requestLogger } = require('./logger');

function parseId(raw) {
  const id = Number(raw);
  if (!Number.isInteger(id) || id <= 0) throw new AppError(400, 'Invalid id', 'validation_error');
  return id;
}

function validateProduct(body) {
  const b = body || {};
  const errors = [];
  if (typeof b.name !== 'string' || !b.name.trim() || b.name.length > 120) errors.push('name must be 1-120 characters');
  if (!Number.isInteger(b.priceCents) || b.priceCents < 0) errors.push('priceCents must be a non-negative integer');
  const stock = b.stock === undefined ? 0 : b.stock;
  if (!Number.isInteger(stock) || stock < 0) errors.push('stock must be a non-negative integer');
  if (b.description !== undefined && typeof b.description !== 'string') errors.push('description must be a string');
  if (b.category !== undefined && (typeof b.category !== 'string' || !b.category.trim())) errors.push('category must be a non-empty string');
  if (errors.length) throw new AppError(400, 'Invalid product', 'validation_error', errors);
  return {
    name: b.name.trim(), description: b.description || '', category: (b.category || 'general').trim().toLowerCase(),
    priceCents: b.priceCents, stock,
  };
}

function parseListQuery(query) {
  const num = (v) => (v === undefined || v === '' ? undefined : Number(v));
  const minPriceCents = num(query.minPrice);
  const maxPriceCents = num(query.maxPrice);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
  const offset = Math.max(Number.parseInt(query.offset, 10) || 0, 0);
  for (const v of [minPriceCents, maxPriceCents]) {
    if (v !== undefined && (!Number.isFinite(v) || v < 0)) throw new AppError(400, 'Invalid price filter', 'validation_error');
  }
  return {
    q: typeof query.q === 'string' ? query.q.trim().slice(0, 100) : undefined,
    category: typeof query.category === 'string' ? query.category.trim().toLowerCase() : undefined,
    minPriceCents, maxPriceCents, limit, offset,
  };
}

function createApp({ config, logger, metrics, repo, cache, lifecycle }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use(requestLogger(logger));
  app.use(metrics.middleware);
  mountOperationalRoutes(app, { lifecycle, metrics, readiness: () => repo.ping() });
  app.use(requireInternal(config.internalToken));
  const admin = requireRole('admin');

  app.get('/products', asyncHandler(async (req, res) => {
    const filters = parseListQuery(req.query);
    const key = `products:list:${await cache.version()}:${JSON.stringify(filters)}`;
    const cached = await cache.get(key);
    if (cached) { res.set('x-cache', 'HIT'); return res.json(cached); }
    const items = await repo.list(filters);
    const payload = { items, limit: filters.limit, offset: filters.offset };
    await cache.set(key, payload, config.cacheTtlSeconds);
    res.set('x-cache', 'MISS');
    return res.json(payload);
  }));

  app.get('/products/:id', asyncHandler(async (req, res) => {
    const product = await repo.get(parseId(req.params.id));
    if (!product) throw new AppError(404, 'Product not found', 'not_found');
    res.json({ product });
  }));

  app.post('/products', admin, asyncHandler(async (req, res) => {
    const product = await repo.create(validateProduct(req.body));
    await cache.bump();
    res.status(201).json({ product });
  }));

  app.put('/products/:id', admin, asyncHandler(async (req, res) => {
    const product = await repo.update(parseId(req.params.id), validateProduct(req.body));
    if (!product) throw new AppError(404, 'Product not found', 'not_found');
    await cache.bump();
    res.json({ product });
  }));

  app.delete('/products/:id', admin, asyncHandler(async (req, res) => {
    if (!(await repo.remove(parseId(req.params.id)))) throw new AppError(404, 'Product not found', 'not_found');
    await cache.bump();
    res.status(204).end();
  }));

  // Internal endpoints used by the Orders service (not routed by the gateway).
  const reservation = (fn) => asyncHandler(async (req, res) => {
    const quantity = req.body && req.body.quantity;
    if (!Number.isInteger(quantity) || quantity <= 0) throw new AppError(400, 'quantity must be a positive integer', 'validation_error');
    const product = await fn(parseId(req.params.id), quantity);
    await cache.bump();
    res.json({ product });
  });
  app.post('/products/:id/reserve', reservation((id, q) => repo.reserve(id, q)));
  app.post('/products/:id/release', reservation((id, q) => repo.release(id, q)));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}

module.exports = { createApp };
