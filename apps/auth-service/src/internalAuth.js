'use strict';
const crypto = require('node:crypto');
const { AppError } = require('./errors');

function safeEqual(a, b) {
  const x = Buffer.from(String(a || ''));
  const y = Buffer.from(String(b || ''));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Backend services only accept calls that carry the shared internal token (added by the API gateway
// or by another service). NetworkPolicies are the first line of defence; this is the second.
function requireInternal(token) {
  return (req, _res, next) => {
    if (!token) return next(new AppError(500, 'Internal token not configured', 'misconfigured'));
    if (!safeEqual(req.get('x-internal-token'), token)) {
      return next(new AppError(401, 'Internal credentials required', 'unauthorized'));
    }
    const id = Number(req.get('x-user-id'));
    req.user = Number.isInteger(id) && id > 0 ? { id, role: req.get('x-user-role') || 'customer' } : null;
    return next();
  };
}

function requireUser(req, _res, next) {
  if (!req.user) return next(new AppError(401, 'Authentication required', 'unauthorized'));
  return next();
}

function requireRole(role) {
  return (req, _res, next) => {
    if (!req.user) return next(new AppError(401, 'Authentication required', 'unauthorized'));
    if (req.user.role !== role) return next(new AppError(403, 'Insufficient permissions', 'forbidden'));
    return next();
  };
}

function internalHeaders(token, user, requestId) {
  const headers = { 'content-type': 'application/json', 'x-internal-token': token };
  if (user) {
    headers['x-user-id'] = String(user.id);
    headers['x-user-role'] = user.role;
  }
  if (requestId) headers['x-request-id'] = requestId;
  return headers;
}

module.exports = { requireInternal, requireUser, requireRole, internalHeaders, safeEqual };
