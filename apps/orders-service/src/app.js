'use strict';
const express = require('express');
const { AppError, asyncHandler, notFound, errorHandler } = require('./errors');
const { requireInternal, requireUser } = require('./internalAuth');
const { mountOperationalRoutes } = require('./health');
const { requestLogger } = require('./logger');

const TRANSITIONS = {
  PENDING: ['PAID', 'PAYMENT_FAILED', 'CANCELLED'],
  PAID: ['SHIPPED', 'CANCELLED'],
  SHIPPED: ['DELIVERED'],
  PAYMENT_FAILED: [],
  CANCELLED: [],
  DELIVERED: [],
};
const RELEASES_STOCK = new Set(['PAYMENT_FAILED', 'CANCELLED']);

function validateItems(body) {
  const items = body && body.items;
  if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
    throw new AppError(400, 'items must be a non-empty array (max 50)', 'validation_error');
  }
  const merged = new Map();
  for (const it of items) {
    if (!it || !Number.isInteger(it.productId) || it.productId <= 0 || !Number.isInteger(it.quantity) || it.quantity <= 0 || it.quantity > 100) {
      throw new AppError(400, 'each item needs productId (positive int) and quantity (1-100)', 'validation_error');
    }
    merged.set(it.productId, (merged.get(it.productId) || 0) + it.quantity);
  }
  return [...merged].map(([productId, quantity]) => ({ productId, quantity }));
}

function createApp({ config, logger, metrics, repo, catalog, payments, events, lifecycle }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '50kb' }));
  app.use(requestLogger(logger));
  app.use(metrics.middleware);
  mountOperationalRoutes(app, { lifecycle, metrics, readiness: () => repo.ping() });
  app.use(requireInternal(config.internalToken));

  // Single place where an order changes state: validates the transition, releases stock, emits the event.
  async function transition(order, status, paymentReference, requestId) {
    if (order.status === status) return order; // idempotent (payment callbacks may be retried)
    if (!TRANSITIONS[order.status].includes(status)) {
      throw new AppError(409, `Cannot move order from ${order.status} to ${status}`, 'invalid_transition');
    }
    const updated = await repo.updateStatus(order.id, status, paymentReference);
    if (RELEASES_STOCK.has(status)) {
      await Promise.allSettled(order.items.map((i) => catalog.release(i.productId, i.quantity, requestId)));
    }
    await events.publish(`order.${status.toLowerCase()}`, { orderId: order.id, userId: order.userId, totalCents: order.totalCents, status });
    return updated;
  }

  app.post('/orders', requireUser, asyncHandler(async (req, res) => {
    const wanted = validateItems(req.body);

    const priced = [];
    for (const { productId, quantity } of wanted) {
      const product = await catalog.getProduct(productId, req.id);
      if (product.stock < quantity) throw new AppError(409, `Insufficient stock for product ${productId}`, 'insufficient_stock');
      priced.push({ productId, name: product.name, unitPriceCents: product.priceCents, quantity });
    }

    const reserved = [];
    try {
      for (const item of priced) {
        await catalog.reserve(item.productId, item.quantity, req.id);
        reserved.push(item);
      }
    } catch (err) {
      await Promise.allSettled(reserved.map((i) => catalog.release(i.productId, i.quantity, req.id)));
      throw err;
    }

    const totalCents = priced.reduce((sum, i) => sum + i.unitPriceCents * i.quantity, 0);
    const order = await repo.create({ userId: req.user.id, items: priced, totalCents });
    await events.publish('order.created', { orderId: order.id, userId: order.userId, totalCents, status: 'PENDING' });

    try {
      // Payments processes the charge and calls back PATCH /orders/:id/status before it responds.
      await payments.charge({ orderId: order.id, userId: req.user.id, amountCents: totalCents }, req.id);
    } catch (err) {
      logger.error('payment call failed', { err, orderId: order.id });
      const current = await repo.get(order.id);
      if (current.status === 'PENDING') await transition(current, 'PAYMENT_FAILED', null, req.id);
      throw new AppError(502, 'Payment service unavailable', 'payment_unavailable', { orderId: order.id });
    }
    res.status(201).json({ order: await repo.get(order.id) });
  }));

  app.get('/orders', requireUser, asyncHandler(async (req, res) => {
    const items = await repo.list({ userId: req.user.role === 'admin' ? undefined : req.user.id });
    res.json({ items });
  }));

  app.get('/orders/:id', requireUser, asyncHandler(async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) throw new AppError(400, 'Invalid id', 'validation_error');
    const order = await repo.get(id);
    // 404 (not 403) for other users' orders so ids cannot be enumerated.
    if (!order || (req.user.role !== 'admin' && order.userId !== req.user.id)) throw new AppError(404, 'Order not found', 'not_found');
    res.json({ order });
  }));

  // Callers: the Payments service (internal token, no user) or an admin (via the gateway).
  app.patch('/orders/:id/status', asyncHandler(async (req, res) => {
    if (req.user && req.user.role !== 'admin') throw new AppError(403, 'Insufficient permissions', 'forbidden');
    const id = Number(req.params.id);
    const { status, paymentReference } = req.body || {};
    if (!Number.isInteger(id) || id <= 0) throw new AppError(400, 'Invalid id', 'validation_error');
    if (!Object.keys(TRANSITIONS).includes(status)) throw new AppError(400, 'Unknown status', 'validation_error');
    const order = await repo.get(id);
    if (!order) throw new AppError(404, 'Order not found', 'not_found');
    res.json({ order: await transition(order, status, paymentReference, req.id) });
  }));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}

module.exports = { createApp, TRANSITIONS };
