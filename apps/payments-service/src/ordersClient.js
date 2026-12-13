'use strict';
const { internalHeaders } = require('./internalAuth');

// Tells the Orders service the outcome of a payment (service-to-service call, internal token, no user).
function createOrdersClient({ baseUrl, token, timeoutMs }) {
  return {
    async updateStatus(orderId, { status, paymentReference }, requestId) {
      const res = await fetch(`${baseUrl}/orders/${orderId}/status`, {
        method: 'PATCH',
        headers: internalHeaders(token, null, requestId),
        body: JSON.stringify({ status, paymentReference }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) throw new Error(`orders-service responded ${res.status}`);
    },
  };
}
module.exports = { createOrdersClient };
