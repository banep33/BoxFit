import {
  BatchAuditResponse,
  BoxType,
  CarrierTariff,
  CatalogResponse,
  DemoPreset,
  PackRequest,
  PackedShipmentRecord,
  PackResponse,
  Product,
  AuthUser
} from '@boxfit/shared';

const API_BASE = '/api';
const CATALOG_BASE = `${API_BASE}/catalog`;

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  signal?: AbortSignal;
  idempotent?: boolean;
}

async function errorMessage(res: Response, fallback: string): Promise<string> {
  const payload = await res.json().catch(() => null);
  return payload && typeof payload.error === 'string' ? payload.error : fallback;
}

export const UNAUTHORIZED_EVENT = 'boxfit:unauthorized';

async function failure(res: Response, fallback: string): Promise<Error> {
  if (res.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
  return new Error(await errorMessage(res, fallback));
}

const STARTUP_RETRY_MS = 500;
const STARTUP_RETRY_LIMIT = 60;

/**
 * `npm run dev` starts the page and the API together, and the first start also builds the database, so the page can ask
 * before the API listens. Reads are retried for up to about 30 s instead of showing an empty page that needs a manual reset.
 */
async function getWhenServerIsUp(send: () => Promise<Response>, signal?: AbortSignal): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await send();
      const proxyDown = res.status === 502 || res.status === 503 || res.status === 504 || (res.status === 500 && attempt < STARTUP_RETRY_LIMIT && (await res.clone().text()).trim() === '');
      if (!proxyDown || attempt >= STARTUP_RETRY_LIMIT) return res;
    } catch (err) {
      if (signal?.aborted || attempt >= STARTUP_RETRY_LIMIT) throw err;
    }
    await new Promise(resolve => setTimeout(resolve, STARTUP_RETRY_MS));
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
  }
}

let dataVersion = 0;
/** Counts successful writes that change data other pages show; pages kept alive in the background use it to know when to reload. */
export function getDataVersion(): number {
  return dataVersion;
}

async function request<T>(path: string, fallbackError: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, idempotent = false } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (idempotent) headers['Idempotency-Key'] = crypto.randomUUID();

  const send = () =>
    fetch(path, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal
    });
  const res = method === 'GET' ? await getWhenServerIsUp(send, signal) : await send();
  if (!res.ok) throw await failure(res, fallbackError);
  if (method !== 'GET' && !path.endsWith('/pack')) dataVersion++;
  return res.json() as Promise<T>;
}

export function fetchCatalog(signal?: AbortSignal): Promise<CatalogResponse> {
  return request(CATALOG_BASE, 'Failed to load catalog', { signal });
}

export function createProduct(product: Omit<Product, 'id'>): Promise<Product> {
  return request(`${CATALOG_BASE}/products`, 'Failed to create product', {
    method: 'POST',
    body: product,
    idempotent: true
  });
}

export function updateProduct(id: string, product: Partial<Product>): Promise<Product> {
  return request(`${CATALOG_BASE}/products/${encodeURIComponent(id)}`, 'Failed to update product', {
    method: 'PUT',
    body: product
  });
}

export async function deleteProduct(id: string): Promise<void> {
  await request(`${CATALOG_BASE}/products/${encodeURIComponent(id)}`, 'Failed to delete product', {
    method: 'DELETE'
  });
}

export function createBox(box: Omit<BoxType, 'id'>): Promise<BoxType> {
  return request(`${CATALOG_BASE}/boxes`, 'Failed to create box', {
    method: 'POST',
    body: box,
    idempotent: true
  });
}

export function updateBox(id: string, box: Partial<BoxType>): Promise<BoxType> {
  return request(`${CATALOG_BASE}/boxes/${encodeURIComponent(id)}`, 'Failed to update box', {
    method: 'PUT',
    body: box
  });
}

export async function deleteBox(id: string): Promise<void> {
  await request(`${CATALOG_BASE}/boxes/${encodeURIComponent(id)}`, 'Failed to delete box', {
    method: 'DELETE'
  });
}

export function updateCarrier(id: string, carrier: Partial<CarrierTariff>): Promise<CarrierTariff> {
  return request(`${CATALOG_BASE}/carriers/${encodeURIComponent(id)}`, 'Failed to update carrier', {
    method: 'PUT',
    body: carrier
  });
}

export function packOrderApi(request_: PackRequest, signal?: AbortSignal): Promise<PackResponse> {
  return request(`${API_BASE}/pack`, 'Failed to pack order', { method: 'POST', body: request_, signal });
}

export function fetchPresets(signal?: AbortSignal): Promise<DemoPreset[]> {
  return request(`${API_BASE}/demo/presets`, 'Failed to fetch demo presets', { signal });
}

export async function resetDemoData(): Promise<void> {
  await request(`${API_BASE}/demo/reset`, 'Failed to reset demo data', { method: 'POST' });
}

export async function runBatchAudit(
  carrierId: string,
  csvFile?: File,
  signal?: AbortSignal
): Promise<BatchAuditResponse> {
  if (!csvFile) {
    return request(`${API_BASE}/audit/batch`, 'Failed to run batch audit', {
      method: 'POST',
      body: { carrierId, useDemoDataset: true },
      signal
    });
  }

  const formData = new FormData();
  formData.append('csvFile', csvFile);
  formData.append('carrierId', carrierId);
  const res = await fetch(`${API_BASE}/audit/batch`, { method: 'POST', body: formData, signal });
  if (!res.ok) throw await failure(res, 'Failed to process CSV file');
  return res.json();
}

export interface ProcurementLogItem {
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

export function logIdealBox(payload: {
  orderId: string;
  usedBoxCode: string;
  voidSpacePct: number;
  idealLengthCm: number;
  idealWidthCm: number;
  idealHeightCm: number;
  potentialSavingsEur: number;
}): Promise<{ success: boolean; log: ProcurementLogItem }> {
  return request(`${API_BASE}/audit/log-ideal-box`, 'Failed to log ideal box request', {
    method: 'POST',
    body: payload
  });
}

export async function fetchProcurementLogs(): Promise<ProcurementLogItem[]> {
  try {
    return await request<ProcurementLogItem[]>(`${API_BASE}/audit/procurement-logs`, 'Failed to load procurement logs');
  } catch {
    return [];
  }
}

export async function resolveProcurementLogs(
  idealLengthCm: number,
  idealWidthCm: number,
  idealHeightCm: number
): Promise<void> {
  try {
    await request(`${API_BASE}/audit/procurement-logs/resolve`, 'Failed to resolve procurement logs', {
      method: 'POST',
      body: { idealLengthCm, idealWidthCm, idealHeightCm }
    });
  } catch (err) {
    console.warn('Procurement log resolve failed:', err);
  }
}

export async function logPpwrException(payload: {
  id?: string;
  orderId: string;
  boxCode: string;
  voidSpacePct: number;
  reason?: string;
  carrierId: string;
}): Promise<void> {
  await request(`${API_BASE}/audit/exceptions`, 'Failed to persist PPWR exception', {
    method: 'POST',
    body: payload
  });
}

export interface SessionInfo {
  user: AuthUser;
  anonymous: boolean;
}

export function fetchSession(): Promise<SessionInfo> {
  return request(`${API_BASE}/auth/me`, 'Not signed in');
}

export function login(email: string, password: string): Promise<{ user: AuthUser }> {
  return request(`${API_BASE}/auth/login`, 'Sign-in failed', { method: 'POST', body: { email, password } });
}

export async function logout(): Promise<void> {
  await request(`${API_BASE}/auth/logout`, 'Sign-out failed', { method: 'POST', body: {} });
}

export type NewShipment = Omit<PackedShipmentRecord, 'id' | 'timestamp' | 'boxCount'>;

/** Registers a packed shipment in the central PPWR register. Failures never block the packing flow. */
export async function logShipment(shipment: NewShipment): Promise<void> {
  try {
    await request(`${API_BASE}/audit/shipments`, 'Failed to register shipment', { method: 'POST', body: shipment });
  } catch (err) {
    console.warn('Shipment registration failed:', err);
  }
}

export const complianceCsvUrl = `${API_BASE}/audit/export-compliance-csv`;
export const complianceReportUrl = `${API_BASE}/audit/compliance-report`;
