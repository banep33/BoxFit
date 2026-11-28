import express, { Request, Response, NextFunction } from 'express';
import cors from 'cors';
import os from 'os';
import catalogRoutes from './routes/catalog.js';
import packRoutes from './routes/pack.js';
import auditRoutes from './routes/audit.js';
import demoRoutes from './routes/demo.js';
import { getDb } from './db.js';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));

// Health endpoint
app.get('/api/health', (req: Request, res: Response) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString() });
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
app.use('/api', catalogRoutes); // For /api/products, /api/boxes, /api/carriers CRUD
app.use('/api/pack', packRoutes);
app.use('/api/audit', auditRoutes);
app.use('/api/demo', demoRoutes);

// Error handling middleware
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  console.error('API Error:', err);
  const status = err.status || 400;
  res.status(status).json({
    error: err.message || 'Internal Server Error',
    details: err.issues || undefined
  });
});

// Ensure DB is initialized before listening
getDb()
  .then(() => {
    app.listen(Number(PORT), '0.0.0.0', () => {
      console.log(`[BoxFit 3D Server] Running on http://0.0.0.0:${PORT}`);
    });
  })
  .catch(err => {
    console.error('Failed to initialize database:', err);
    process.exit(1);
  });
