import fs from 'fs';
import os from 'os';
import path from 'path';

process.env.BOXFIT_DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'boxfit-test-'));
