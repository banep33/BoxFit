import {
  BatchAuditResponse,
  BoxType,
  CarrierTariff,
  CatalogResponse,
  DemoPreset,
  PackRequest,
  PackResponse,
  Product
} from '@boxfit/shared';

const API_BASE = '/api';
const CATALOG_BASE = `${API_BASE}/catalog`;

// Shared secret for internal deployments (see server/src/security.ts). It ships inside the
// bundle, so it only deters casual misuse and is not a substitute for per-user authentication.
const API_KEY: string | undefined = import.meta.env.VITE_API_KEY;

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

async function request<T>(path: string, fallbackError: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, signal, idempotent = false } = options;
  const headers: Record<string, string> = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (API_KEY && method !== 'GET') headers['X-API-Key'] = API_KEY;
  if (idempotent) headers['Idempotency-Key'] = crypto.randomUUID();

  const res = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal
  });
  if (!res.ok) throw new Error(await errorMessage(res, fallbackError));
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
  if (!res.ok) throw new Error(await errorMessage(res, 'Failed to process CSV file'));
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
