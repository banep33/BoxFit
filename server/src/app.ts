import express, { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import multer from 'multer';
import { ZodError } from 'zod';
import os from 'os';
import catalogRoutes from './routes/catalog.js';
import packRoutes from './routes/pack.js';
import auditRoutes from './routes/audit.js';
import demoRoutes from './routes/demo.js';
import { HttpError } from './errors.js';
import { authenticate, authorize } from './auth.js';
import { apiKeysRouter, authRouter, usersRouter } from './routes/auth.js';
import { createCors, createRateLimiter } from './security.js';

const JSON_BODY_LIMIT = '1mb';
const PACK_REQUESTS_PER_MINUTE = Number(process.env.BOXFIT_RATE_PACK ?? 600);
const AUDIT_REQUESTS_PER_MINUTE = Number(process.env.BOXFIT_RATE_AUDIT ?? 20);

export const app = express();

app.use(helmet());
app.use(createCors());
app.use(express.json({ limit: JSON_BODY_LIMIT }));
app.use('/api', authenticate, authorize);

// Health endpoint
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
});

// OpenAPI-style integration documentation endpoint for WMS/ERP & Shopify/WooCommerce webhooks
app.get('/api/docs', (_req: Request, res: Response) => {
  res.json({
    name: 'BoxFit 3D Cartonization & EU PPWR API',
    version: '1.1.0',
    regulation: 'Regulation (EU) 2025/40 (PPWR <= 50% void ratio)',
    authentication:
      'Session cookie (HttpOnly) or Authorization: Bearer <token> from POST /api/auth/login, or X-API-Key for tenant integration keys. Roles: packer < manager < admin. BOXFIT_AUTH_MODE=optional only in development/test.',
    endpoints: [
      { method: 'POST', path: '/api/auth/login', description: 'Sign in with email and password; sets the session cookie and returns a bearer token' },
      { method: 'POST', path: '/api/auth/logout', description: 'Clear the session cookie' },
      { method: 'GET', path: '/api/auth/me', description: 'Current user, role and tenant' },
      { method: 'GET|POST|DELETE', path: '/api/users', description: 'Admin: list, create and remove users of the tenant' },
      { method: 'GET|POST', path: '/api/api-keys', description: 'Admin: list and create per-tenant integration API keys (plaintext shown once)' },
      { method: 'POST', path: '/api/pack', description: 'Deterministic 3D cartonization (rigid cartons, poly mailers, diagonal placement, crush limits and hazard groups), DIM pricing and PPWR check for a single order' },
      { method: 'POST', path: '/api/audit/batch', description: 'Batch CSV fleet audit (up to 25,000 rows / 5,000 orders, run in a worker thread) with up to two complementary carton recommendations and a fleet swap suggestion' },
      { method: 'GET', path: '/api/audit/exceptions', description: 'Persisted EU PPWR Article 24 exception certificates' },
      { method: 'POST', path: '/api/audit/exceptions', description: 'Record an EU PPWR Article 24 exception (validated)' },
      { method: 'POST', path: '/api/audit/shipments', description: 'Register a packed shipment (PASS, EXEMPT_ART24 or VIOLATION) in the central PPWR register' },
      { method: 'GET', path: '/api/audit/shipments', description: 'List packed shipments, filter with from, to and status' },
      { method: 'POST', path: '/api/audit/log-ideal-box', description: 'Log a request for a new carton dimension raised by an Article 24 case' },
      { method: 'GET', path: '/api/audit/procurement-logs', description: 'Open requests for new carton dimensions' },
      { method: 'POST', path: '/api/audit/procurement-logs/resolve', description: 'Mark requests for given dimensions as added to the fleet' },
      { method: 'GET', path: '/api/audit/export-compliance-csv', description: 'Download the EU PPWR Article 10/24 compliance CSV (shipments, exceptions, procurement gaps; formula-injection safe)' },
      { method: 'GET', path: '/api/audit/compliance-report', description: 'Print-ready HTML compliance dossier under Regulation (EU) 2025/40 (save as PDF from the print dialog)' },
      { method: 'GET', path: '/api/catalog', description: 'List products, carton fleet and carrier DIM/surcharge tariffs for the tenant' },
      { method: 'POST|PUT|DELETE', path: '/api/catalog/products, /api/catalog/boxes', description: 'Manager: catalog CRUD' },
      { method: 'PUT', path: '/api/catalog/carriers/:id', description: 'Update carrier DIM divisor, weight tiers, fuel surcharge, oversize and girth rules (unsent surcharge fields are preserved)' },
      { method: 'GET', path: '/api/demo/presets', description: 'Demo order presets' },
      { method: 'POST', path: '/api/demo/reset', description: 'Admin: reset the tenant catalog to seed data (disabled in production unless BOXFIT_ALLOW_DEMO_RESET=1)' }
    ]
  });
});

// Network info endpoint for Mobile QR code
app.get('/api/network-info', (req: Request, res: Response) => {
  const interfaces = os.networkInterfaces();
  let selectedIp = '';

  // Look specifically for Wi-Fi or Ethernet first (ignore virtual adapters)
  for (const name of Object.keys(interfaces)) {
    const isVirtual = name.toLowerCase().includes('vethernet') ||
                      name.toLowerCase().includes('hyper-v') ||
                      name.toLowerCase().includes('wsl') ||
                      name.toLowerCase().includes('virtual') ||
                      name.toLowerCase().includes('bluetooth');
    if (isVirtual) continue;

    for (const net of interfaces[name] || []) {
      if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
        selectedIp = net.address;
        break;
      }
    }
    if (selectedIp) break;
  }

  // Fallback to any valid IPv4
  if (!selectedIp) {
    for (const name of Object.keys(interfaces)) {
      for (const net of interfaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal && !net.address.startsWith('169.254')) {
          selectedIp = net.address;
          break;
        }
      }
      if (selectedIp) break;
    }
  }

  const localIp = selectedIp || 'localhost';
  res.json({ localIp, clientPort: 5173, fullUrl: `https://${localIp}:5173` });
});

// Mount modular routes
app.use('/api/catalog', catalogRoutes);
app.use('/api/pack', createRateLimiter(PACK_REQUESTS_PER_MINUTE), packRoutes);
app.use('/api/audit', createRateLimiter(AUDIT_REQUESTS_PER_MINUTE), auditRoutes);
app.use('/api/demo', demoRoutes);
app.use('/api/auth', authRouter);
app.use('/api/users', usersRouter);
app.use('/api/api-keys', apiKeysRouter);

app.use('/api', (_req: Request, _res: Response, next: NextFunction) => {
  next(new HttpError(404, 'Endpoint not found'));
});

// Error handling middleware
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ZodError) {
    return res.status(400).json({ error: 'Validation failed', details: err.issues });
  }
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: err.message, details: err.details });
  }
  if (err instanceof multer.MulterError) {
    const status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    return res.status(status).json({ error: err.message });
  }
  const clientError = err as { status?: number; expose?: boolean; message?: string };
  if (typeof clientError.status === 'number' && clientError.status >= 400 && clientError.status < 500) {
    return res
      .status(clientError.status)
      .json({ error: clientError.expose ? clientError.message : 'Bad request' });
  }
  console.error('API Error:', err);
  res.status(500).json({ error: 'Internal Server Error' });
});
