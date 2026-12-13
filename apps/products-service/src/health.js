'use strict';

// /healthz = liveness (is the process alive?)   /readyz = readiness (can it serve traffic?)
// During shutdown /readyz flips to 503 so Kubernetes stops routing new requests while in-flight ones finish.
function mountOperationalRoutes(app, { lifecycle, readiness, metrics }) {
  app.get('/healthz', (_req, res) => res.json({ status: 'ok' }));
  app.get('/readyz', async (_req, res) => {
    if (lifecycle.shuttingDown) return res.status(503).json({ status: 'shutting_down' });
    try {
      await readiness();
      return res.json({ status: 'ready' });
    } catch (err) {
      return res.status(503).json({ status: 'not_ready', reason: err.message });
    }
  });
  app.get('/metrics', metrics.handler);
}

module.exports = { mountOperationalRoutes };
