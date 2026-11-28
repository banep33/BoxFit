import { Router } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import fs from 'fs';
import { BatchOrderInput } from '@boxfit/shared';
import { runBatchFleetAudit } from '@boxfit/engine';
import { HttpError, unprocessable } from '../errors.js';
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

const MAX_CSV_BYTES = 5 * 1024 * 1024;
const MAX_CSV_ROWS = 5000;
const MAX_ORDERS_PER_AUDIT = 1000;
const MONTHLY_VOLUME_TARGET = 3000;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CSV_BYTES, files: 1 },
  fileFilter: (_req, file, callback) => {
    const looksLikeCsv = /\.csv$/i.test(file.originalname) || /csv|text\/plain/i.test(file.mimetype);
    if (looksLikeCsv) return callback(null, true);
    callback(new HttpError(400, 'Only CSV files are accepted'));
  }
});

type CsvRecord = Record<string, string | undefined>;
type OrderLines = Map<string, { productId: string; quantity: number }[]>;

function parseOrdersCsv(csv: string, skuToProductId: Map<string, string>): OrderLines {
  const records = parse(csv, { columns: true, skip_empty_lines: true, trim: true }) as CsvRecord[];
  if (records.length > MAX_CSV_ROWS) {
    throw new HttpError(413, `CSV may contain at most ${MAX_CSV_ROWS} rows`);
  }

  const orders: OrderLines = new Map();
  records.forEach((rec, index) => {
    const orderId = rec.order_id || rec.orderId || rec.order || rec.id || 'ORDER-1';
    const sku = (rec.sku || rec.item || rec.product || '').toUpperCase();
    const rawQuantity = rec.quantity || rec.qty || '1';
    const quantity = Number(rawQuantity);
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new HttpError(400, `Row ${index + 2}: quantity "${rawQuantity}" must be a positive integer`);
    }

    const productId = skuToProductId.get(sku);
    if (!productId) return;
    const lines = orders.get(orderId) ?? [];
    lines.push({ productId, quantity });
    orders.set(orderId, lines);
  });
  return orders;
}

// POST /api/audit/batch
router.post('/batch', upload.single('csvFile'), async (req, res, next) => {
  try {
    const [products, boxes, carriers] = await Promise.all([
      getAllProducts(),
      getAllBoxes(),
      getAllCarriers()
    ]);
    if (carriers.length === 0) throw new HttpError(409, 'No carriers are configured');

    const requestedCarrierId = typeof req.body?.carrierId === 'string' ? req.body.carrierId : undefined;
    const selectedCarrier = requestedCarrierId
      ? carriers.find(c => c.id === requestedCarrierId)
      : carriers[0];
    if (!selectedCarrier) throw unprocessable(`Unknown carrierId "${requestedCarrierId}"`);

    const skuToProductId = new Map<string, string>();
    for (const p of products) {
      skuToProductId.set(p.sku.toUpperCase(), p.id);
      skuToProductId.set(p.id.toUpperCase(), p.id);
    }

    const sampleCsvPath = getSampleCsvFilePath();
    const csvString = req.file
      ? req.file.buffer.toString('utf-8')
      : fs.existsSync(sampleCsvPath)
        ? fs.readFileSync(sampleCsvPath, 'utf-8')
        : '';
    const orders: OrderLines = csvString ? parseOrdersCsv(csvString, skuToProductId) : new Map();

    if (orders.size > MAX_ORDERS_PER_AUDIT) {
      throw new HttpError(413, `An audit may contain at most ${MAX_ORDERS_PER_AUDIT} orders`);
    }
    const batchOrders: BatchOrderInput[] = Array.from(orders.entries()).map(([orderId, items]) => ({
      orderId,
      items
    }));
    if (batchOrders.length === 0) {
      throw new HttpError(
        400,
        'No valid orders found in CSV. Please verify order_id, sku, and quantity columns.'
      );
    }

    res.json(
      runBatchFleetAudit(batchOrders, products, boxes, selectedCarrier, {
        monthlyVolumeTarget: MONTHLY_VOLUME_TARGET
      })
    );
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/sample-csv
router.get('/sample-csv', async (_req, res, next) => {
  try {
    const filePath = getSampleCsvFilePath();
    if (!fs.existsSync(filePath)) throw new HttpError(404, 'Sample CSV not found');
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
