import initSqlJs, { Database } from 'sql.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { BoxType, CarrierTariff, DemoPreset, Product } from '@boxfit/shared';
import { conflict } from './errors.js';
import {
  generateSampleOrdersCsv,
  SEED_BOXES,
  SEED_CARRIERS,
  SEED_PRESETS,
  SEED_PRODUCTS
} from './seedData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_DIR = process.env.BOXFIT_DATA_DIR
  ? path.resolve(process.env.BOXFIT_DATA_DIR)
  : path.resolve(__dirname, '../data');
const DB_FILE = path.join(DATA_DIR, 'boxfit.sqlite');
const SAMPLE_CSV_FILE = path.join(DATA_DIR, 'sampleOrders.csv');

let dbInstance: Database | null = null;

export async function getDb(): Promise<Database> {
  if (dbInstance) return dbInstance;

  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }

  const SQL = await initSqlJs();

  if (fs.existsSync(DB_FILE)) {
    const fileBuffer = fs.readFileSync(DB_FILE);
    dbInstance = new SQL.Database(fileBuffer);
    initSchema(dbInstance);
  } else {
    dbInstance = new SQL.Database();
    initSchema(dbInstance);
    seedInitialData(dbInstance);
    saveDb();
  }

  // Ensure sample CSV exists
  if (!fs.existsSync(SAMPLE_CSV_FILE)) {
    const { csvContent } = generateSampleOrdersCsv();
    fs.writeFileSync(SAMPLE_CSV_FILE, csvContent, 'utf-8');
  }

  return dbInstance;
}

export function saveDb(): void {
  if (!dbInstance) return;
  const data = dbInstance.export();
  const buffer = Buffer.from(data);
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, buffer);
  fs.renameSync(tmpFile, DB_FILE);
}

function initSchema(db: Database): void {
  db.run(`
    CREATE TABLE IF NOT EXISTS products (
      id TEXT PRIMARY KEY,
      sku TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      lengthCm REAL NOT NULL,
      widthCm REAL NOT NULL,
      heightCm REAL NOT NULL,
      weightKg REAL NOT NULL,
      fragile INTEGER NOT NULL,
      uprightOnly INTEGER NOT NULL,
      color TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS boxes (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      lengthCm REAL NOT NULL,
      widthCm REAL NOT NULL,
      heightCm REAL NOT NULL,
      maxWeightKg REAL NOT NULL,
      boxCostEur REAL NOT NULL,
      cardboardWeightKg REAL NOT NULL,
      active INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS carriers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      dimDivisor REAL NOT NULL,
      tiersJson TEXT NOT NULL,
      overweightPerKgEur REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS presets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      badge TEXT NOT NULL,
      carrierId TEXT NOT NULL,
      itemsJson TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS procurement_logs (
      id TEXT PRIMARY KEY,
      orderId TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      usedBoxCode TEXT NOT NULL,
      voidSpacePct REAL NOT NULL,
      idealLengthCm REAL NOT NULL,
      idealWidthCm REAL NOT NULL,
      idealHeightCm REAL NOT NULL,
      potentialSavingsEur REAL NOT NULL,
      status TEXT NOT NULL,
      requestCount INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS ppwr_exceptions (
      id TEXT PRIMARY KEY,
      orderId TEXT NOT NULL,
      timestamp TEXT NOT NULL,
      boxCode TEXT NOT NULL,
      voidSpacePct REAL NOT NULL,
      reason TEXT NOT NULL,
      carrierId TEXT NOT NULL
    );
  `);

  // Safe migrations for existing databases
  try {
    db.run('ALTER TABLE procurement_logs ADD COLUMN requestCount INTEGER NOT NULL DEFAULT 1;');
  } catch {
    // Column already exists
  }
  try {
    db.run('ALTER TABLE carriers ADD COLUMN metaJson TEXT;');
  } catch {
    // Column already exists
  }
}

function seedInitialData(db: Database): void {
  // Clear existing
  db.run('DELETE FROM products;');
  db.run('DELETE FROM boxes;');
  db.run('DELETE FROM carriers;');
  db.run('DELETE FROM presets;');

  const insertProd = db.prepare(`
    INSERT INTO products (id, sku, name, category, lengthCm, widthCm, heightCm, weightKg, fragile, uprightOnly, color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of SEED_PRODUCTS) {
    insertProd.run([
      p.id,
      p.sku,
      p.name,
      p.category,
      p.lengthCm,
      p.widthCm,
      p.heightCm,
      p.weightKg,
      p.fragile ? 1 : 0,
      p.uprightOnly ? 1 : 0,
      p.color
    ]);
  }
  insertProd.free();

  const insertBox = db.prepare(`
    INSERT INTO boxes (id, code, name, lengthCm, widthCm, heightCm, maxWeightKg, boxCostEur, cardboardWeightKg, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const b of SEED_BOXES) {
    insertBox.run([
      b.id,
      b.code,
      b.name,
      b.lengthCm,
      b.widthCm,
      b.heightCm,
      b.maxWeightKg,
      b.boxCostEur,
      b.cardboardWeightKg,
      b.active ? 1 : 0
    ]);
  }
  insertBox.free();

  const insertCarrier = db.prepare(`
    INSERT INTO carriers (id, name, dimDivisor, tiersJson, overweightPerKgEur)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const c of SEED_CARRIERS) {
    insertCarrier.run([
      c.id,
      c.name,
      c.dimDivisor,
      JSON.stringify(c.tiers),
      c.overweightPerKgEur
    ]);
  }
  insertCarrier.free();

  const insertPreset = db.prepare(`
    INSERT INTO presets (id, name, description, badge, carrierId, itemsJson)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  for (const pr of SEED_PRESETS) {
    insertPreset.run([
      pr.id,
      pr.name,
      pr.description,
      pr.badge,
      pr.carrierId,
      JSON.stringify(pr.items)
    ]);
  }
  insertPreset.free();
}

export async function resetDatabase(): Promise<void> {
  const db = await getDb();
  seedInitialData(db);
  const { csvContent } = generateSampleOrdersCsv();
  fs.writeFileSync(SAMPLE_CSV_FILE, csvContent, 'utf-8');
  saveDb();
}

// ---------------- PRODUCTS REPO ----------------

export async function getAllProducts(): Promise<Product[]> {
  const db = await getDb();
  const res = db.exec('SELECT * FROM products ORDER BY name ASC');
  if (res.length === 0) return [];
  const rows = res[0].values;
  return rows.map(r => ({
    id: String(r[0]),
    sku: String(r[1]),
    name: String(r[2]),
    category: String(r[3]),
    lengthCm: Number(r[4]),
    widthCm: Number(r[5]),
    heightCm: Number(r[6]),
    weightKg: Number(r[7]),
    fragile: Boolean(r[8]),
    uprightOnly: Boolean(r[9]),
    color: String(r[10])
  }));
}

export async function getProductById(id: string): Promise<Product | null> {
  const db = await getDb();
  const stmt = db.prepare('SELECT * FROM products WHERE id = ?');
  stmt.bind([id]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const r = stmt.get();
  stmt.free();
  return {
    id: String(r[0]),
    sku: String(r[1]),
    name: String(r[2]),
    category: String(r[3]),
    lengthCm: Number(r[4]),
    widthCm: Number(r[5]),
    heightCm: Number(r[6]),
    weightKg: Number(r[7]),
    fragile: Boolean(r[8]),
    uprightOnly: Boolean(r[9]),
    color: String(r[10])
  };
}

export async function upsertProduct(p: Product): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(`
    INSERT INTO products (id, sku, name, category, lengthCm, widthCm, heightCm, weightKg, fragile, uprightOnly, color)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      sku = excluded.sku,
      name = excluded.name,
      category = excluded.category,
      lengthCm = excluded.lengthCm,
      widthCm = excluded.widthCm,
      heightCm = excluded.heightCm,
      weightKg = excluded.weightKg,
      fragile = excluded.fragile,
      uprightOnly = excluded.uprightOnly,
      color = excluded.color
  `);
  try {
    stmt.run([
      p.id,
      p.sku,
      p.name,
      p.category,
      p.lengthCm,
      p.widthCm,
      p.heightCm,
      p.weightKg,
      p.fragile ? 1 : 0,
      p.uprightOnly ? 1 : 0,
      p.color
    ]);
  } catch (err) {
    throw toConflictIfUnique(err, `SKU "${p.sku}" already exists`);
  } finally {
    stmt.free();
  }
  saveDb();
}

export async function deleteProduct(id: string): Promise<boolean> {
  const db = await getDb();
  db.run('DELETE FROM products WHERE id = ?', [id]);
  const deleted = db.getRowsModified() > 0;
  if (deleted) saveDb();
  return deleted;
}

// ---------------- BOXES REPO ----------------

export async function getAllBoxes(): Promise<BoxType[]> {
  const db = await getDb();
  const res = db.exec('SELECT * FROM boxes ORDER BY (lengthCm * widthCm * heightCm) ASC');
  if (res.length === 0) return [];
  const rows = res[0].values;
  return rows.map(r => ({
    id: String(r[0]),
    code: String(r[1]),
    name: String(r[2]),
    lengthCm: Number(r[3]),
    widthCm: Number(r[4]),
    heightCm: Number(r[5]),
    maxWeightKg: Number(r[6]),
    boxCostEur: Number(r[7]),
    cardboardWeightKg: Number(r[8]),
    active: Boolean(r[9])
  }));
}

export async function getBoxById(id: string): Promise<BoxType | null> {
  const db = await getDb();
  const stmt = db.prepare('SELECT * FROM boxes WHERE id = ?');
  stmt.bind([id]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const r = stmt.get();
  stmt.free();
  return {
    id: String(r[0]),
    code: String(r[1]),
    name: String(r[2]),
    lengthCm: Number(r[3]),
    widthCm: Number(r[4]),
    heightCm: Number(r[5]),
    maxWeightKg: Number(r[6]),
    boxCostEur: Number(r[7]),
    cardboardWeightKg: Number(r[8]),
    active: Boolean(r[9])
  };
}

export async function upsertBox(b: BoxType): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(`
    INSERT INTO boxes (id, code, name, lengthCm, widthCm, heightCm, maxWeightKg, boxCostEur, cardboardWeightKg, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      code = excluded.code,
      name = excluded.name,
      lengthCm = excluded.lengthCm,
      widthCm = excluded.widthCm,
      heightCm = excluded.heightCm,
      maxWeightKg = excluded.maxWeightKg,
      boxCostEur = excluded.boxCostEur,
      cardboardWeightKg = excluded.cardboardWeightKg,
      active = excluded.active
  `);
  try {
    stmt.run([
      b.id,
      b.code,
      b.name,
      b.lengthCm,
      b.widthCm,
      b.heightCm,
      b.maxWeightKg,
      b.boxCostEur,
      b.cardboardWeightKg,
      b.active ? 1 : 0
    ]);
  } catch (err) {
    throw toConflictIfUnique(err, `Box code "${b.code}" already exists`);
  } finally {
    stmt.free();
  }
  saveDb();
}

export async function deleteBox(id: string): Promise<boolean> {
  const db = await getDb();
  db.run('DELETE FROM boxes WHERE id = ?', [id]);
  const deleted = db.getRowsModified() > 0;
  if (deleted) saveDb();
  return deleted;
}

// ---------------- CARRIERS REPO ----------------

export async function getAllCarriers(): Promise<CarrierTariff[]> {
  const db = await getDb();
  const res = db.exec('SELECT id, name, dimDivisor, tiersJson, overweightPerKgEur, metaJson FROM carriers');
  if (res.length === 0) return [];
  const rows = res[0].values;
  return rows.map(r => {
    const meta = r[5] ? JSON.parse(String(r[5])) : {};
    return {
      id: String(r[0]),
      name: String(r[1]),
      dimDivisor: Number(r[2]),
      tiers: JSON.parse(String(r[3])),
      overweightPerKgEur: Number(r[4]),
      ...meta
    };
  });
}

export async function getCarrierById(id: string): Promise<CarrierTariff | null> {
  const db = await getDb();
  const stmt = db.prepare('SELECT id, name, dimDivisor, tiersJson, overweightPerKgEur, metaJson FROM carriers WHERE id = ?');
  stmt.bind([id]);
  if (!stmt.step()) {
    stmt.free();
    return null;
  }
  const r = stmt.get();
  stmt.free();
  const meta = r[5] ? JSON.parse(String(r[5])) : {};
  return {
    id: String(r[0]),
    name: String(r[1]),
    dimDivisor: Number(r[2]),
    tiers: JSON.parse(String(r[3])),
    overweightPerKgEur: Number(r[4]),
    ...meta
  };
}

export async function upsertCarrier(c: CarrierTariff): Promise<void> {
  const db = await getDb();
  const meta = {
    ...(c.fuelSurchargePct !== undefined ? { fuelSurchargePct: c.fuelSurchargePct } : {}),
    ...(c.oversizeLengthCm !== undefined ? { oversizeLengthCm: c.oversizeLengthCm } : {}),
    ...(c.oversizeFeeEur !== undefined ? { oversizeFeeEur: c.oversizeFeeEur } : {}),
    ...(c.maxLengthPlusGirthCm !== undefined ? { maxLengthPlusGirthCm: c.maxLengthPlusGirthCm } : {}),
    ...(c.girthFeeEur !== undefined ? { girthFeeEur: c.girthFeeEur } : {})
  };
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO carriers (id, name, dimDivisor, tiersJson, overweightPerKgEur, metaJson)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  stmt.run([
    c.id,
    c.name,
    c.dimDivisor,
    JSON.stringify(c.tiers),
    c.overweightPerKgEur,
    JSON.stringify(meta)
  ]);
  stmt.free();
  saveDb();
}

// ---------------- PRESETS REPO ----------------

export async function getAllPresets(): Promise<DemoPreset[]> {
  const db = await getDb();
  const res = db.exec('SELECT * FROM presets');
  if (res.length === 0) return [];
  const rows = res[0].values;
  return rows.map(r => ({
    id: String(r[0]),
    name: String(r[1]),
    description: String(r[2]),
    badge: String(r[3]),
    carrierId: String(r[4]),
    items: JSON.parse(String(r[5]))
  }));
}

export function getSampleCsvFilePath(): string {
  return SAMPLE_CSV_FILE;
}

// ---------------- PROCUREMENT & AUDIT LOGS REPO ----------------

export interface ProcurementLog {
  id: string;
  orderId: string;
  timestamp: string;
  usedBoxCode: string;
  voidSpacePct: number;
  idealLengthCm: number;
  idealWidthCm: number;
  idealHeightCm: number;
  potentialSavingsEur: number;
  status: string;
  requestCount: number;
}

export async function insertProcurementLog(log: ProcurementLog): Promise<ProcurementLog> {
  const db = await getDb();

  // Check if a pending request for these exact box dimensions already exists
  const checkStmt = db.prepare(`
    SELECT id, requestCount FROM procurement_logs
    WHERE status = 'pending_procurement'
      AND idealLengthCm = ?
      AND idealWidthCm = ?
      AND idealHeightCm = ?
    LIMIT 1
  `);
  checkStmt.bind([log.idealLengthCm, log.idealWidthCm, log.idealHeightCm]);

  if (checkStmt.step()) {
    const existingRow = checkStmt.get();
    const existingId = String(existingRow[0]);
    const newCount = (Number(existingRow[1]) || 1) + 1;
    checkStmt.free();

    const updateStmt = db.prepare(`
      UPDATE procurement_logs
      SET orderId = ?, timestamp = ?, usedBoxCode = ?, voidSpacePct = ?, potentialSavingsEur = ?, requestCount = ?
      WHERE id = ?
    `);
    updateStmt.run([
      log.orderId,
      log.timestamp,
      log.usedBoxCode,
      log.voidSpacePct,
      log.potentialSavingsEur,
      newCount,
      existingId
    ]);
    updateStmt.free();
    saveDb();

    return {
      ...log,
      id: existingId,
      requestCount: newCount
    };
  }
  checkStmt.free();

  const stmt = db.prepare(`
    INSERT OR REPLACE INTO procurement_logs (id, orderId, timestamp, usedBoxCode, voidSpacePct, idealLengthCm, idealWidthCm, idealHeightCm, potentialSavingsEur, status, requestCount)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run([
    log.id,
    log.orderId,
    log.timestamp,
    log.usedBoxCode,
    log.voidSpacePct,
    log.idealLengthCm,
    log.idealWidthCm,
    log.idealHeightCm,
    log.potentialSavingsEur,
    log.status,
    log.requestCount || 1
  ]);
  stmt.free();
  saveDb();

  return { ...log, requestCount: log.requestCount || 1 };
}

export async function resolveProcurementLogsByDimensions(
  idealLengthCm: number,
  idealWidthCm: number,
  idealHeightCm: number
): Promise<void> {
  const db = await getDb();
  const stmt = db.prepare(`
    UPDATE procurement_logs
    SET status = 'added_to_fleet'
    WHERE status = 'pending_procurement'
      AND idealLengthCm = ?
      AND idealWidthCm = ?
      AND idealHeightCm = ?
  `);
  stmt.run([idealLengthCm, idealWidthCm, idealHeightCm]);
  stmt.free();
  saveDb();
}

export async function getAllProcurementLogs(): Promise<ProcurementLog[]> {
  const db = await getDb();
  // Aggregate by dimensions in case legacy DB has unmerged duplicate rows
  const res = db.exec(`
    SELECT
      MAX(id) as id,
      MAX(orderId) as orderId,
      MAX(timestamp) as timestamp,
      MAX(usedBoxCode) as usedBoxCode,
      ROUND(AVG(voidSpacePct), 1) as voidSpacePct,
      idealLengthCm,
      idealWidthCm,
      idealHeightCm,
      ROUND(AVG(potentialSavingsEur), 2) as potentialSavingsEur,
      status,
      SUM(COALESCE(requestCount, 1)) as requestCount
    FROM procurement_logs
    WHERE status = 'pending_procurement'
    GROUP BY idealLengthCm, idealWidthCm, idealHeightCm, status
    ORDER BY requestCount DESC, timestamp DESC
  `);
  if (res.length === 0) return [];
  const rows = res[0].values;
  return rows.map(r => ({
    id: String(r[0]),
    orderId: String(r[1]),
    timestamp: String(r[2]),
    usedBoxCode: String(r[3]),
    voidSpacePct: Number(r[4]),
    idealLengthCm: Number(r[5]),
    idealWidthCm: Number(r[6]),
    idealHeightCm: Number(r[7]),
    potentialSavingsEur: Number(r[8]),
    status: String(r[9]),
    requestCount: Number(r[10]) || 1
  }));
}

// ---------------- EU PPWR ARTICLE 24 EXCEPTIONS REPO ----------------

export interface PpwrExceptionRow {
  id: string;
  orderId: string;
  timestamp: string;
  boxCode: string;
  voidSpacePct: number;
  reason: string;
  carrierId: string;
}

export async function insertPpwrException(exc: PpwrExceptionRow): Promise<PpwrExceptionRow> {
  const db = await getDb();
  const stmt = db.prepare(`
    INSERT OR REPLACE INTO ppwr_exceptions (id, orderId, timestamp, boxCode, voidSpacePct, reason, carrierId)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  stmt.run([
    exc.id,
    exc.orderId,
    exc.timestamp,
    exc.boxCode,
    exc.voidSpacePct,
    exc.reason,
    exc.carrierId
  ]);
  stmt.free();
  saveDb();
  return exc;
}

export async function getAllPpwrExceptions(): Promise<PpwrExceptionRow[]> {
  const db = await getDb();
  const res = db.exec(
    'SELECT id, orderId, timestamp, boxCode, voidSpacePct, reason, carrierId FROM ppwr_exceptions ORDER BY timestamp DESC'
  );
  if (res.length === 0) return [];
  return res[0].values.map(r => ({
    id: String(r[0]),
    orderId: String(r[1]),
    timestamp: String(r[2]),
    boxCode: String(r[3]),
    voidSpacePct: Number(r[4]),
    reason: String(r[5]),
    carrierId: String(r[6])
  }));
}

function toConflictIfUnique(err: unknown, message: string): unknown {
  return err instanceof Error && /UNIQUE constraint failed/i.test(err.message) ? conflict(message) : err;
}
