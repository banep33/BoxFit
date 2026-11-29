import { withDemoOrdersFirst } from '../seedData.js';
import { randomUUID } from 'crypto';
import fs from 'fs';
import { Router } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import { z } from 'zod';
import { BatchOrderInput } from '@boxfit/shared';
import { tenantOf } from '../auth.js';
import { HttpError, unprocessable } from '../errors.js';
import { buildComplianceCsv, buildComplianceReportHtml } from '../complianceReport.js';
import { getSampleCsvFilePath } from '../sampleCsv.js';
import { getRepository, ProcurementLog } from '../storage/repository.js';
import { runAudit } from '../workers/auditRunner.js';

const router = Router();

const MAX_CSV_BYTES = 10 * 1024 * 1024;
const MAX_CSV_ROWS = 25_000;
const MAX_ORDERS_PER_AUDIT = 5_000;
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

// ---------------- validation ----------------

const shortText = (max: number) => z.string().trim().min(1).max(max);
const dimension = z.number().positive().max(1000);
const percent = z.number().min(0).max(100);
const ppwrStatus = z.enum(['PASS', 'EXEMPT_ART24', 'VIOLATION']);

const logIdealBoxSchema = z.object({
  orderId: shortText(64),
  usedBoxCode: shortText(40),
  voidSpacePct: percent,
  idealLengthCm: dimension,
  idealWidthCm: dimension,
  idealHeightCm: dimension,
  potentialSavingsEur: z.number().min(0).max(100_000)
});

const resolveSchema = z.object({
  idealLengthCm: dimension,
  idealWidthCm: dimension,
  idealHeightCm: dimension
});

const exceptionSchema = z.object({
  id: shortText(64).optional(),
  orderId: shortText(64),
  boxCode: shortText(40),
  voidSpacePct: percent,
  reason: shortText(500),
  carrierId: shortText(64)
});

const shipmentSchema = z.object({
  id: shortText(64).optional(),
  orderId: shortText(64),
  boxCodes: z.array(shortText(40)).min(1).max(50),
  totalCostEur: z.number().min(0).max(1_000_000),
  voidSpacePct: percent,
  ppwrStatus,
  exceptionId: shortText(64).optional(),
  reason: z.string().trim().max(500).optional(),
  carrierId: shortText(64),
  source: z.enum(['desktop', 'mobile', 'api']),
  operatorId: shortText(64).optional(),
  cardboardSavedKg: z.number().min(0).max(100_000).optional()
});

const isoDate = z.string().refine(value => !Number.isNaN(Date.parse(value)), 'Must be an ISO date');
const shipmentFilterSchema = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  status: ppwrStatus.optional()
});

// ---------------- routes ----------------

// POST /api/audit/batch
router.post('/batch', upload.single('csvFile'), async (req, res, next) => {
  try {
    const tenantId = tenantOf(req);
    const repo = await getRepository();
    const [products, boxes, carriers] = await Promise.all([
      repo.getAllProducts(tenantId),
      repo.getAllBoxes(tenantId),
      repo.getAllCarriers(tenantId)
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

    const audit = await runAudit({
      orders: batchOrders,
      products,
      boxes,
      carrier: selectedCarrier,
      options: { monthlyVolumeTarget: MONTHLY_VOLUME_TARGET }
    });
    res.json({ ...audit, orders: withDemoOrdersFirst(audit.orders) });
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

// POST /api/audit/log-ideal-box (Handheld terminal, Article 24 / PPWR violation)
router.post('/log-ideal-box', async (req, res, next) => {
  try {
    const body = logIdealBoxSchema.parse(req.body);
    const log: ProcurementLog = {
      id: `proc-${randomUUID()}`,
      orderId: body.orderId,
      timestamp: new Date().toISOString(),
      usedBoxCode: body.usedBoxCode,
      voidSpacePct: body.voidSpacePct,
      idealLengthCm: body.idealLengthCm,
      idealWidthCm: body.idealWidthCm,
      idealHeightCm: body.idealHeightCm,
      potentialSavingsEur: body.potentialSavingsEur,
      status: 'pending_procurement',
      requestCount: 1
    };
    const savedLog = await (await getRepository()).insertProcurementLog(tenantOf(req), log);
    res.json({ success: true, log: savedLog });
  } catch (err) {
    next(err);
  }
});

// POST /api/audit/procurement-logs/resolve
router.post('/procurement-logs/resolve', async (req, res, next) => {
  try {
    const body = resolveSchema.parse(req.body);
    await (await getRepository()).resolveProcurementLogsByDimensions(
      tenantOf(req),
      body.idealLengthCm,
      body.idealWidthCm,
      body.idealHeightCm
    );
    res.json({ success: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/procurement-logs
router.get('/procurement-logs', async (req, res, next) => {
  try {
    res.json(await (await getRepository()).getAllProcurementLogs(tenantOf(req)));
  } catch (err) {
    next(err);
  }
});

// POST /api/audit/exceptions (EU PPWR Article 24 exception for market surveillance)
router.post('/exceptions', async (req, res, next) => {
  try {
    const body = exceptionSchema.parse(req.body);
    const record = await (await getRepository()).insertPpwrException(tenantOf(req), {
      id: body.id ?? `PPWR-EXC-${new Date().getFullYear()}-${randomUUID().slice(0, 8).toUpperCase()}`,
      orderId: body.orderId,
      timestamp: new Date().toISOString(),
      boxCode: body.boxCode,
      voidSpacePct: body.voidSpacePct,
      reason: body.reason,
      carrierId: body.carrierId
    });
    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/exceptions
router.get('/exceptions', async (req, res, next) => {
  try {
    res.json(await (await getRepository()).getAllPpwrExceptions(tenantOf(req)));
  } catch (err) {
    next(err);
  }
});

// POST /api/audit/shipments (central register of every packed shipment)
router.post('/shipments', async (req, res, next) => {
  try {
    const body = shipmentSchema.parse(req.body);
    const record = await (await getRepository()).insertShipment(tenantOf(req), {
      ...body,
      id: body.id ?? `SHP-${randomUUID()}`,
      timestamp: new Date().toISOString(),
      boxCount: body.boxCodes.length
    });
    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/shipments?from=&to=&status=
router.get('/shipments', async (req, res, next) => {
  try {
    const filter = shipmentFilterSchema.parse(req.query);
    res.json(await (await getRepository()).listShipments(tenantOf(req), filter));
  } catch (err) {
    next(err);
  }
});

async function loadCompliancePack(tenantId: string, query: unknown) {
  const filter = shipmentFilterSchema.parse(query);
  const repo = await getRepository();
  const [shipments, exceptions, logs] = await Promise.all([
    repo.listShipments(tenantId, filter),
    repo.getAllPpwrExceptions(tenantId),
    repo.getAllProcurementLogs(tenantId)
  ]);
  return { shipments, exceptions, logs, filter };
}

// GET /api/audit/export-compliance-csv
router.get('/export-compliance-csv', async (req, res, next) => {
  try {
    const { shipments, exceptions, logs } = await loadCompliancePack(tenantOf(req), req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="eu-ppwr-2025-40-compliance-audit.csv"');
    res.send(buildComplianceCsv(shipments, exceptions, logs));
  } catch (err) {
    next(err);
  }
});

// GET /api/audit/compliance-report (print-ready HTML; save as PDF from the browser print dialog)
router.get('/compliance-report', async (req, res, next) => {
  try {
    const { shipments, exceptions, logs, filter } = await loadCompliancePack(tenantOf(req), req.query);
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(buildComplianceReportHtml({ shipments, exceptions, logs, from: filter.from, to: filter.to }));
  } catch (err) {
    next(err);
  }
});

export default router;
