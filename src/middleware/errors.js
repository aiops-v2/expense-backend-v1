'use strict';

// Every error response has the same shape: { error: { code, message } }.
// 4xx = the client's fault, 5xx = ours. The SLO sessions depend on that split
// being accurate, so only genuinely unexpected failures become 500.

class AppError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const badRequest = (message, code = 'validation_error') => new AppError(400, code, message);
const unauthenticated = (message = 'Sign in to continue') => new AppError(401, 'unauthenticated', message);
const notFound = (message = 'Not found') => new AppError(404, 'not_found', message);
const conflict = (message, code = 'conflict') => new AppError(409, code, message);

// Validates input with a zod schema; throws a 400 with the first issue's message.
function validate(schema, input) {
  const result = schema.safeParse(input);
  if (!result.success) {
    const issue = result.error.issues[0];
    throw badRequest(issue.message);
  }
  return result.data;
}

function notFoundHandler(req, res) {
  res.status(404).json({ error: { code: 'not_found', message: `No route for ${req.method} ${req.path}` } });
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof AppError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }

  // Errors raised by express.json(): malformed JSON, body too large, etc.
  if (err.type && Number.isInteger(err.status) && err.status >= 400 && err.status < 500) {
    const message = err.type === 'entity.parse.failed' ? 'Request body is not valid JSON' : err.message;
    return res.status(err.status).json({ error: { code: 'bad_request', message } });
  }

  console.error(`error: ${req.method} ${req.originalUrl} failed: ${err.code || err.name}: ${err.message}`);
  if (res.headersSent) return next(err);
  return res.status(500).json({ error: { code: 'internal_error', message: 'The server could not complete the request. Try again shortly.' } });
}

module.exports = { AppError, badRequest, unauthenticated, notFound, conflict, validate, notFoundHandler, errorHandler };
