import fs from 'fs';
import { fileURLToPath } from 'url';
import { Worker } from 'worker_threads';
import { runBatchFleetAudit } from '@boxfit/engine';
import type { BatchAuditResponse, BatchOrderInput, BoxType, CarrierTariff, Product } from '@boxfit/shared';
import { HttpError } from '../errors.js';

export interface AuditJob {
  orders: BatchOrderInput[];
  products: Product[];
  boxes: BoxType[];
  carrier: CarrierTariff;
  options: { monthlyVolumeTarget: number };
}

const WORKER_TIMEOUT_MS = Number(process.env.BOXFIT_AUDIT_TIMEOUT_MS ?? 30_000);
// Below this size the thread start-up costs more than the computation itself.
const INLINE_ORDER_THRESHOLD = 25;

function resolveWorkerFile(): URL | null {
  for (const name of ['auditWorker.js', 'auditWorker.ts']) {
    const url = new URL(`./${name}`, import.meta.url);
    if (fs.existsSync(fileURLToPath(url))) return url;
  }
  return null;
}

const runInline = (job: AuditJob): BatchAuditResponse =>
  runBatchFleetAudit(job.orders, job.products, job.boxes, job.carrier, job.options);

/** Runs a batch audit off the event loop; falls back to inline execution if the worker cannot start. */
export function runAudit(job: AuditJob): Promise<BatchAuditResponse> {
  const file = resolveWorkerFile();
  if (job.orders.length <= INLINE_ORDER_THRESHOLD || !file || process.env.BOXFIT_AUDIT_INLINE === '1') {
    return Promise.resolve(runInline(job));
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const worker = new Worker(file, { workerData: job });
    const finish = (action: () => void): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      void worker.terminate();
      action();
    };
    const timer = setTimeout(
      () => finish(() => reject(new HttpError(504, 'The audit took too long and was cancelled'))),
      WORKER_TIMEOUT_MS
    );

    worker.once('message', (result: BatchAuditResponse) => finish(() => resolve(result)));
    // A worker that fails to boot (e.g. no TypeScript loader in a test runner) degrades to inline execution.
    worker.once('error', () => finish(() => resolve(runInline(job))));
    worker.once('exit', code => {
      if (code !== 0) finish(() => resolve(runInline(job)));
    });
  });
}
