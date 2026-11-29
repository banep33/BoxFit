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
  insertPpwrException,
  getAllPpwrExceptions,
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

// POST /api/audit/exceptions (Persist EU PPWR Article 24 exception for market surveillance)
router.post('/exceptions', async (req, res, next) => {
  try {
    const { id, orderId, boxCode, voidSpacePct, reason, carrierId } = req.body;
    const record = await insertPpwrException({
      id: id || `PPWR-EXC-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      orderId: String(orderId || 'ORD-2026-UNKNOWN'),
      timestamp: new Date().toISOString(),
      boxCode: String(boxCode || 'BOX-L'),
      voidSpacePct: Number(voidSpacePct) || 55,
      reason: String(reason || 'Article 24.3(b) - Technical impossibility / fragile protection'),
      carrierId: String(carrierId || 'eu-express')
    });
    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/exceptions
router.get('/exceptions', async (req, res, next) => {
  try {
    const records = await getAllPpwrExceptions();
    res.json(records);
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/export-compliance-csv (Download official EU PPWR Article 10/24 audit trail CSV)
router.get('/export-compliance-csv', async (req, res, next) => {
  try {
    const [exceptions, logs] = await Promise.all([
      getAllPpwrExceptions(),
      getAllProcurementLogs()
    ]);

    const csvEscape = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows: string[] = [
      'record_type,record_id,order_id,timestamp,box_code,void_space_pct,carrier_or_ideal_box,occurrences,legal_basis_or_status'
    ];

    for (const exc of exceptions) {
      rows.push([
        'ARTICLE_24_EXCEPTION',
        exc.id,
        exc.orderId,
        exc.timestamp,
        exc.boxCode,
        exc.voidSpacePct,
        exc.carrierId,
        1,
        exc.reason
      ].map(csvEscape).join(','));
    }

    for (const log of logs) {
      rows.push([
        'PROCUREMENT_GAP',
        log.id,
        log.orderId,
        log.timestamp,
        log.usedBoxCode,
        log.voidSpacePct,
        `${log.idealLengthCm}x${log.idealWidthCm}x${log.idealHeightCm}cm`,
        log.requestCount || 1,
        log.status
      ].map(csvEscape).join(','));
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="eu-ppwr-2025-40-compliance-audit.csv"');
    res.send(rows.join('\n'));
  } catch (err) {
    next(err);
  }
});

export default router;
