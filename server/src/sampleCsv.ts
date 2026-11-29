import fs from 'fs';
import path from 'path';
import { generateSampleOrdersCsv } from './seedData.js';
import { dataDir } from './storage/sqlClient.js';

export function getSampleCsvFilePath(): string {
  const file = path.join(dataDir(), 'sampleOrders.csv');
  if (!fs.existsSync(file)) regenerateSampleCsv();
  return file;
}

export function regenerateSampleCsv(): void {
  fs.writeFileSync(path.join(dataDir(), 'sampleOrders.csv'), generateSampleOrdersCsv().csvContent, 'utf-8');
}
