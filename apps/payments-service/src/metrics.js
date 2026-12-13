'use strict';
const client = require('prom-client');

// Prometheus metrics: default process metrics + an HTTP latency histogram.
// Request rate, error rate and latency percentiles all derive from http_request_duration_seconds.
function createMetrics(service) {
  const registry = new client.Registry();
  registry.setDefaultLabels({ service });
  client.collectDefaultMetrics({ register: registry });

  const httpDuration = new client.Histogram({
    name: 'http_request_duration_seconds',
    help: 'HTTP request duration in seconds',
    labelNames: ['method', 'route', 'status_code'],
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
    registers: [registry],
  });

  function middleware(req, res, next) {
    if (['/metrics', '/healthz', '/readyz'].includes(req.path)) return next();
    const end = httpDuration.startTimer();
    res.on('finish', () => {
      const route = req.metricsRoute || (req.route ? `${req.baseUrl || ''}${req.route.path}` : 'unmatched');
      end({ method: req.method, route, status_code: res.statusCode });
    });
    return next();
  }

  async function handler(_req, res) {
    res.set('Content-Type', registry.contentType);
    res.end(await registry.metrics());
  }

  return { registry, middleware, handler, client };
}

module.exports = { createMetrics };
