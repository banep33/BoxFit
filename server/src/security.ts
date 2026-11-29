import cors from 'cors';
import { NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { HttpError } from './errors.js';

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_KEY_MAX_LENGTH = 128;

export const isProduction = (): boolean => process.env.NODE_ENV === 'production';

export function createCors(): RequestHandler {
  const allowed = (process.env.BOXFIT_CORS_ORIGINS ?? '')
    .split(',')
    .map(origin => origin.trim())
    .filter(Boolean);
  // `false` sends no CORS headers, so browsers only allow same-origin (the Vite proxy / reverse proxy).
  return cors({ origin: allowed.length > 0 ? allowed : false });
}

export function createRateLimiter(limit: number, windowMs = 60_000): RequestHandler {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skip: () => process.env.BOXFIT_RATE_LIMIT_DISABLED === '1',
    message: { error: 'Too many requests, retry later' }
  });
}

interface StoredResponse {
  status: number;
  body: unknown;
  expiresAt: number;
}

const idempotencyStore = new Map<string, StoredResponse>();

/** Replays the first response when a client retries a create with the same Idempotency-Key. */
export const idempotency: RequestHandler = (req, res, next) => {
  const key = req.header('Idempotency-Key');
  if (!key) return next();
  if (key.length > IDEMPOTENCY_KEY_MAX_LENGTH) {
    return next(new HttpError(400, 'Idempotency-Key is too long'));
  }

  const now = Date.now();
  for (const [storedKey, stored] of idempotencyStore) {
    if (stored.expiresAt <= now) idempotencyStore.delete(storedKey);
  }

  const scope = `${req.method}:${req.baseUrl}${req.path}:${key}`;
  const replay = idempotencyStore.get(scope);
  if (replay) {
    res.setHeader('Idempotent-Replayed', 'true');
    return res.status(replay.status).json(replay.body);
  }

  const originalJson = res.json.bind(res);
  res.json = (body: unknown) => {
    if (res.statusCode < 500) {
      idempotencyStore.set(scope, { status: res.statusCode, body, expiresAt: now + IDEMPOTENCY_TTL_MS });
    }
    return originalJson(body);
  };
  next();
};
