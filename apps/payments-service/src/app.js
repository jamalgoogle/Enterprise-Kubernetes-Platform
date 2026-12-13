'use strict';
const crypto = require('node:crypto');
const express = require('express');
const { AppError, asyncHandler, notFound, errorHandler } = require('./errors');
const { requireInternal, requireUser } = require('./internalAuth');
const { mountOperationalRoutes } = require('./health');
const { requestLogger } = require('./logger');

// SIMULATED payment decision. No real processor, no card data, ever.
function decide(config, amountCents, random = Math.random) {
  if (amountCents > config.maxAmountCents) return { status: 'FAILED', reason: 'amount_exceeds_limit' };
  if (config.failureRatePercent > 0 && random() * 100 < config.failureRatePercent) return { status: 'FAILED', reason: 'simulated_decline' };
  return { status: 'SUCCEEDED' };
}

function createApp({ config, logger, metrics, repo, orders, lifecycle, random }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));
  app.use(requestLogger(logger));
  app.use(metrics.middleware);
  mountOperationalRoutes(app, { lifecycle, metrics, readiness: () => repo.ping() });
  app.use(requireInternal(config.internalToken));

  // Called by the Orders service. Processes the (simulated) payment, stores it, notifies Orders.
  app.post('/payments', asyncHandler(async (req, res) => {
    const { orderId, userId, amountCents } = req.body || {};
    if (!Number.isInteger(orderId) || orderId <= 0) throw new AppError(400, 'orderId must be a positive integer', 'validation_error');
    if (!Number.isInteger(userId) || userId <= 0) throw new AppError(400, 'userId must be a positive integer', 'validation_error');
    if (!Number.isInteger(amountCents) || amountCents <= 0) throw new AppError(400, 'amountCents must be a positive integer', 'validation_error');

    const outcome = decide(config, amountCents, random);
    const reference = `PAY-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const payment = await repo.create({ reference, orderId, userId, amountCents, status: outcome.status });
    logger.info('payment processed', { orderId, reference, status: outcome.status });

    let callbackDelivered = true;
    try {
      await orders.updateStatus(orderId, {
        status: outcome.status === 'SUCCEEDED' ? 'PAID' : 'PAYMENT_FAILED',
        paymentReference: reference,
      }, req.id);
    } catch (err) {
      callbackDelivered = false;
      logger.error('failed to notify orders-service', { err, orderId, reference });
    }
    res.status(201).json({ payment, reason: outcome.reason, callbackDelivered });
  }));

  app.get('/payments/order/:orderId', requireUser, asyncHandler(async (req, res) => {
    const orderId = Number(req.params.orderId);
    if (!Number.isInteger(orderId) || orderId <= 0) throw new AppError(400, 'Invalid order id', 'validation_error');
    const all = await repo.listByOrder(orderId);
    const items = req.user.role === 'admin' ? all : all.filter((p) => p.userId === req.user.id);
    res.json({ items });
  }));

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}

module.exports = { createApp, decide };
