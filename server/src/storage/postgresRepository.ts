import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  BoxType,
  CarrierTariff,
  DemoPreset,
  PackedShipmentRecord,
  Product
} from '@boxfit/shared';
import { conflict } from '../errors.js';
import { SEED_BOXES, SEED_CARRIERS, SEED_PRESETS, SEED_PRODUCTS } from '../seedData.js';
import {
  ApiKeyRecord,
  DEFAULT_TENANT_ID,
  PpwrExceptionRow,
  ProcurementLog,
  Repository,
  ShipmentFilter,
  UserRecord
} from './repository.js';
import { createSqlClient, Row, SqlClient } from './sqlClient.js';
import { buildSeedProcurementLogs, SEED_REQUEST_PREFIX } from '../seedRequests.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// Works from both src/ (tsx) and dist/ (tsc output does not copy .sql files).
const SCHEMA_CANDIDATES = [
  path.join(here, 'schema.postgres.sql'),
  path.resolve(here, '../../src/storage/schema.postgres.sql')
];

const iso = (value: unknown): string => new Date(value as string | number | Date).toISOString();
const num = (value: unknown): number => Number(value);
const optNum = (value: unknown): number | undefined =>
  value === null || value === undefined ? undefined : Number(value);

function mapProduct(r: Row): Product {
  return {
    id: String(r.id),
    sku: String(r.sku),
    name: String(r.name),
    category: String(r.category),
    lengthCm: num(r.length_cm),
    widthCm: num(r.width_cm),
    heightCm: num(r.height_cm),
    weightKg: num(r.weight_kg),
    fragile: Boolean(r.fragile),
    uprightOnly: Boolean(r.upright_only),
    color: String(r.color),
    compressible: Boolean(r.compressible),
    maxLoadAboveKg: optNum(r.max_load_above_kg),
    compatibilityGroup: String(r.compatibility_group ?? 'standard') as Product['compatibilityGroup']
  };
}

function mapBox(r: Row): BoxType {
  return {
    id: String(r.id),
    code: String(r.code),
    name: String(r.name),
    lengthCm: num(r.length_cm),
    widthCm: num(r.width_cm),
    heightCm: num(r.height_cm),
    maxWeightKg: num(r.max_weight_kg),
    boxCostEur: num(r.box_cost_eur),
    cardboardWeightKg: num(r.cardboard_weight_kg),
    active: Boolean(r.active),
    containerType: String(r.container_type ?? 'box') as BoxType['containerType'],
    maxThicknessCm: optNum(r.max_thickness_cm)
  };
}

const asJson = <T>(value: unknown): T => (typeof value === 'string' ? JSON.parse(value) : (value as T));

function mapCarrier(r: Row): CarrierTariff {
  return {
    id: String(r.id),
    name: String(r.name),
    dimDivisor: num(r.dim_divisor),
    tiers: asJson(r.tiers_json),
    overweightPerKgEur: num(r.overweight_per_kg_eur),
    ...asJson<Record<string, number>>(r.meta_json ?? {})
  };
}

function mapProcurement(r: Row): ProcurementLog {
  return {
    id: String(r.id),
    orderId: String(r.order_id),
    timestamp: iso(r.timestamp),
    usedBoxCode: String(r.used_box_code),
    voidSpacePct: num(r.void_space_pct),
    idealLengthCm: num(r.ideal_length_cm),
    idealWidthCm: num(r.ideal_width_cm),
    idealHeightCm: num(r.ideal_height_cm),
    potentialSavingsEur: num(r.potential_savings_eur),
    status: String(r.status),
    requestCount: num(r.request_count) || 1
  };
}

function mapShipment(r: Row): PackedShipmentRecord {
  return {
    id: String(r.id),
    orderId: String(r.order_id),
    timestamp: iso(r.timestamp),
    boxCodes: asJson<string[]>(r.box_codes_json),
    boxCount: num(r.box_count),
    totalCostEur: num(r.total_cost_eur),
    voidSpacePct: num(r.void_space_pct),
    ppwrStatus: String(r.ppwr_status) as PackedShipmentRecord['ppwrStatus'],
    exceptionId: (r.exception_id as string | null) ?? null,
    reason: (r.reason as string | null) ?? null,
    carrierId: String(r.carrier_id),
    source: String(r.source) as PackedShipmentRecord['source'],
    operatorId: (r.operator_id as string | null) ?? null,
    cardboardSavedKg: num(r.cardboard_saved_kg ?? 0)
  };
}

function mapUser(r: Row): UserRecord {
  return {
    id: String(r.id),
    tenantId: String(r.tenant_id),
    email: String(r.email),
    passwordHash: String(r.password_hash),
    role: String(r.role) as UserRecord['role'],
    createdAt: iso(r.created_at)
  };
}

const isUniqueViolation = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && (err as { code?: string }).code === '23505';

async function withUniqueConflict<T>(work: Promise<T>, message: string): Promise<T> {
  try {
    return await work;
  } catch (err) {
    throw isUniqueViolation(err) ? conflict(message) : err;
  }
}

export class PostgresRepository implements Repository {
  private sql!: SqlClient;

  async init(): Promise<void> {
    this.sql = await createSqlClient();
    const schemaPath = SCHEMA_CANDIDATES.find(candidate => fs.existsSync(candidate));
    if (!schemaPath) throw new Error('schema.postgres.sql not found');
    await this.sql.exec(fs.readFileSync(schemaPath, 'utf-8'));

    const [{ count }] = await this.sql.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM presets');
    if (Number(count) === 0) await this.seedPresets(this.sql);
    await this.ensureTenant(DEFAULT_TENANT_ID, 'Default warehouse');
    await this.topUpSeed(DEFAULT_TENANT_ID);
  }

  /** Adds seed products and cartons that an older database is missing, without touching existing rows. */
  private async topUpSeed(tenantId: string): Promise<void> {
    await this.sql.transaction(async tx => {
      const products = new Set((await tx.query('SELECT id FROM products WHERE tenant_id = $1', [tenantId])).map(r => String(r.id)));
      const boxes = new Set((await tx.query('SELECT id FROM boxes WHERE tenant_id = $1', [tenantId])).map(r => String(r.id)));
      await this.writeProducts(tx, tenantId, SEED_PRODUCTS.filter(p => !products.has(p.id)));
      for (const b of SEED_BOXES) if (!boxes.has(b.id)) await this.writeBox(tx, tenantId, b);
      await this.refreshSeedRequests(tx, tenantId);
    });
  }

  async close(): Promise<void> {
    await this.sql.close();
  }

  // ---------------- TENANTS ----------------

  async ensureTenant(tenantId: string, name: string): Promise<void> {
    await this.sql.transaction(async tx => {
      const created = await tx.run(
        'INSERT INTO tenants (id, name) VALUES ($1, $2) ON CONFLICT (id) DO NOTHING',
        [tenantId, name]
      );
      if (created > 0) await this.seedCatalog(tx, tenantId);
    });
  }

  async resetTenant(tenantId: string): Promise<void> {
    await this.sql.transaction(async tx => {
      for (const table of ['products', 'boxes', 'carriers', 'procurement_logs', 'ppwr_exceptions', 'packed_shipments']) {
        await tx.run(`DELETE FROM ${table} WHERE tenant_id = $1`, [tenantId]);
      }
      await this.seedCatalog(tx, tenantId);
    });
  }

  private async seedPresets(tx: SqlClient): Promise<void> {
    for (const pr of SEED_PRESETS) {
      await tx.run(
        `INSERT INTO presets (id, name, description, badge, carrier_id, items_json)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [pr.id, pr.name, pr.description, pr.badge, pr.carrierId, JSON.stringify(pr.items)]
      );
    }
  }

  private async seedCatalog(tx: SqlClient, tenantId: string): Promise<void> {
    await this.writeProducts(tx, tenantId, SEED_PRODUCTS);
    for (const b of SEED_BOXES) await this.writeBox(tx, tenantId, b);
    for (const c of SEED_CARRIERS) await this.writeCarrier(tx, tenantId, c);
    await this.refreshSeedRequests(tx, tenantId);
  }

  /**
   * Keeps the demo procurement requests in step with the sample orders. Only pending seed rows are rebuilt;
   * dimensions that were already resolved, requested by a worker, or added to the catalog are left alone.
   */
  private async refreshSeedRequests(db: SqlClient, tenantId: string): Promise<void> {
    await db.run(
      `DELETE FROM procurement_logs WHERE tenant_id = $1 AND id LIKE $2 AND status = 'pending_procurement'`,
      [tenantId, `${SEED_REQUEST_PREFIX}%`]
    );
    for (const log of buildSeedProcurementLogs()) {
      const taken = await db.query(
        `SELECT 1 AS found FROM procurement_logs
           WHERE tenant_id = $1 AND ideal_length_cm = $2 AND ideal_width_cm = $3 AND ideal_height_cm = $4
         UNION ALL
         SELECT 1 FROM boxes
           WHERE tenant_id = $1 AND length_cm = $2 AND width_cm = $3 AND height_cm = $4
         LIMIT 1`,
        [tenantId, log.idealLengthCm, log.idealWidthCm, log.idealHeightCm]
      );
      if (taken.length > 0) continue;
      await db.run(
        `INSERT INTO procurement_logs (tenant_id, id, order_id, timestamp, used_box_code, void_space_pct,
           ideal_length_cm, ideal_width_cm, ideal_height_cm, potential_savings_eur, status, request_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          tenantId, log.id, log.orderId, log.timestamp, log.usedBoxCode, log.voidSpacePct, log.idealLengthCm,
          log.idealWidthCm, log.idealHeightCm, log.potentialSavingsEur, log.status, log.requestCount
        ]
      );
    }
  }

  // ---------------- PRODUCTS ----------------

  async getAllProducts(tenantId: string): Promise<Product[]> {
    return (await this.sql.query('SELECT * FROM products WHERE tenant_id = $1 ORDER BY name ASC', [tenantId])).map(mapProduct);
  }

  async getProductById(tenantId: string, id: string): Promise<Product | null> {
    const rows = await this.sql.query('SELECT * FROM products WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
    return rows[0] ? mapProduct(rows[0]) : null;
  }

  private writeProduct(db: SqlClient, tenantId: string, p: Product): Promise<number> {
    return db.run(
      `INSERT INTO products (tenant_id, id, sku, name, category, length_cm, width_cm, height_cm, weight_kg,
                             fragile, upright_only, color, compressible, max_load_above_kg, compatibility_group)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       ON CONFLICT (tenant_id, id) DO UPDATE SET
         sku = EXCLUDED.sku, name = EXCLUDED.name, category = EXCLUDED.category,
         length_cm = EXCLUDED.length_cm, width_cm = EXCLUDED.width_cm, height_cm = EXCLUDED.height_cm,
         weight_kg = EXCLUDED.weight_kg, fragile = EXCLUDED.fragile, upright_only = EXCLUDED.upright_only,
         color = EXCLUDED.color, compressible = EXCLUDED.compressible,
         max_load_above_kg = EXCLUDED.max_load_above_kg, compatibility_group = EXCLUDED.compatibility_group`,
      [
        tenantId, p.id, p.sku, p.name, p.category, p.lengthCm, p.widthCm, p.heightCm, p.weightKg,
        p.fragile, p.uprightOnly, p.color, Boolean(p.compressible), p.maxLoadAboveKg ?? null,
        p.compatibilityGroup ?? 'standard'
      ]
    );
  }

  /** Inserts many products with multi-row statements; seeding hundreds of rows one by one is the slowest part of a reset. */
  private async writeProducts(db: SqlClient, tenantId: string, products: Product[]): Promise<void> {
    const COLUMNS = 15;
    const CHUNK = 100;
    for (let start = 0; start < products.length; start += CHUNK) {
      const chunk = products.slice(start, start + CHUNK);
      const params: unknown[] = [];
      const rows = chunk.map((p, row) => {
        params.push(
          tenantId, p.id, p.sku, p.name, p.category, p.lengthCm, p.widthCm, p.heightCm, p.weightKg,
          p.fragile, p.uprightOnly, p.color, Boolean(p.compressible), p.maxLoadAboveKg ?? null, p.compatibilityGroup ?? 'standard'
        );
        const placeholders = Array.from({ length: COLUMNS }, (_, col) => `$${row * COLUMNS + col + 1}`);
        return `(${placeholders.join(', ')})`;
      });
      await db.run(
        `INSERT INTO products (tenant_id, id, sku, name, category, length_cm, width_cm, height_cm, weight_kg,
                               fragile, upright_only, color, compressible, max_load_above_kg, compatibility_group)
         VALUES ${rows.join(', ')}
         ON CONFLICT (tenant_id, id) DO UPDATE SET
           sku = EXCLUDED.sku, name = EXCLUDED.name, category = EXCLUDED.category,
           length_cm = EXCLUDED.length_cm, width_cm = EXCLUDED.width_cm, height_cm = EXCLUDED.height_cm,
           weight_kg = EXCLUDED.weight_kg, fragile = EXCLUDED.fragile, upright_only = EXCLUDED.upright_only,
           color = EXCLUDED.color, compressible = EXCLUDED.compressible,
           max_load_above_kg = EXCLUDED.max_load_above_kg, compatibility_group = EXCLUDED.compatibility_group`,
        params
      );
    }
  }

  async upsertProduct(tenantId: string, product: Product): Promise<void> {
    await withUniqueConflict(this.writeProduct(this.sql, tenantId, product), `SKU "${product.sku}" already exists`);
  }

  async deleteProduct(tenantId: string, id: string): Promise<boolean> {
    return (await this.sql.run('DELETE FROM products WHERE tenant_id = $1 AND id = $2', [tenantId, id])) > 0;
  }

  // ---------------- BOXES ----------------

  async getAllBoxes(tenantId: string): Promise<BoxType[]> {
    return (
      await this.sql.query(
        'SELECT * FROM boxes WHERE tenant_id = $1 ORDER BY (length_cm * width_cm * height_cm) ASC',
        [tenantId]
      )
    ).map(mapBox);
  }

  async getBoxById(tenantId: string, id: string): Promise<BoxType | null> {
    const rows = await this.sql.query('SELECT * FROM boxes WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
    return rows[0] ? mapBox(rows[0]) : null;
  }

  private writeBox(db: SqlClient, tenantId: string, b: BoxType): Promise<number> {
    return db.run(
      `INSERT INTO boxes (tenant_id, id, code, name, length_cm, width_cm, height_cm, max_weight_kg, box_cost_eur,
                          cardboard_weight_kg, active, container_type, max_thickness_cm)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)
       ON CONFLICT (tenant_id, id) DO UPDATE SET
         code = EXCLUDED.code, name = EXCLUDED.name, length_cm = EXCLUDED.length_cm,
         width_cm = EXCLUDED.width_cm, height_cm = EXCLUDED.height_cm, max_weight_kg = EXCLUDED.max_weight_kg,
         box_cost_eur = EXCLUDED.box_cost_eur, cardboard_weight_kg = EXCLUDED.cardboard_weight_kg,
         active = EXCLUDED.active, container_type = EXCLUDED.container_type,
         max_thickness_cm = EXCLUDED.max_thickness_cm`,
      [
        tenantId, b.id, b.code, b.name, b.lengthCm, b.widthCm, b.heightCm, b.maxWeightKg, b.boxCostEur,
        b.cardboardWeightKg, b.active, b.containerType ?? 'box', b.maxThicknessCm ?? null
      ]
    );
  }

  async upsertBox(tenantId: string, box: BoxType): Promise<void> {
    await withUniqueConflict(this.writeBox(this.sql, tenantId, box), `Box code "${box.code}" already exists`);
  }

  async deleteBox(tenantId: string, id: string): Promise<boolean> {
    return (await this.sql.run('DELETE FROM boxes WHERE tenant_id = $1 AND id = $2', [tenantId, id])) > 0;
  }

  // ---------------- CARRIERS ----------------

  async getAllCarriers(tenantId: string): Promise<CarrierTariff[]> {
    return (await this.sql.query('SELECT * FROM carriers WHERE tenant_id = $1 ORDER BY name ASC', [tenantId])).map(mapCarrier);
  }

  async getCarrierById(tenantId: string, id: string): Promise<CarrierTariff | null> {
    const rows = await this.sql.query('SELECT * FROM carriers WHERE tenant_id = $1 AND id = $2', [tenantId, id]);
    return rows[0] ? mapCarrier(rows[0]) : null;
  }

  private writeCarrier(db: SqlClient, tenantId: string, c: CarrierTariff): Promise<number> {
    const meta = {
      ...(c.fuelSurchargePct !== undefined ? { fuelSurchargePct: c.fuelSurchargePct } : {}),
      ...(c.oversizeLengthCm !== undefined ? { oversizeLengthCm: c.oversizeLengthCm } : {}),
      ...(c.oversizeFeeEur !== undefined ? { oversizeFeeEur: c.oversizeFeeEur } : {}),
      ...(c.maxLengthPlusGirthCm !== undefined ? { maxLengthPlusGirthCm: c.maxLengthPlusGirthCm } : {}),
      ...(c.girthFeeEur !== undefined ? { girthFeeEur: c.girthFeeEur } : {})
    };
    return db.run(
      `INSERT INTO carriers (tenant_id, id, name, dim_divisor, tiers_json, overweight_per_kg_eur, meta_json)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7::jsonb)
       ON CONFLICT (tenant_id, id) DO UPDATE SET
         name = EXCLUDED.name, dim_divisor = EXCLUDED.dim_divisor, tiers_json = EXCLUDED.tiers_json,
         overweight_per_kg_eur = EXCLUDED.overweight_per_kg_eur, meta_json = EXCLUDED.meta_json`,
      [tenantId, c.id, c.name, c.dimDivisor, JSON.stringify(c.tiers), c.overweightPerKgEur, JSON.stringify(meta)]
    );
  }

  async upsertCarrier(tenantId: string, carrier: CarrierTariff): Promise<void> {
    await this.writeCarrier(this.sql, tenantId, carrier);
  }

  // ---------------- PRESETS ----------------

  async getAllPresets(): Promise<DemoPreset[]> {
    return (await this.sql.query('SELECT * FROM presets ORDER BY id')).map(r => ({
      id: String(r.id),
      name: String(r.name),
      description: String(r.description),
      badge: String(r.badge),
      carrierId: String(r.carrier_id),
      items: asJson(r.items_json)
    }));
  }

  // ---------------- PROCUREMENT LOGS ----------------

  async insertProcurementLog(tenantId: string, log: ProcurementLog): Promise<ProcurementLog> {
    return this.sql.transaction(async tx => {
      const existing = await tx.query(
        `SELECT id, request_count FROM procurement_logs
         WHERE tenant_id = $1 AND status = 'pending_procurement'
           AND ideal_length_cm = $2 AND ideal_width_cm = $3 AND ideal_height_cm = $4
         LIMIT 1 FOR UPDATE`,
        [tenantId, log.idealLengthCm, log.idealWidthCm, log.idealHeightCm]
      );
      if (existing[0]) {
        const id = String(existing[0].id);
        const requestCount = (num(existing[0].request_count) || 1) + 1;
        await tx.run(
          `UPDATE procurement_logs
           SET order_id = $1, timestamp = $2, used_box_code = $3, void_space_pct = $4,
               potential_savings_eur = $5, request_count = $6
           WHERE tenant_id = $7 AND id = $8`,
          [log.orderId, log.timestamp, log.usedBoxCode, log.voidSpacePct, log.potentialSavingsEur, requestCount, tenantId, id]
        );
        return { ...log, id, requestCount };
      }
      const requestCount = log.requestCount || 1;
      await tx.run(
        `INSERT INTO procurement_logs (tenant_id, id, order_id, timestamp, used_box_code, void_space_pct,
           ideal_length_cm, ideal_width_cm, ideal_height_cm, potential_savings_eur, status, request_count)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
         ON CONFLICT (tenant_id, id) DO UPDATE SET request_count = procurement_logs.request_count + 1`,
        [
          tenantId, log.id, log.orderId, log.timestamp, log.usedBoxCode, log.voidSpacePct, log.idealLengthCm,
          log.idealWidthCm, log.idealHeightCm, log.potentialSavingsEur, log.status, requestCount
        ]
      );
      return { ...log, requestCount };
    });
  }

  async resolveProcurementLogsByDimensions(tenantId: string, l: number, w: number, h: number): Promise<void> {
    await this.sql.run(
      `UPDATE procurement_logs SET status = 'added_to_fleet'
       WHERE tenant_id = $1 AND status = 'pending_procurement'
         AND ideal_length_cm = $2 AND ideal_width_cm = $3 AND ideal_height_cm = $4`,
      [tenantId, l, w, h]
    );
  }

  async getAllProcurementLogs(tenantId: string): Promise<ProcurementLog[]> {
    const rows = await this.sql.query(
      `SELECT MAX(id) AS id, MAX(order_id) AS order_id, MAX(timestamp) AS timestamp,
              MAX(used_box_code) AS used_box_code, ROUND(AVG(void_space_pct)::numeric, 1)::float8 AS void_space_pct,
              ideal_length_cm, ideal_width_cm, ideal_height_cm,
              ROUND(AVG(potential_savings_eur)::numeric, 2)::float8 AS potential_savings_eur,
              status, SUM(COALESCE(request_count, 1))::int AS request_count
       FROM procurement_logs
       WHERE tenant_id = $1 AND status = 'pending_procurement'
       GROUP BY ideal_length_cm, ideal_width_cm, ideal_height_cm, status
       ORDER BY request_count DESC, timestamp DESC`,
      [tenantId]
    );
    return rows.map(mapProcurement);
  }

  // ---------------- ARTICLE 24 EXCEPTIONS ----------------

  async insertPpwrException(tenantId: string, e: PpwrExceptionRow): Promise<PpwrExceptionRow> {
    await this.sql.run(
      `INSERT INTO ppwr_exceptions (tenant_id, id, order_id, timestamp, box_code, void_space_pct, reason, carrier_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
       ON CONFLICT (tenant_id, id) DO UPDATE SET
         order_id = EXCLUDED.order_id, timestamp = EXCLUDED.timestamp, box_code = EXCLUDED.box_code,
         void_space_pct = EXCLUDED.void_space_pct, reason = EXCLUDED.reason, carrier_id = EXCLUDED.carrier_id`,
      [tenantId, e.id, e.orderId, e.timestamp, e.boxCode, e.voidSpacePct, e.reason, e.carrierId]
    );
    return e;
  }

  async getAllPpwrExceptions(tenantId: string): Promise<PpwrExceptionRow[]> {
    return (
      await this.sql.query('SELECT * FROM ppwr_exceptions WHERE tenant_id = $1 ORDER BY timestamp DESC', [tenantId])
    ).map(r => ({
      id: String(r.id),
      orderId: String(r.order_id),
      timestamp: iso(r.timestamp),
      boxCode: String(r.box_code),
      voidSpacePct: num(r.void_space_pct),
      reason: String(r.reason),
      carrierId: String(r.carrier_id)
    }));
  }

  // ---------------- PACKED SHIPMENTS ----------------

  async insertShipment(tenantId: string, s: PackedShipmentRecord): Promise<PackedShipmentRecord> {
    await this.sql.run(
      `INSERT INTO packed_shipments (tenant_id, id, order_id, timestamp, box_codes_json, box_count, total_cost_eur,
         void_space_pct, ppwr_status, exception_id, reason, carrier_id, source, operator_id, cardboard_saved_kg)
       VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
       ON CONFLICT (tenant_id, id) DO NOTHING`,
      [
        tenantId, s.id, s.orderId, s.timestamp, JSON.stringify(s.boxCodes), s.boxCount, s.totalCostEur,
        s.voidSpacePct, s.ppwrStatus, s.exceptionId ?? null, s.reason ?? null, s.carrierId, s.source,
        s.operatorId ?? null, s.cardboardSavedKg ?? 0
      ]
    );
    return s;
  }

  async listShipments(tenantId: string, filter: ShipmentFilter = {}): Promise<PackedShipmentRecord[]> {
    const where = ['tenant_id = $1'];
    const params: unknown[] = [tenantId];
    if (filter.from) {
      params.push(filter.from);
      where.push(`timestamp >= $${params.length}`);
    }
    if (filter.to) {
      params.push(filter.to);
      where.push(`timestamp <= $${params.length}`);
    }
    if (filter.status) {
      params.push(filter.status);
      where.push(`ppwr_status = $${params.length}`);
    }
    params.push(filter.limit ?? 5000);
    const rows = await this.sql.query(
      `SELECT * FROM packed_shipments WHERE ${where.join(' AND ')} ORDER BY timestamp DESC LIMIT $${params.length}`,
      params
    );
    return rows.map(mapShipment);
  }

  // ---------------- USERS & API KEYS ----------------

  async createUser(user: Omit<UserRecord, 'createdAt'>): Promise<UserRecord> {
    await withUniqueConflict(
      this.sql.run(
        'INSERT INTO users (id, tenant_id, email, password_hash, role) VALUES ($1, $2, $3, $4, $5)',
        [user.id, user.tenantId, user.email.toLowerCase(), user.passwordHash, user.role]
      ),
      `User "${user.email}" already exists`
    );
    return (await this.findUserById(user.id))!;
  }

  async findUserByEmail(email: string): Promise<UserRecord | null> {
    const rows = await this.sql.query('SELECT * FROM users WHERE email = $1', [email.toLowerCase()]);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async findUserById(id: string): Promise<UserRecord | null> {
    const rows = await this.sql.query('SELECT * FROM users WHERE id = $1', [id]);
    return rows[0] ? mapUser(rows[0]) : null;
  }

  async listUsers(tenantId: string): Promise<UserRecord[]> {
    return (await this.sql.query('SELECT * FROM users WHERE tenant_id = $1 ORDER BY email', [tenantId])).map(mapUser);
  }

  async deleteUser(tenantId: string, id: string): Promise<boolean> {
    return (await this.sql.run('DELETE FROM users WHERE tenant_id = $1 AND id = $2', [tenantId, id])) > 0;
  }

  async createApiKey(key: Omit<ApiKeyRecord, 'createdAt'>): Promise<ApiKeyRecord> {
    await this.sql.run(
      'INSERT INTO api_keys (id, tenant_id, name, role, key_hash) VALUES ($1, $2, $3, $4, $5)',
      [key.id, key.tenantId, key.name, key.role, key.keyHash]
    );
    return { ...key, createdAt: new Date().toISOString() };
  }

  async findApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null> {
    const rows = await this.sql.query('SELECT * FROM api_keys WHERE key_hash = $1', [keyHash]);
    const r = rows[0];
    return r
      ? {
          id: String(r.id),
          tenantId: String(r.tenant_id),
          name: String(r.name),
          role: String(r.role) as ApiKeyRecord['role'],
          keyHash: String(r.key_hash),
          createdAt: iso(r.created_at)
        }
      : null;
  }

  async listApiKeys(tenantId: string): Promise<Omit<ApiKeyRecord, 'keyHash'>[]> {
    return (await this.sql.query('SELECT * FROM api_keys WHERE tenant_id = $1 ORDER BY created_at', [tenantId])).map(r => ({
      id: String(r.id),
      tenantId: String(r.tenant_id),
      name: String(r.name),
      role: String(r.role) as ApiKeyRecord['role'],
      createdAt: iso(r.created_at)
    }));
  }
}
