import { OrderItemInput } from '@boxfit/shared';

const STORAGE_KEY = 'boxfit.ppwrExceptions.v1';

type ExceptionLog = Record<string, string>;

function readLog(): ExceptionLog {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ExceptionLog) : {};
  } catch {
    return {};
  }
}

/** Identifies an order by its content, so a logged exception survives reloads and re-packing. */
export function orderSignature(items: OrderItemInput[], carrierId: string): string {
  const lines = [...items]
    .sort((a, b) => a.productId.localeCompare(b.productId))
    .map(line => `${line.productId}x${line.quantity}`);
  return `${carrierId}|${lines.join(',')}`;
}

export function findLoggedException(signature: string): string | null {
  return readLog()[signature] ?? null;
}

export function logException(signature: string): string {
  const id = `PPWR-EXC-${new Date().getFullYear()}-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readLog(), [signature]: id }));
  } catch {
    // Storage can be unavailable (private mode); the exception then lives for this session only.
  }
  return id;
}
