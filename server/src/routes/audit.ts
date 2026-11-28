import { Router } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import fs from 'fs';
import { BatchOrderInput } from '@boxfit/shared';
import { runBatchFleetAudit } from '@boxfit/engine';
import {
  getAllBoxes,
  getAllCarriers,
  getAllProducts,
  getSampleCsvFilePath,
  insertProcurementLog,
  getAllProcurementLogs,
  resolveProcurementLogsByDimensions,
  ProcurementLog
} from '../db.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage() });

// POST /api/audit/batch
router.post('/batch', upload.single('csvFile'), async (req, res, next) => {
  try {
    const [products, boxes, carriers] = await Promise.all([
      getAllProducts(),
      getAllBoxes(),
      getAllCarriers()
    ]);

    const skuToProductMap = new Map<string, string>();
    for (const p of products) {
      skuToProductMap.set(p.sku.toUpperCase(), p.id);
      skuToProductMap.set(p.id.toUpperCase(), p.id);
    }

    let carrierId = (req.body.carrierId as string) || carriers[0].id;
    let selectedCarrier = carriers.find(c => c.id === carrierId) || carriers[0];

    const ordersMap = new Map<string, { productId: string; quantity: number }[]>();

    if (req.file) {
      // Parse uploaded CSV
      const csvString = req.file.buffer.toString('utf-8');
      const records = parse(csvString, {
        columns: true,
        skip_empty_lines: true,
        trim: true
      });

      for (const rec of records) {
        // Look for common headers
        const orderId = rec.order_id || rec.orderId || rec.order || rec.id || 'ORDER-1';
        const sku = (rec.sku || rec.item || rec.product || '').toUpperCase();
        const quantity = parseInt(rec.quantity || rec.qty || '1', 10) || 1;

        const prodId = skuToProductMap.get(sku);
        if (prodId) {
          if (!ordersMap.has(orderId)) {
            ordersMap.set(orderId, []);
          }
          ordersMap.get(orderId)!.push({ productId: prodId, quantity });
        }
      }
    } else {
      // Use demo dataset from sampleOrders.csv
      const sampleCsvPath = getSampleCsvFilePath();
      if (fs.existsSync(sampleCsvPath)) {
        const csvString = fs.readFileSync(sampleCsvPath, 'utf-8');
        const records = parse(csvString, {
          columns: true,
          skip_empty_lines: true,
          trim: true
        });

        for (const rec of records) {
          const orderId = rec.order_id;
          const sku = (rec.sku || '').toUpperCase();
          const quantity = parseInt(rec.quantity || '1', 10) || 1;

          const prodId = skuToProductMap.get(sku);
          if (prodId) {
            if (!ordersMap.has(orderId)) {
              ordersMap.set(orderId, []);
            }
            ordersMap.get(orderId)!.push({ productId: prodId, quantity });
          }
        }
      }
    }

    const batchOrders: BatchOrderInput[] = Array.from(ordersMap.entries()).map(
      ([orderId, items]) => ({
        orderId,
        items
      })
    );

    if (batchOrders.length === 0) {
      return res.status(400).json({
        error: 'No valid orders found in CSV. Please verify order_id, sku, and quantity columns.'
      });
    }

    const auditResponse = runBatchFleetAudit(
      batchOrders,
      products,
      boxes,
      selectedCarrier,
      { monthlyVolumeTarget: 3000 }
    );

    res.json(auditResponse);
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/sample-csv
router.get('/sample-csv', async (req, res, next) => {
  try {
    const filePath = getSampleCsvFilePath();
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Sample CSV not found' });
    }
    res.download(filePath, 'sampleOrders.csv');
  } catch (err) {
    next(err);
  }
});

// POST /api/audit/log-ideal-box (Logged from Handheld Terminal when Article 24 / PPWR violation occurs)
router.post('/log-ideal-box', async (req, res, next) => {
  try {
    const {
      orderId,
      usedBoxCode,
      voidSpacePct,
      idealLengthCm,
      idealWidthCm,
      idealHeightCm,
      potentialSavingsEur
    } = req.body;

    const log: ProcurementLog = {
      id: `proc-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      orderId: orderId || 'ORD-2026-UNKNOWN',
      timestamp: new Date().toISOString(),
      usedBoxCode: usedBoxCode || 'BOX-L',
      voidSpacePct: Number(voidSpacePct) || 75,
      idealLengthCm: Number(idealLengthCm) || 38,
      idealWidthCm: Number(idealWidthCm) || 34,
      idealHeightCm: Number(idealHeightCm) || 14,
      potentialSavingsEur: Number(potentialSavingsEur) || 3.8,
      status: 'pending_procurement',
      requestCount: 1
    };

    const savedLog = await insertProcurementLog(log);
    res.json({ success: true, log: savedLog });
  } catch (err) {
    next(err);
  }
});

// POST /api/audit/procurement-logs/resolve
router.post('/procurement-logs/resolve', async (req, res, next) => {
  try {
    const { idealLengthCm, idealWidthCm, idealHeightCm } = req.body;
    await resolveProcurementLogsByDimensions(
      Number(idealLengthCm),
      Number(idealWidthCm),
      Number(idealHeightCm)
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/procurement-logs
router.get('/procurement-logs', async (req, res, next) => {
  try {
    const logs = await getAllProcurementLogs();
    res.json(logs);
  } catch (err) {
    next(err);
  }
});

export default router;
