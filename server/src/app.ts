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
import { apiKeyGuard, createCors, createRateLimiter } from './security.js';

const JSON_BODY_LIMIT = '1mb';
const PACK_REQUESTS_PER_MINUTE = Number(process.env.BOXFIT_RATE_PACK ?? 600);
const AUDIT_REQUESTS_PER_MINUTE = Number(process.env.BOXFIT_RATE_AUDIT ?? 20);

export const app = express();

app.use(helmet());
app.use(createCors());
app.use(express.json({ limit: JSON_BODY_LIMIT }));
app.use(apiKeyGuard);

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
    authentication: 'Optional X-API-Key header when BOXFIT_API_KEY env var is configured',
    endpoints: [
      { method: 'POST', path: '/api/pack', description: 'Deterministic 3D cartonization, DIM pricing, and PPWR check for a single order' },
      { method: 'POST', path: '/api/audit/batch', description: 'Batch CSV/JSON fleet audit & optimal carton candidate recommendation' },
      { method: 'GET', path: '/api/audit/exceptions', description: 'Persisted EU PPWR Article 24 exception certificates' },
      { method: 'POST', path: '/api/audit/exceptions', description: 'Record a persisted EU PPWR Article 24 exception' },
      { method: 'GET', path: '/api/audit/export-compliance-csv', description: 'Download EU PPWR Article 10/24 compliance audit CSV' },
      { method: 'GET', path: '/api/catalog', description: 'List products, carton fleet, and carrier DIM/surcharge tariffs' },
      { method: 'PUT', path: '/api/carriers/:id', description: 'Update carrier DIM divisor, weight tiers, fuel surcharge, and oversize rules' }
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
