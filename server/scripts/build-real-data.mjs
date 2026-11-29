// Builds server/src/realData.ts from the public Olist Brazilian e-commerce dataset.
//
//   node scripts/build-real-data.mjs <folder with the Olist CSV files> [orderCount] [uploadOrderCount]
//
// Needs olist_products_dataset.csv, olist_order_items_dataset.csv and product_category_name_translation.csv.
// Source: https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce (CC BY-NC-SA 4.0), 100k real orders 2016-2018.
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { parse } from 'csv-parse/sync';

const dir = process.argv[2];
const ORDER_COUNT = Number(process.argv[3] ?? 300);
const UPLOAD_COUNT = Number(process.argv[4] ?? 200);
if (!dir) throw new Error('Usage: node scripts/build-real-data.mjs <olist folder> [orderCount]');

const read = file => parse(fs.readFileSync(path.join(dir, file), 'utf-8'), { columns: true, skip_empty_lines: true });

// Largest carton in the fleet is 60 x 45 x 36 cm / 35 kg. Anything bigger is pallet freight, not parcel packing.
const FLEET_MAX_DIMS = [58, 43, 34];
const MAX_ITEM_KG = 15;
const MAX_ORDER_KG = 28;
const MAX_UNITS = 8;
// Product fragility is not part of the dataset. These categories are assumed fragile (glass, electronics, art).
const FRAGILE_CATEGORIES = new Set(['perfumery', 'art', 'musical_instruments', 'small_appliances', 'fixed_telephony', 'audio']);
const UPRIGHT_CATEGORIES = new Set(['drinks', 'food_drink', 'la_cuisine']);
const PALETTE = ['#2563EB', '#16A34A', '#D97706', '#DC2626', '#7C3AED', '#0891B2', '#DB2777', '#65A30D', '#475569', '#EA580C'];

function mulberry32(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const translation = new Map(read('product_category_name_translation.csv').map(r => [r.product_category_name, r.product_category_name_english]));
const raw = new Map(read('olist_products_dataset.csv').map(p => [p.product_id, p]));

const usable = new Map();
for (const p of raw.values()) {
  const dims = [p.product_length_cm, p.product_height_cm, p.product_width_cm].map(Number);
  const grams = Number(p.product_weight_g);
  if (!p.product_weight_g || dims.some(d => !(d > 0)) || !(grams > 0)) continue;
  const sorted = [...dims].sort((a, b) => b - a);
  const fits = sorted.every((d, i) => d <= FLEET_MAX_DIMS[i]);
  if (!fits || grams / 1000 > MAX_ITEM_KG) continue;
  usable.set(p.product_id, { raw: p, dims, kg: grams / 1000 });
}

const orders = new Map();
for (const it of read('olist_order_items_dataset.csv')) {
  if (!usable.has(it.product_id)) {
    orders.set(it.order_id, null); // one oversized or incomplete line disqualifies the whole order
    continue;
  }
  const lines = orders.get(it.order_id);
  if (lines === null) continue;
  const list = lines ?? [];
  list.push(it.product_id);
  orders.set(it.order_id, list);
}

const candidates = [...orders.entries()]
  .filter(([, lines]) => lines && lines.length <= MAX_UNITS)
  .filter(([, lines]) => lines.reduce((kg, id) => kg + usable.get(id).kg, 0) <= MAX_ORDER_KG)
  .sort(([a], [b]) => a.localeCompare(b));

// Seeded shuffle, so the real single/multi-item mix is preserved and the output is reproducible.
const random = mulberry32(20260101);
for (let i = candidates.length - 1; i > 0; i--) {
  const j = Math.floor(random() * (i + 1));
  [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
}
const sample = candidates.slice(0, ORDER_COUNT);
// A second, disjoint draw of real orders: the CSV used for the upload demo.
const uploadSample = candidates.slice(ORDER_COUNT, ORDER_COUNT + UPLOAD_COUNT);

const productIds = [...new Set([...sample, ...uploadSample].flatMap(([, lines]) => lines))].sort();
const categories = [...new Set(productIds.map(id => usable.get(id).raw.product_category_name))].sort();
const titleCase = s => s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const products = productIds.map(id => {
  const { raw: p, dims, kg } = usable.get(id);
  const english = translation.get(p.product_category_name) ?? p.product_category_name ?? 'general';
  const short = id.slice(0, 8).toUpperCase();
  const category = titleCase(english);
  return {
    id: `prod-ol-${id.slice(0, 8)}`,
    sku: `OL-${short}`,
    name: `${category} item ${short.slice(0, 4)}`,
    category,
    lengthCm: dims[0],
    widthCm: dims[2],
    heightCm: dims[1],
    weightKg: Number(kg.toFixed(3)),
    fragile: FRAGILE_CATEGORIES.has(english),
    uprightOnly: UPRIGHT_CATEGORIES.has(english),
    color: PALETTE[categories.indexOf(p.product_category_name) % PALETTE.length]
  };
});

const toOrders = drawn =>
  drawn.map(([orderId, lines]) => {
    const counts = new Map();
    for (const id of lines) counts.set(id, (counts.get(id) ?? 0) + 1);
    return {
      orderId: `OL-${orderId.slice(0, 8).toUpperCase()}`,
      items: [...counts.entries()].map(([id, quantity]) => ({ productId: `prod-ol-${id.slice(0, 8)}`, quantity }))
    };
  });
const realOrders = toOrders(sample);
const uploadOrders = toOrders(uploadSample);

const units = realOrders.map(o => o.items.reduce((n, i) => n + i.quantity, 0));
const stats = {
  orders: realOrders.length,
  products: products.length,
  singleUnitOrdersPct: Number(((units.filter(u => u === 1).length / units.length) * 100).toFixed(1)),
  avgUnitsPerOrder: Number((units.reduce((a, b) => a + b, 0) / units.length).toFixed(2))
};

const out = `// Generated by scripts/build-real-data.mjs. Do not edit by hand.
// Real orders and product dimensions from the Olist Brazilian E-Commerce Public Dataset (CC BY-NC-SA 4.0),
// https://www.kaggle.com/datasets/olistbr/brazilian-ecommerce. Identifiers are shortened hashes from the dataset.
// Fragility and upright flags are assumptions per product category, the dataset does not record them.
import { Product } from '@boxfit/shared';

export const REAL_DATA_STATS = ${JSON.stringify(stats)};

export const REAL_PRODUCTS: Product[] = ${JSON.stringify(products, null, 1)};

export const REAL_ORDERS: { orderId: string; items: { productId: string; quantity: number }[] }[] = ${JSON.stringify(realOrders)};
`;
// CSV for the upload demo, written against catalog SKUs.
const skuById = new Map(products.map(p => [p.id, p.sku]));
const csvRows = ['order_id,sku,quantity'];
for (const order of uploadOrders) {
  for (const item of order.items) csvRows.push(`${order.orderId},${skuById.get(item.productId)},${item.quantity}`);
}
const here = path.dirname(fileURLToPath(import.meta.url));
const csvTarget = path.resolve(here, '../../docs/demo/real-orders-upload-sample.csv');
fs.mkdirSync(path.dirname(csvTarget), { recursive: true });
fs.writeFileSync(csvTarget, csvRows.join('\n') + '\n');
const uploadUnits = uploadOrders.map(o => o.items.reduce((n, i) => n + i.quantity, 0));
console.log('upload csv', csvTarget, {
  orders: uploadOrders.length,
  singleUnitOrdersPct: Number(((uploadUnits.filter(u => u === 1).length / uploadUnits.length) * 100).toFixed(1))
});

const target = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/realData.ts');
fs.writeFileSync(target, out);
console.log('wrote', target, stats);
