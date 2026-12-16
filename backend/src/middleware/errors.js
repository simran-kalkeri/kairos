import mongoose from 'mongoose';
import { CycleError } from '../engine/graph.js';

export class HttpError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export function notFound(req, res) {
  res.status(404).json({ error: `No route for ${req.method} ${req.path}` });
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, ...(err.details ? { details: err.details } : {}) });
  }
  if (err instanceof CycleError) return res.status(400).json({ error: err.message });
  if (err instanceof mongoose.Error.ValidationError) {
    const details = Object.values(err.errors).map((e) =>
      e instanceof mongoose.Error.CastError ? `${e.path} has an invalid value` : e.message,
    );
    return res.status(400).json({ error: details.join('; '), details });
  }
  if (err instanceof mongoose.Error.CastError) {
    return res.status(400).json({ error: `${err.path} has an invalid value` });
  }
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Request body is not valid JSON' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request body is too large' });
  // Other request errors from body parsing (bad charset or encoding) are the client's.
  if (err.expose && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });

  console.error(err);
  return res.status(500).json({ error: 'Something went wrong on the server' });
}
