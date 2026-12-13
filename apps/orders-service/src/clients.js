'use strict';
const { AppError } = require('./errors');
const { internalHeaders } = require('./internalAuth');

async function call(url, { method = 'GET', body, token, timeoutMs, requestId }) {
  let res;
  try {
    res = await fetch(url, {
      method,
      headers: internalHeaders(token, null, requestId),
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    throw new AppError(502, `Upstream unavailable: ${new URL(url).host}`, 'upstream_unavailable');
  }
  if (res.status === 404) throw new AppError(404, 'Product not found', 'not_found');
  if (res.status === 409) throw new AppError(409, 'Insufficient stock', 'insufficient_stock');
  if (!res.ok) throw new AppError(502, `Upstream error ${res.status}`, 'upstream_error');
  return res.status === 204 ? null : res.json();
}

function createCatalogClient({ baseUrl, token, timeoutMs }) {
  const opts = (extra = {}) => ({ token, timeoutMs, ...extra });
  return {
    async getProduct(id, requestId) { return (await call(`${baseUrl}/products/${id}`, opts({ requestId }))).product; },
    async reserve(id, quantity, requestId) { await call(`${baseUrl}/products/${id}/reserve`, opts({ method: 'POST', body: { quantity }, requestId })); },
    async release(id, quantity, requestId) { await call(`${baseUrl}/products/${id}/release`, opts({ method: 'POST', body: { quantity }, requestId })); },
  };
}

function createPaymentsClient({ baseUrl, token, timeoutMs }) {
  return {
    async charge({ orderId, userId, amountCents }, requestId) {
      return call(`${baseUrl}/payments`, { method: 'POST', body: { orderId, userId, amountCents }, token, timeoutMs, requestId });
    },
  };
}

module.exports = { createCatalogClient, createPaymentsClient };
