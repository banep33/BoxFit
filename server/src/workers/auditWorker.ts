import { parentPort, workerData } from 'worker_threads';
import { runBatchFleetAudit } from '@boxfit/engine';
import type { AuditJob } from './auditRunner.js';

const job = workerData as AuditJob;
const result = runBatchFleetAudit(job.orders, job.products, job.boxes, job.carrier, job.options);
parentPort?.postMessage(result);
