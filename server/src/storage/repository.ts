import {
  AuthUser,
  BoxType,
  CarrierTariff,
  DemoPreset,
  PackedShipmentRecord,
  PpwrShipmentStatus,
  Product,
  UserRole
} from '@boxfit/shared';

export const DEFAULT_TENANT_ID = 'default-warehouse';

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

export interface PpwrExceptionRow {
  id: string;
  orderId: string;
  timestamp: string;
  boxCode: string;
  voidSpacePct: number;
  reason: string;
  carrierId: string;
}

export interface UserRecord extends AuthUser {
  passwordHash: string;
  createdAt: string;
}

export interface ApiKeyRecord {
  id: string;
  tenantId: string;
  name: string;
  role: UserRole;
  keyHash: string;
  createdAt: string;
}

export interface ShipmentFilter {
  from?: string;
  to?: string;
  status?: PpwrShipmentStatus;
  limit?: number;
}

/** Storage contract. Every catalog and compliance method is scoped by tenant. */
export interface Repository {
  init(): Promise<void>;
  close(): Promise<void>;

  ensureTenant(tenantId: string, name: string): Promise<void>;
  resetTenant(tenantId: string): Promise<void>;

  getAllProducts(tenantId: string): Promise<Product[]>;
  getProductById(tenantId: string, id: string): Promise<Product | null>;
  upsertProduct(tenantId: string, product: Product): Promise<void>;
  deleteProduct(tenantId: string, id: string): Promise<boolean>;

  getAllBoxes(tenantId: string): Promise<BoxType[]>;
  getBoxById(tenantId: string, id: string): Promise<BoxType | null>;
  upsertBox(tenantId: string, box: BoxType): Promise<void>;
  deleteBox(tenantId: string, id: string): Promise<boolean>;

  getAllCarriers(tenantId: string): Promise<CarrierTariff[]>;
  getCarrierById(tenantId: string, id: string): Promise<CarrierTariff | null>;
  upsertCarrier(tenantId: string, carrier: CarrierTariff): Promise<void>;

  getAllPresets(): Promise<DemoPreset[]>;

  insertProcurementLog(tenantId: string, log: ProcurementLog): Promise<ProcurementLog>;
  resolveProcurementLogsByDimensions(tenantId: string, l: number, w: number, h: number): Promise<void>;
  getAllProcurementLogs(tenantId: string): Promise<ProcurementLog[]>;

  insertPpwrException(tenantId: string, exception: PpwrExceptionRow): Promise<PpwrExceptionRow>;
  getAllPpwrExceptions(tenantId: string): Promise<PpwrExceptionRow[]>;

  insertShipment(tenantId: string, shipment: PackedShipmentRecord): Promise<PackedShipmentRecord>;
  listShipments(tenantId: string, filter?: ShipmentFilter): Promise<PackedShipmentRecord[]>;

  createUser(user: Omit<UserRecord, 'createdAt'>): Promise<UserRecord>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  listUsers(tenantId: string): Promise<UserRecord[]>;
  deleteUser(tenantId: string, id: string): Promise<boolean>;

  createApiKey(key: Omit<ApiKeyRecord, 'createdAt'>): Promise<ApiKeyRecord>;
  findApiKeyByHash(keyHash: string): Promise<ApiKeyRecord | null>;
  listApiKeys(tenantId: string): Promise<Omit<ApiKeyRecord, 'keyHash'>[]>;
}

let instance: Promise<Repository> | null = null;

/** Lazily creates and initialises the single process-wide repository. */
export function getRepository(): Promise<Repository> {
  if (!instance) {
    instance = (async () => {
      const { PostgresRepository } = await import('./postgresRepository.js');
      const repo = new PostgresRepository();
      await repo.init();
      return repo;
    })();
    instance.catch(() => {
      instance = null;
    });
  }
  return instance;
}
