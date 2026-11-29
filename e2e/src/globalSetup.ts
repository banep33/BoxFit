import { ChildProcess, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';
import { API_PORT, BASE_URL, WEB_PORT } from './config.js';

let devServer: ChildProcess | null = null;

function isUp(): Promise<boolean> {
  return new Promise(resolve => {
    const req = https.get(BASE_URL, { rejectUnauthorized: false, timeout: 2000 }, res => {
      res.resume();
      resolve((res.statusCode ?? 500) < 500);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

// The embedded PostgreSQL needs a few seconds to open its data directory, so the API is waited for separately.
function isApiUp(): Promise<boolean> {
  return new Promise(resolve => {
    const req = http.get(`http://127.0.0.1:${API_PORT}/api/health`, { timeout: 2000 }, res => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
  });
}

export async function setup(): Promise<void> {
  if (await isUp()) return;

  const root = path.resolve(__dirname, '../..');
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boxfit-e2e-'));
  devServer = spawn('npm', ['run', 'dev'], {
    cwd: root,
    shell: true,
    stdio: 'ignore',
    env: {
      ...process.env,
      PORT: API_PORT,
      API_PORT,
      VITE_PORT: WEB_PORT,
      BOXFIT_DATA_DIR: dataDir,
      // Tests reset and re-audit constantly; the production rate limits would turn that into 429 errors.
      BOXFIT_RATE_LIMIT_DISABLED: '1'
    }
  });

  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if ((await isUp()) && (await isApiUp())) return;
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`App did not become reachable at ${BASE_URL} within 120s`);
}

export async function teardown(): Promise<void> {
  if (devServer?.pid) {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/pid', String(devServer.pid), '/T', '/F']);
    } else {
      devServer.kill('SIGTERM');
    }
  }
}
