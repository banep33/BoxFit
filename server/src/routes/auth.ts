import { randomUUID } from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import {
  authMode,
  generateApiKey,
  hashApiKey,
  hashPassword,
  isSecureRequest,
  issueToken,
  sessionCookie,
  tenantOf,
  verifyPassword
} from '../auth.js';
import { HttpError, notFound } from '../errors.js';
import { createRateLimiter } from '../security.js';
import { getRepository } from '../storage/repository.js';

export const authRouter = Router();
export const usersRouter = Router();
export const apiKeysRouter = Router();

const loginSchema = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200) });
const roleSchema = z.enum(['packer', 'manager', 'admin']);
const createUserSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(200),
  role: roleSchema
});
const createKeySchema = z.object({ name: z.string().min(1).max(80), role: roleSchema.default('manager') });

const LOGIN_ATTEMPTS_PER_MINUTE = Number(process.env.BOXFIT_RATE_LOGIN ?? 10);
// Verifying against a throwaway hash keeps unknown-email and wrong-password timing similar.
const DUMMY_HASH = hashPassword('boxfit-timing-equaliser');

authRouter.get('/mode', (_req, res) => {
  res.json({ mode: authMode() });
});

authRouter.post('/login', createRateLimiter(LOGIN_ATTEMPTS_PER_MINUTE), async (req, res, next) => {
  try {
    const { email, password } = loginSchema.parse(req.body);
    const user = await (await getRepository()).findUserByEmail(email);
    const valid = verifyPassword(password, user?.passwordHash ?? DUMMY_HASH) && Boolean(user);
    if (!user || !valid) throw new HttpError(401, 'Invalid email or password');

    const authUser = { id: user.id, email: user.email, role: user.role, tenantId: user.tenantId };
    const token = issueToken(authUser);
    res.setHeader('Set-Cookie', sessionCookie(token, isSecureRequest(req)));
    res.json({ user: authUser, token });
  } catch (err) {
    next(err);
  }
});

authRouter.post('/logout', (req, res) => {
  res.setHeader('Set-Cookie', sessionCookie(null, isSecureRequest(req)));
  res.json({ success: true });
});

authRouter.get('/me', (req, res) => {
  const { id, email, role, tenantId, anonymous } = req.user!;
  res.json({ user: { id, email, role, tenantId }, anonymous: Boolean(anonymous) });
});

usersRouter.get('/', async (req, res, next) => {
  try {
    const users = await (await getRepository()).listUsers(tenantOf(req));
    res.json(users.map(({ passwordHash: _hash, ...rest }) => rest));
  } catch (err) {
    next(err);
  }
});

usersRouter.post('/', async (req, res, next) => {
  try {
    const body = createUserSchema.parse(req.body);
    const created = await (await getRepository()).createUser({
      id: `user-${randomUUID()}`,
      tenantId: tenantOf(req),
      email: body.email,
      passwordHash: hashPassword(body.password),
      role: body.role
    });
    const { passwordHash: _hash, ...safe } = created;
    res.status(201).json(safe);
  } catch (err) {
    next(err);
  }
});

usersRouter.delete('/:id', async (req, res, next) => {
  try {
    if (req.params.id === req.user!.id) throw new HttpError(409, 'You cannot delete your own account');
    if (!(await (await getRepository()).deleteUser(tenantOf(req), req.params.id))) throw notFound('User');
    res.json({ success: true, id: req.params.id });
  } catch (err) {
    next(err);
  }
});

apiKeysRouter.get('/', async (req, res, next) => {
  try {
    res.json(await (await getRepository()).listApiKeys(tenantOf(req)));
  } catch (err) {
    next(err);
  }
});

// The plaintext key is returned exactly once; only its SHA-256 hash is stored.
apiKeysRouter.post('/', async (req, res, next) => {
  try {
    const body = createKeySchema.parse(req.body);
    const key = generateApiKey();
    const record = await (await getRepository()).createApiKey({
      id: `key-${randomUUID()}`,
      tenantId: tenantOf(req),
      name: body.name,
      role: body.role,
      keyHash: hashApiKey(key)
    });
    res.status(201).json({ id: record.id, name: record.name, role: record.role, tenantId: record.tenantId, key });
  } catch (err) {
    next(err);
  }
});
