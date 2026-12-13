'use strict';
const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { AppError, asyncHandler, notFound, errorHandler } = require('./errors');
const { internalHeaders } = require('./internalAuth');
const { mountOperationalRoutes } = require('./health');
const { requestLogger } = require('./logger');

// The gateway is the ONLY public entry point. Routing is an explicit allow-list: anything not listed
// here (e.g. product stock reservation, payment creation, order status callbacks) is unreachable from outside.
function buildRoutes() {
  const ID = '(\\d+)';
  return [
    { method: 'post', path: '/api/auth/register', upstream: 'auth', to: () => '/register', limiter: 'auth' },
    { method: 'post', path: '/api/auth/login', upstream: 'auth', to: () => '/login', limiter: 'auth' },
    { method: 'get', path: '/api/auth/me', upstream: 'auth', to: () => '/me', auth: true },

    { method: 'get', path: '/api/products', upstream: 'products', to: () => '/products', query: true },
    { method: 'get', path: `/api/products/:id${ID}`, upstream: 'products', to: (r) => `/products/${r.params.id}` },
    { method: 'post', path: '/api/products', upstream: 'products', to: () => '/products', auth: true, role: 'admin' },
    { method: 'put', path: `/api/products/:id${ID}`, upstream: 'products', to: (r) => `/products/${r.params.id}`, auth: true, role: 'admin' },
    { method: 'delete', path: `/api/products/:id${ID}`, upstream: 'products', to: (r) => `/products/${r.params.id}`, auth: true, role: 'admin' },

    { method: 'post', path: '/api/orders', upstream: 'orders', to: () => '/orders', auth: true },
    { method: 'get', path: '/api/orders', upstream: 'orders', to: () => '/orders', auth: true },
    { method: 'get', path: `/api/orders/:id${ID}`, upstream: 'orders', to: (r) => `/orders/${r.params.id}`, auth: true },
    { method: 'patch', path: `/api/orders/:id${ID}/status`, upstream: 'orders', to: (r) => `/orders/${r.params.id}/status`, auth: true, role: 'admin' },

    { method: 'get', path: `/api/payments/order/:orderId${ID}`, upstream: 'payments', to: (r) => `/payments/order/${r.params.orderId}`, auth: true },
  ];
}

function createApp({ config, logger, metrics, lifecycle }) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // one hop: the ingress controller
  app.use(helmet());
  app.use(requestLogger(logger));
  app.use(metrics.middleware);
  mountOperationalRoutes(app, { lifecycle, metrics, readiness: async () => {} });

  app.use(cors({
    origin: (origin, cb) => cb(null, !origin || config.corsOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['content-type', 'authorization', 'x-request-id'],
    maxAge: 600,
  }));

  const limiter = (limit) => rateLimit({
    windowMs: 60_000, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    handler: (_req, res) => res.status(429).json({ error: { code: 'rate_limited', message: 'Too many requests' } }),
  });
  const limiters = { default: limiter(config.rateLimitPerMinute), auth: limiter(config.authRateLimitPerMinute) };
  app.use('/api', limiters.default);
  app.use(express.json({ limit: '100kb' }));

  function authenticate(required) {
    return (req, _res, next) => {
      const [scheme, token] = (req.get('authorization') || '').split(' ');
      if (!token || scheme.toLowerCase() !== 'bearer') {
        return required ? next(new AppError(401, 'Authentication required', 'unauthorized')) : next();
      }
      try {
        const claims = jwt.verify(token, config.jwtSecret, { issuer: config.jwtIssuer, algorithms: ['HS256'] });
        req.user = { id: Number(claims.sub), role: claims.role };
        return next();
      } catch {
        return next(new AppError(401, 'Invalid or expired token', 'invalid_token'));
      }
    };
  }

  async function forward(req, res, route) {
    const qs = route.query && req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
    const init = {
      method: req.method.toUpperCase(),
      // Headers are built from scratch: any x-user-* / x-internal-token sent by the client is dropped.
      headers: internalHeaders(config.internalToken, req.user, req.id),
      signal: AbortSignal.timeout(config.upstreamTimeoutMs),
    };
    if (!['GET', 'HEAD', 'DELETE'].includes(init.method)) {
      if (typeof req.body !== 'object' || req.body === null || Array.isArray(req.body)) {
        throw new AppError(400, 'Request body must be a JSON object', 'validation_error');
      }
      init.body = JSON.stringify(req.body);
    }
    let upstream;
    try {
      upstream = await fetch(`${config.upstreams[route.upstream]}${route.to(req)}${qs}`, init);
    } catch (err) {
      logger.error('upstream unreachable', { upstream: route.upstream, reason: err.message, requestId: req.id });
      throw new AppError(502, 'Upstream service unavailable', 'upstream_unavailable');
    }
    const text = await upstream.text();
    const type = upstream.headers.get('content-type');
    if (type) res.set('content-type', type);
    const cache = upstream.headers.get('x-cache');
    if (cache) res.set('x-cache', cache);
    res.status(upstream.status).send(text);
  }

  for (const route of buildRoutes()) {
    const handlers = [];
    handlers.push((req, _res, next) => { req.metricsRoute = route.path.replace(/\(\\d\+\)/g, ''); next(); });
    if (route.limiter) handlers.push(limiters[route.limiter]);
    handlers.push(authenticate(Boolean(route.auth)));
    if (route.role) {
      handlers.push((req, _res, next) => (req.user.role === route.role ? next() : next(new AppError(403, 'Insufficient permissions', 'forbidden'))));
    }
    handlers.push(asyncHandler((req, res) => forward(req, res, route)));
    app[route.method](route.path, ...handlers);
  }

  app.use(notFound);
  app.use(errorHandler(logger));
  return app;
}

module.exports = { createApp, buildRoutes };
