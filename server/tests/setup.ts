import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.BOXFIT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'boxfit-test-'));
process.env.BOXFIT_API_KEY = 'test-key';
process.env.BOXFIT_RATE_LIMIT_DISABLED = '1';
