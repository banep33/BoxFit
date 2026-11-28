// Run after `npm run build`: node engine/bench/bench.mjs
import { packOrder, packSingleBox, expandOrderItems, runBatchFleetAudit } from '../dist/index.js';
import { SEED_PRODUCTS, SEED_BOXES, SEED_CARRIERS } from '../../server/dist/seedData.js';

function mulberry32(seed) {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const carrier = SEED_CARRIERS[0];
const rand = mulberry32(42);

function makeOrders(n) {
  return Array.from({ length: n }, (_, i) => {
    const lines = 2 + Math.floor(rand() * 4);
    const used = new Set();
    const items = [];
    while (items.length < lines) {
      const p = SEED_PRODUCTS[Math.floor(rand() * SEED_PRODUCTS.length)];
      if (used.has(p.id)) continue;
      used.add(p.id);
      items.push({ productId: p.id, quantity: 1 + (rand() < 0.25 ? 1 : 0) });
    }
    return { orderId: `B-${i}`, items };
  });
}

function percentile(sorted, p) {
  return sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))];
}

const results = [];
for (const n of [120, 500, 1000]) {
  const orders = makeOrders(n);
  const times = [];
  for (const o of orders) {
    const t = performance.now();
    packOrder({ items: o.items, carrierId: carrier.id }, SEED_PRODUCTS, SEED_BOXES, [carrier]);
    times.push(performance.now() - t);
  }
  times.sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / n;
  results.push({ scenario: `packOrder x${n}`, avgMs: avg.toFixed(2), p95Ms: percentile(times, 95).toFixed(2), maxMs: times[n - 1].toFixed(2) });
}

const cube = { ...SEED_PRODUCTS.find(p => p.sku === 'HUB-USBC-8IN1'), id: 'bench-cube' };
const bigBox = { ...SEED_BOXES.find(b => b.code === 'BOX-XL'), maxWeightKg: 10000 };
for (const n of [10, 25, 50, 100, 200]) {
  const items = expandOrderItems([{ productId: cube.id, quantity: n }], new Map([[cube.id, cube]]));
  const t = performance.now();
  const { placedItems } = packSingleBox(bigBox, items);
  results.push({ scenario: `packSingleBox ${n} small items`, avgMs: (performance.now() - t).toFixed(2), p95Ms: '-', maxMs: `placed ${placedItems.length}` });
}

const batch = makeOrders(120);
const t0 = performance.now();
runBatchFleetAudit(batch, SEED_PRODUCTS, SEED_BOXES, carrier, { monthlyVolumeTarget: 3000 });
results.push({ scenario: 'runBatchFleetAudit 120 orders', avgMs: (performance.now() - t0).toFixed(1), p95Ms: '-', maxMs: '-' });

console.table(results);
