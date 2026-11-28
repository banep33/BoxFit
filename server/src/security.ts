import { timingSafeEqual } from 'crypto';
import cors from 'cors';
import { NextFunction, Request, RequestHandler, Response } from 'express';
import rateLimit from 'express-rate-limit';
import { HttpError } from './errors.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// Read-only computations that use POST only because they carry a body.
const KEYLESS_POST_PATHS = new Set(['/api/pack', '/api/audit/batch']);
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_KEY_MAX_LENGTH = 128;

export const isProduction = (): boolean => process.env.NODE_ENV === 'production';

function keysMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Shared-secret gate for every state-changing request. It protects internal deployments;
 * it is not per-user authentication. Without a configured key the API stays open in
 * development and fails closed in production.
 */
export const apiKeyGuard: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  if (SAFE_METHODS.has(req.method) || KEYLESS_POST_PATHS.has(req.path)) return next();

  const expected = process.env.BOXFIT_API_KEY;
  if (!expected) {
    if (isProduction()) {
      return next(new HttpError(403, 'Mutations are disabled until BOXFIT_API_KEY is configured'));
    }
    return next();
  }
  if (!keysMatch(req.header('x-api-key'), expected)) {
    return next(new HttpError(401, 'Missing or invalid API key'));
  }
  next();
};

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
