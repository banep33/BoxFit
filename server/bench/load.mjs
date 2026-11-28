// Run after `npm run build`: node server/bench/load.mjs
// Starts the built server on an isolated port and database, then measures latency under concurrency.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = process.env.LOAD_PORT ?? '3201';
const BASE = `http://127.0.0.1:${PORT}`;
const here = path.dirname(fileURLToPath(import.meta.url));
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'boxfit-load-'));

const server = spawn(process.execPath, [path.resolve(here, '../dist/index.js')], {
  env: { ...process.env, PORT, BOXFIT_DATA_DIR: dataDir, BOXFIT_RATE_LIMIT_DISABLED: '1' },
  stdio: 'ignore'
});

async function waitUp() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${BASE}/api/health`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise(r => setTimeout(r, 250));
  }
  throw new Error('server did not start');
}

function pct(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

async function run(name, concurrency, perWorker, makeRequest) {
  const times = [];
  let errors = 0;
  const started = performance.now();
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      for (let i = 0; i < perWorker; i++) {
        const t = performance.now();
        try {
          const res = await makeRequest();
          await res.arrayBuffer();
          if (!res.ok) errors++;
        } catch {
          errors++;
        }
        times.push(performance.now() - t);
      }
    })
  );
  const wall = (performance.now() - started) / 1000;
  times.sort((a, b) => a - b);
  return {
    scenario: name,
    users: concurrency,
    requests: times.length,
    errors,
    rps: (times.length / wall).toFixed(1),
    p50: pct(times, 50).toFixed(0),
    p95: pct(times, 95).toFixed(0),
    p99: pct(times, 99).toFixed(0)
  };
}

try {
  await waitUp();
  const catalog = await (await fetch(`${BASE}/api/catalog`)).json();
  const items = catalog.products.slice(0, 4).map(p => ({ productId: p.id, quantity: 1 }));
  const carrierId = catalog.carriers[0].id;

  const getCatalog = () => fetch(`${BASE}/api/catalog`);
  const pack = () =>
    fetch(`${BASE}/api/pack`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ items, carrierId })
    });
  const audit = () =>
    fetch(`${BASE}/api/audit/batch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ carrierId })
    });
  let n = 0;
  const createProduct = () =>
    fetch(`${BASE}/api/catalog/products`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sku: `LOAD-${Date.now()}-${n++}`,
        name: 'Load product',
        lengthCm: 5,
        widthCm: 5,
        heightCm: 5,
        weightKg: 0.5
      })
    });

  const results = [];
  for (const users of [10, 25, 50]) {
    results.push(await run('GET /api/catalog', users, 20, getCatalog));
    results.push(await run('POST /api/pack', users, 20, pack));
    results.push(await run('POST /api/audit/batch (demo 120 orders)', users, 2, audit));
  }
  results.push(await run('POST /api/products (writes whole DB file)', 10, 10, createProduct));

  // Event loop stall caused by synchronous audit work: probe health latency while audits run.
  const healthTimes = [];
  let auditing = true;
  const auditLoop = (async () => {
    for (let i = 0; i < 5; i++) await (await audit()).arrayBuffer();
    auditing = false;
  })();
  while (auditing) {
    const t = performance.now();
    await fetch(`${BASE}/api/health`).then(r => r.arrayBuffer());
    healthTimes.push(performance.now() - t);
    await new Promise(r => setTimeout(r, 5));
  }
  await auditLoop;
  healthTimes.sort((a, b) => a - b);

  console.table(results);
  console.log(
    `Health latency while 5 sequential audits run: p50=${pct(healthTimes, 50).toFixed(0)} ms, max=${healthTimes[healthTimes.length - 1].toFixed(0)} ms (${healthTimes.length} probes)`
  );
} finally {
  server.kill();
}
