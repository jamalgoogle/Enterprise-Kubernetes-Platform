'use strict';
const amqp = require('amqplib');

// Publishes domain events to a durable topic exchange. The connection is maintained in the background;
// if RabbitMQ is unavailable the order flow still works (events are logged and dropped).
// KNOWN LIMITATION: this is "best effort" publishing. A production system would use the transactional
// outbox pattern so events are never lost - documented in docs/architecture/design-decisions.md.
function createEventPublisher({ url, exchange }, logger) {
  let channel = null;
  let connection = null;
  let stopped = false;

  async function connect() {
    try {
      connection = await amqp.connect(url);
      connection.on('error', (err) => logger.warn('rabbitmq connection error', { reason: err.message }));
      connection.on('close', () => { channel = null; if (!stopped) setTimeout(connect, 3000); });
      channel = await connection.createChannel();
      await channel.assertExchange(exchange, 'topic', { durable: true });
      logger.info('rabbitmq connected', { exchange });
    } catch (err) {
      channel = null;
      logger.warn('rabbitmq unavailable, retrying', { reason: err.message });
      if (!stopped) setTimeout(connect, 3000);
    }
  }
  connect();

  return {
    async publish(routingKey, payload) {
      if (!channel) { logger.warn('event dropped (broker unavailable)', { routingKey }); return false; }
      try {
        return channel.publish(exchange, routingKey, Buffer.from(JSON.stringify({ ...payload, emittedAt: new Date().toISOString() })),
          { persistent: true, contentType: 'application/json' });
      } catch (err) {
        logger.warn('event publish failed', { routingKey, reason: err.message });
        return false;
      }
    },
    isConnected() { return channel !== null; },
    async close() { stopped = true; try { if (channel) await channel.close(); if (connection) await connection.close(); } catch { /* ignore */ } },
  };
}

module.exports = { createEventPublisher };
