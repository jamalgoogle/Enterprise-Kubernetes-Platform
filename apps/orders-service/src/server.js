'use strict';

// Start the HTTP server and shut down gracefully on SIGTERM/SIGINT:
// 1) mark not-ready, 2) stop accepting connections, 3) let in-flight requests finish, 4) close resources.
function startServer(app, { port, logger, lifecycle, onShutdown = async () => {}, graceMs = 25000 }) {
  const server = app.listen(port, () => logger.info('listening', { port }));
  server.keepAliveTimeout = 65000;

  let closing = false;
  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    lifecycle.shuttingDown = true;
    logger.info('shutdown started', { signal });
    const force = setTimeout(() => {
      logger.error('forced shutdown after grace period');
      process.exit(1);
    }, graceMs);
    force.unref();
    server.close(async () => {
      try {
        await onShutdown();
        logger.info('shutdown complete');
        process.exit(0);
      } catch (err) {
        logger.error('error during shutdown', { err });
        process.exit(1);
      }
    });
    server.closeIdleConnections();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
  return server;
}

module.exports = { startServer };
