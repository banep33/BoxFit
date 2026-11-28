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

export async function fetchCatalog(): Promise<CatalogResponse> {
  const res = await fetch(`${API_BASE}/catalog`);
  if (!res.ok) throw new Error('Failed to load catalog');
  return res.json();
}

export async function createProduct(product: Omit<Product, 'id'>): Promise<Product> {
  const res = await fetch(`${API_BASE}/products`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(product)
  });
  if (!res.ok) throw new Error('Failed to create product');
  return res.json();
}

export async function updateProduct(id: string, product: Partial<Product>): Promise<Product> {
  const res = await fetch(`${API_BASE}/products/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(product)
  });
  if (!res.ok) throw new Error('Failed to update product');
  return res.json();
}

export async function deleteProduct(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/products/${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error('Failed to delete product');
}

export async function createBox(box: Omit<BoxType, 'id'>): Promise<BoxType> {
  const res = await fetch(`${API_BASE}/boxes`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(box)
  });
  if (!res.ok) throw new Error('Failed to create box');
  return res.json();
}

export async function updateBox(id: string, box: Partial<BoxType>): Promise<BoxType> {
  const res = await fetch(`${API_BASE}/boxes/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(box)
  });
  if (!res.ok) throw new Error('Failed to update box');
  return res.json();
}

export async function deleteBox(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/boxes/${id}`, {
    method: 'DELETE'
  });
  if (!res.ok) throw new Error('Failed to delete box');
}

export async function updateCarrier(id: string, carrier: Partial<CarrierTariff>): Promise<CarrierTariff> {
  const res = await fetch(`${API_BASE}/carriers/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(carrier)
  });
  if (!res.ok) throw new Error('Failed to update carrier');
  return res.json();
}

export async function packOrderApi(request: PackRequest): Promise<PackResponse> {
  const res = await fetch(`${API_BASE}/pack`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request)
  });
  if (!res.ok) throw new Error('Failed to pack order');
  return res.json();
}

export async function fetchPresets(): Promise<DemoPreset[]> {
  const res = await fetch(`${API_BASE}/demo/presets`);
  if (!res.ok) throw new Error('Failed to fetch demo presets');
  return res.json();
}

export async function resetDemoData(): Promise<void> {
  const res = await fetch(`${API_BASE}/demo/reset`, { method: 'POST' });
  if (!res.ok) throw new Error('Failed to reset demo data');
}

export async function runBatchAudit(carrierId: string, csvFile?: File): Promise<BatchAuditResponse> {
  if (csvFile) {
    const formData = new FormData();
    formData.append('csvFile', csvFile);
    formData.append('carrierId', carrierId);
    const res = await fetch(`${API_BASE}/audit/batch`, {
      method: 'POST',
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to process CSV file');
    }
    return res.json();
  } else {
    const res = await fetch(`${API_BASE}/audit/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ carrierId, useDemoDataset: true })
    });
    if (!res.ok) throw new Error('Failed to run batch audit');
    return res.json();
  }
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

export async function logIdealBox(payload: {
  orderId: string;
  usedBoxCode: string;
  voidSpacePct: number;
  idealLengthCm: number;
  idealWidthCm: number;
  idealHeightCm: number;
  potentialSavingsEur: number;
}): Promise<{ success: boolean; log: ProcurementLogItem }> {
  const res = await fetch(`${API_BASE}/audit/log-ideal-box`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Failed to log ideal box request');
  return res.json();
}

export async function fetchProcurementLogs(): Promise<ProcurementLogItem[]> {
  const res = await fetch(`${API_BASE}/audit/procurement-logs`);
  if (!res.ok) return [];
  return res.json();
}

export async function resolveProcurementLogs(
  idealLengthCm: number,
  idealWidthCm: number,
  idealHeightCm: number
): Promise<void> {
  await fetch(`${API_BASE}/audit/procurement-logs/resolve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idealLengthCm, idealWidthCm, idealHeightCm })
  });
}
