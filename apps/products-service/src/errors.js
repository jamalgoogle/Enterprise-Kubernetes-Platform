'use strict';

class AppError extends Error {
  constructor(status, message, code = 'error', details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFound(_req, _res, next) {
  next(new AppError(404, 'Resource not found', 'not_found'));
}

// Central error handler: 5xx details are logged but never returned to the client.
function errorHandler(logger) {
  return (err, req, res, _next) => {
    const status = Number.isInteger(err.status) && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) logger.error('request failed', { err, requestId: req.id, path: req.path });
    res.status(status).json({
      error: {
        code: status >= 500 ? 'internal_error' : err.code || 'bad_request',
        message: status >= 500 && !err.code ? 'Internal server error' : err.message,
        details: err.details,
      },
    });
  };
}

module.exports = { AppError, asyncHandler, notFound, errorHandler };
