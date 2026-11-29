import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'crypto';
import { NextFunction, Request, RequestHandler, Response } from 'express';
import { AuthUser, UserRole } from '@boxfit/shared';
import { HttpError } from './errors.js';
import { DEFAULT_TENANT_ID, getRepository } from './storage/repository.js';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser & { anonymous?: boolean };
  }
}

export const SESSION_COOKIE = 'boxfit_session';
const SESSION_TTL_SECONDS = 12 * 60 * 60;
const ROLE_RANK: Record<UserRole, number> = { packer: 1, manager: 2, admin: 3 };
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
// Read-only computations that use POST only because they carry a body (kept open when only the legacy shared key is configured).
const KEYLESS_POST_PATHS = new Set(['/api/pack', '/api/audit/batch']);
const PUBLIC_PATHS = new Set(['/api/health', '/api/docs', '/api/auth/login', '/api/auth/mode']);

const normalizedPath = (req: Request): string => req.originalUrl.split('?')[0].replace(/\/+$/, '') || '/';

const isProduction = (): boolean => process.env.NODE_ENV === 'production';

/** Production is always strict. Elsewhere BOXFIT_AUTH_MODE=optional lets anonymous requests through. */
export const authMode = (): 'required' | 'optional' =>
  isProduction() || process.env.BOXFIT_AUTH_MODE === 'required' ? 'required' : 'optional';

// ---------------- passwords ----------------

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, saltHex, hashHex] = stored.split('$');
  if (scheme !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(password, Buffer.from(saltHex, 'hex'), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

// ---------------- session tokens (HS256 JWT) ----------------

const b64 = (value: Buffer | string): string => Buffer.from(value).toString('base64url');

function authSecret(): string {
  const secret = process.env.BOXFIT_AUTH_SECRET;
  if (secret) return secret;
  if (isProduction()) throw new Error('BOXFIT_AUTH_SECRET must be set in production');
  return 'boxfit-dev-only-secret';
}

export function assertAuthConfig(): void {
  authSecret();
}

function sign(data: string): string {
  return createHmac('sha256', authSecret()).update(data).digest('base64url');
}

export function issueToken(user: AuthUser): string {
  const header = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = b64(
    JSON.stringify({
      sub: user.id,
      tid: user.tenantId,
      role: user.role,
      email: user.email,
      iss: 'boxfit-3d',
      exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS
    })
  );
  return `${header}.${payload}.${sign(`${header}.${payload}`)}`;
}

export function verifyToken(token: string): AuthUser | null {
  const [header, payload, signature] = token.split('.');
  if (!header || !payload || !signature) return null;
  const expected = Buffer.from(sign(`${header}.${payload}`));
  const provided = Buffer.from(signature);
  if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;
  try {
    const head = JSON.parse(Buffer.from(header, 'base64url').toString());
    if (head.alg !== 'HS256') return null;
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (claims.iss !== 'boxfit-3d' || typeof claims.exp !== 'number' || claims.exp < Date.now() / 1000) return null;
    if (!(claims.role in ROLE_RANK)) return null;
    return { id: claims.sub, tenantId: claims.tid, role: claims.role, email: claims.email };
  } catch {
    return null;
  }
}

export function sessionCookie(token: string | null, secure: boolean): string {
  const parts = [`${SESSION_COOKIE}=${token ?? ''}`, 'Path=/', 'HttpOnly', 'SameSite=Lax'];
  parts.push(token ? `Max-Age=${SESSION_TTL_SECONDS}` : 'Max-Age=0');
  if (secure) parts.push('Secure');
  return parts.join('; ');
}

export const isSecureRequest = (req: Request): boolean => isProduction() || req.secure || req.header('x-forwarded-proto') === 'https';

function readCookie(req: Request, name: string): string | undefined {
  const raw = req.header('cookie');
  if (!raw) return undefined;
  for (const part of raw.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}

// ---------------- API keys ----------------

export const hashApiKey = (key: string): string => createHash('sha256').update(key).digest('hex');
export const generateApiKey = (): string => `bfx_${randomBytes(24).toString('base64url')}`;

function keysMatch(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

// ---------------- middleware ----------------

const demoAdmin: AuthUser = { id: 'anonymous', email: 'anonymous@local', role: 'admin', tenantId: DEFAULT_TENANT_ID };

/** Resolves the caller from a bearer token, session cookie or API key, and enforces the auth mode. */
export const authenticate: RequestHandler = async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const bearer = req.header('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1];
    const token = bearer ?? readCookie(req, SESSION_COOKIE);
    const apiKey = req.header('x-api-key');

    if (token && !token.startsWith('bfx_')) {
      const user = verifyToken(token);
      if (user) req.user = user;
    }
    const keyCandidate = apiKey ?? (bearer?.startsWith('bfx_') ? bearer : undefined);
    if (!req.user && keyCandidate) {
      const legacy = process.env.BOXFIT_API_KEY;
      if (legacy && keysMatch(keyCandidate, legacy)) {
        req.user = { id: 'legacy-api-key', email: 'integration@api-key', role: 'admin', tenantId: DEFAULT_TENANT_ID };
      } else {
        const stored = await (await getRepository()).findApiKeyByHash(hashApiKey(keyCandidate));
        if (stored) {
          req.user = { id: `key:${stored.id}`, email: `${stored.name}@api-key`, role: stored.role, tenantId: stored.tenantId };
        }
      }
    }

    if (req.user) return next();
    if (PUBLIC_PATHS.has(normalizedPath(req))) return next();
    if (token || keyCandidate) return next(new HttpError(401, 'Invalid or expired credentials'));

    if (authMode() === 'required') return next(new HttpError(401, 'Authentication required'));

    // Optional mode (development / test). A configured legacy shared key still gates every mutation.
    const legacyKeyConfigured = Boolean(process.env.BOXFIT_API_KEY);
    const isMutation = !SAFE_METHODS.has(req.method) && !KEYLESS_POST_PATHS.has(normalizedPath(req));
    if (legacyKeyConfigured && isMutation) return next(new HttpError(401, 'Missing or invalid API key'));
    req.user = { ...demoAdmin, anonymous: true };
    next();
  } catch (err) {
    next(err);
  }
};

interface Rule {
  method: string;
  path: RegExp;
  role: UserRole;
}

/** RBAC matrix. First matching rule wins; unmatched routes default to `manager`. */
const RULES: Rule[] = [
  { method: 'GET', path: /^\/api\/auth\/me$/, role: 'packer' },
  { method: 'POST', path: /^\/api\/auth\/logout$/, role: 'packer' },
  { method: 'GET', path: /^\/api\/catalog$/, role: 'packer' },
  { method: 'GET', path: /^\/api\/network-info$/, role: 'packer' },
  { method: 'POST', path: /^\/api\/pack$/, role: 'packer' },
  { method: 'POST', path: /^\/api\/audit\/(shipments|exceptions|log-ideal-box)$/, role: 'packer' },
  { method: 'GET', path: /^\/api\/demo\/presets$/, role: 'packer' },
  { method: 'POST', path: /^\/api\/demo\/reset$/, role: 'admin' },
  { method: '*', path: /^\/api\/(users|api-keys)(\/|$)/, role: 'admin' }
];

export const authorize: RequestHandler = (req: Request, _res: Response, next: NextFunction) => {
  const path = normalizedPath(req);
  if (PUBLIC_PATHS.has(path) || !req.user) return next();
  const rule = RULES.find(r => (r.method === '*' || r.method === req.method) && r.path.test(path));
  const required: UserRole = rule?.role ?? 'manager';
  if (ROLE_RANK[req.user.role] < ROLE_RANK[required]) {
    return next(new HttpError(403, `Role "${req.user.role}" is not allowed to perform this action`));
  }
  next();
};

export const tenantOf = (req: Request): string => req.user?.tenantId ?? DEFAULT_TENANT_ID;

/** Seeds demo accounts outside production and an optional bootstrap admin from the environment. */
export async function seedAccounts(): Promise<void> {
  const repo = await getRepository();
  const ensure = async (email: string, password: string, role: UserRole): Promise<void> => {
    if (await repo.findUserByEmail(email)) return;
    await repo.createUser({
      id: `user-${randomBytes(8).toString('hex')}`,
      tenantId: DEFAULT_TENANT_ID,
      email,
      passwordHash: hashPassword(password),
      role
    });
  };

  if (!isProduction()) {
    const demoPassword = process.env.BOXFIT_DEMO_PASSWORD ?? 'boxfit-demo';
    await ensure('admin@boxfit.local', demoPassword, 'admin');
    await ensure('manager@boxfit.local', demoPassword, 'manager');
    await ensure('packer@boxfit.local', demoPassword, 'packer');
  }
  const { BOXFIT_ADMIN_EMAIL: email, BOXFIT_ADMIN_PASSWORD: password } = process.env;
  if (email && password) await ensure(email, password, 'admin');
}
