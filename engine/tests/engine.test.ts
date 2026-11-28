import { describe, it, expect } from 'vitest';
import {
  boxesIntersect,
  checkSupportAndFragility,
  getAllowedRotations,
  isWithinBox,
  packOrder,
  packSingleBox,
  runBatchFleetAudit,
  EPSILON
} from '../src/index.js';
import { BoxType, CarrierTariff, Product } from '@boxfit/shared';

// Full realistic catalog matching spec
const testBoxes: BoxType[] = [
  { id: 'box-xs', code: 'BOX-XS', name: 'Box XS', lengthCm: 18, widthCm: 14, heightCm: 10, maxWeightKg: 5, boxCostEur: 0.35, cardboardWeightKg: 0.12, active: true },
  { id: 'box-s', code: 'BOX-S', name: 'Box S', lengthCm: 24, widthCm: 18, heightCm: 14, maxWeightKg: 10, boxCostEur: 0.52, cardboardWeightKg: 0.18, active: true },
  { id: 'box-m', code: 'BOX-M', name: 'Box M', lengthCm: 30, widthCm: 22, heightCm: 16, maxWeightKg: 15, boxCostEur: 0.74, cardboardWeightKg: 0.26, active: true },
  { id: 'box-l', code: 'BOX-L', name: 'Box L', lengthCm: 44, widthCm: 34, heightCm: 26, maxWeightKg: 25, boxCostEur: 1.25, cardboardWeightKg: 0.48, active: true },
  { id: 'box-xl', code: 'BOX-XL', name: 'Box XL', lengthCm: 54, widthCm: 40, heightCm: 32, maxWeightKg: 30, boxCostEur: 1.75, cardboardWeightKg: 0.68, active: true },
  { id: 'box-flat', code: 'BOX-FLAT', name: 'Box Flat', lengthCm: 40, widthCm: 32, heightCm: 10, maxWeightKg: 12, boxCostEur: 0.88, cardboardWeightKg: 0.3, active: true }
];

const testCarrier: CarrierTariff = {
  id: 'eu-express',
  name: 'EU Express (DIM / 5000)',
  dimDivisor: 5000,
  overweightPerKgEur: 1.8,
  tiers: [
    { maxBillableKg: 1, priceEur: 4.5 },
    { maxBillableKg: 2, priceEur: 5.8 },
    { maxBillableKg: 5, priceEur: 7.9 },
    { maxBillableKg: 10, priceEur: 11.4 },
    { maxBillableKg: 15, priceEur: 14.9 },
    { maxBillableKg: 20, priceEur: 18.5 },
    { maxBillableKg: 30, priceEur: 24.9 }
  ]
};

const testProducts: Product[] = [
  { id: 'prod-whey-protein', sku: 'WHEY-2KG', name: 'Whey Protein 2kg', category: 'Supplements', lengthCm: 18, widthCm: 18, heightCm: 28, weightKg: 2.2, fragile: false, uprightOnly: true, color: '#3B82F6' },
  { id: 'prod-shampoo-1l', sku: 'SHAMP-1L', name: 'Organic Shampoo 1L', category: 'Cosmetics', lengthCm: 9, widthCm: 9, heightCm: 24, weightKg: 1.05, fragile: false, uprightOnly: true, color: '#059669' },
  { id: 'prod-olive-oil-1l', sku: 'OIL-TIN-1L', name: 'Olive Oil Tin 1L', category: 'Gourmet Food', lengthCm: 10, widthCm: 10, heightCm: 22, weightKg: 1.1, fragile: false, uprightOnly: true, color: '#D97706' },
  { id: 'prod-glass-serum', sku: 'SERUM-GLASS', name: 'Glass Serum 50ml', category: 'Cosmetics', lengthCm: 7, widthCm: 7, heightCm: 14, weightKg: 0.25, fragile: true, uprightOnly: false, color: '#EC4899' },
  { id: 'prod-ceramic-mug', sku: 'CERAMIC-MUG', name: 'Ceramic Mug', category: 'Home Goods', lengthCm: 11, widthCm: 11, heightCm: 11, weightKg: 0.45, fragile: true, uprightOnly: false, color: '#F97316' },
  { id: 'prod-scented-candle', sku: 'CANDLE-GLASS', name: 'Glass Candle', category: 'Home Goods', lengthCm: 10, widthCm: 10, heightCm: 12, weightKg: 0.55, fragile: true, uprightOnly: false, color: '#8B5CF6' },
  { id: 'prod-keyboard-box', sku: 'KB-MECH-RGB', name: 'Mechanical Keyboard', category: 'Electronics', lengthCm: 36, widthCm: 15, heightCm: 5, weightKg: 0.85, fragile: false, uprightOnly: false, color: '#0EA5E9' },
  { id: 'prod-yoga-kit', sku: 'YOGA-KIT-RES', name: 'Yoga Kit', category: 'Fitness', lengthCm: 22, widthCm: 14, heightCm: 8, weightKg: 0.65, fragile: false, uprightOnly: false, color: '#10B981' },
  { id: 'prod-usbc-hub', sku: 'HUB-USBC-8IN1', name: 'USB-C Hub', category: 'Electronics', lengthCm: 14, widthCm: 9, heightCm: 4, weightKg: 0.2, fragile: false, uprightOnly: false, color: '#64748B' },
  { id: 'prod-smart-scale', sku: 'SCALE-SMART', name: 'Smart Scale', category: 'Fitness', lengthCm: 30, widthCm: 30, heightCm: 4, weightKg: 1.4, fragile: false, uprightOnly: false, color: '#2563EB' },
  { id: 'prod-vitamin-jar', sku: 'VIT-D3-K2', name: 'Vitamin Jar', category: 'Supplements', lengthCm: 8, widthCm: 8, heightCm: 13, weightKg: 0.35, fragile: false, uprightOnly: false, color: '#EAB308' },
  { id: 'prod-bt-speaker', sku: 'SPK-BT-PORT', name: 'BT Speaker', category: 'Electronics', lengthCm: 16, widthCm: 8, heightCm: 8, weightKg: 0.6, fragile: false, uprightOnly: false, color: '#6366F1' },
  { id: 'prod-water-bottle', sku: 'BOT-STEEL-750', name: 'Steel Bottle', category: 'Fitness', lengthCm: 8, widthCm: 8, heightCm: 26, weightKg: 0.4, fragile: false, uprightOnly: true, color: '#06B6D4' },
  { id: 'prod-face-cleanser', sku: 'FACE-CLEANSER', name: 'Face Cleanser', category: 'Cosmetics', lengthCm: 6, widthCm: 6, heightCm: 16, weightKg: 0.25, fragile: false, uprightOnly: false, color: '#F43F5E' },
  { id: 'prod-headphones', sku: 'HEADPHONE-NC', name: 'Headphones', category: 'Electronics', lengthCm: 20, widthCm: 18, heightCm: 8, weightKg: 0.5, fragile: false, uprightOnly: false, color: '#84CC16' },
  { id: 'prod-table-lamp', sku: 'LAMP-DESK-MIN', name: 'Desk Lamp', category: 'Home Goods', lengthCm: 14, widthCm: 14, heightCm: 25, weightKg: 1.2, fragile: true, uprightOnly: true, color: '#A855F7' },
  { id: 'prod-knife-set', sku: 'KNIFE-SET-JAP', name: 'Knife Set', category: 'Home Goods', lengthCm: 34, widthCm: 10, heightCm: 4, weightKg: 0.9, fragile: false, uprightOnly: false, color: '#475569' },
  { id: 'prod-linen-sheets', sku: 'LINEN-SHEETS', name: 'Linen Sheets', category: 'Home Goods', lengthCm: 28, widthCm: 22, heightCm: 10, weightKg: 1.3, fragile: false, uprightOnly: false, color: '#78716C' }
];

function createMulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('BoxFit 3D Core Engine — Master Build Specification Verification', () => {
  it('strictly restricts uprightOnly items to Y-axis rotations', () => {
    const protein = testProducts.find(p => p.sku === 'WHEY-2KG')!;
    const rotations = getAllowedRotations(protein);
    expect(rotations.length).toBeLessThanOrEqual(2);
    for (const r of rotations) {
      expect(r.dy).toBe(protein.heightCm);
    }

    const freeItem = testProducts.find(p => p.sku === 'HUB-USBC-8IN1')!;
    const freeRotations = getAllowedRotations(freeItem);
    expect(freeRotations.length).toBe(6);
  });

  it('prevents non-fragile or heavy items from resting on fragile items', () => {
    const mug = testProducts.find(p => p.sku === 'CERAMIC-MUG')!;
    const heavyProtein = testProducts.find(p => p.sku === 'WHEY-2KG')!;
    const lightSerum = testProducts.find(p => p.sku === 'SERUM-GLASS')!;

    const placedMug = {
      instanceId: 'mug-1',
      productId: mug.id,
      sku: mug.sku,
      name: mug.name,
      color: mug.color,
      fragile: true,
      uprightOnly: false,
      weightKg: mug.weightKg,
      stepOrder: 1,
      x: 0,
      y: 0,
      z: 0,
      dx: mug.lengthCm,
      dy: mug.heightCm,
      dz: mug.widthCm
    };

    // Heavy non-fragile on fragile mug must FAIL
    const heavyAllowed = checkSupportAndFragility(
      0, placedMug.dy, 0,
      heavyProtein.lengthCm, heavyProtein.heightCm, heavyProtein.widthCm,
      heavyProtein,
      [placedMug]
    );
    expect(heavyAllowed).toBe(false);

    // Light fragile item (<= 0.6kg) on fragile mug is ALLOWED if support >= 65%
    const lightAllowed = checkSupportAndFragility(
      0, placedMug.dy, 0,
      lightSerum.lengthCm, lightSerum.heightCm, lightSerum.widthCm,
      lightSerum,
      [placedMug]
    );
    expect(lightAllowed).toBe(true);
  });

  it('enforces 65% gravitational support threshold for floating items', () => {
    const supportBase = {
      instanceId: 'base-1',
      productId: 'p-base',
      sku: 'BASE',
      name: 'Base Block',
      color: '#fff',
      fragile: false,
      uprightOnly: false,
      weightKg: 1,
      stepOrder: 1,
      x: 0,
      y: 0,
      z: 0,
      dx: 10,
      dy: 10,
      dz: 10
    };

    const topItem: Product = {
      id: 'top-item',
      sku: 'TOP',
      name: 'Top Block',
      category: 'General',
      lengthCm: 10,
      widthCm: 10,
      heightCm: 5,
      weightKg: 0.5,
      fragile: false,
      uprightOnly: false,
      color: '#000'
    };

    // 100% overlap at y = 10 -> PASS
    expect(checkSupportAndFragility(0, 10, 0, 10, 5, 10, topItem, [supportBase])).toBe(true);

    // 70% overlap (x = 3 to 10 is 7cm wide, z = 10cm -> 70 cm2 / 100 cm2 = 70%) -> PASS
    expect(checkSupportAndFragility(3, 10, 0, 10, 5, 10, topItem, [supportBase])).toBe(true);

    // 50% overlap (x = 5 to 10 is 5cm -> 50 cm2 / 100 cm2 = 50% < 65%) -> FAIL
    expect(checkSupportAndFragility(5, 10, 0, 10, 5, 10, topItem, [supportBase])).toBe(false);
  });

  it('verifies 120 deterministic sample orders: 0 collisions, 100% bounds, >=65% support, <30ms avg compute', () => {
    const prng = createMulberry32(133742);
    const sampleOrders: { orderId: string; items: { productId: string; quantity: number }[] }[] = [];

    for (let i = 1; i <= 120; i++) {
      const orderId = `ORD-2026-${String(i).padStart(4, '0')}`;
      const isGapOrder = i % 3 === 0;
      const count = isGapOrder ? 3 + Math.floor(prng() * 3) : 2 + Math.floor(prng() * 4);
      const items: { productId: string; quantity: number }[] = [];
      const used = new Set<number>();

      if (isGapOrder) {
        const bulkyIndices = [0, 9, 17, 1];
        const pIdx = bulkyIndices[Math.floor(prng() * bulkyIndices.length)];
        used.add(pIdx);
        items.push({ productId: testProducts[pIdx].id, quantity: 1 });
      }

      while (items.length < count) {
        const idx = Math.floor(prng() * testProducts.length);
        if (!used.has(idx)) {
          used.add(idx);
          items.push({ productId: testProducts[idx].id, quantity: 1 + (prng() < 0.25 ? 1 : 0) });
        }
      }
      sampleOrders.push({ orderId, items });
    }

    const start = performance.now();
    let totalItemsChecked = 0;

    for (const ord of sampleOrders) {
      const res = packOrder(
        { items: ord.items, carrierId: testCarrier.id },
        testProducts,
        testBoxes,
        [testCarrier]
      );

      expect(res.optimized.boxes.length).toBeGreaterThan(0);

      for (const boxRes of res.optimized.boxes) {
        const items = boxRes.items;
        totalItemsChecked += items.length;

        // 1. Strict box boundaries
        for (const item of items) {
          expect(isWithinBox(item.x, item.y, item.z, item.dx, item.dy, item.dz, boxRes.box)).toBe(true);

          // 2. UprightOnly check: if original product is uprightOnly, dy === product.heightCm
          const prod = testProducts.find(p => p.id === item.productId);
          if (prod?.uprightOnly) {
            expect(Math.abs(item.dy - prod.heightCm)).toBeLessThan(EPSILON);
          }
        }

        // 3. Zero AABB collisions
        for (let a = 0; a < items.length; a++) {
          for (let b = a + 1; b < items.length; b++) {
            const overlap = boxesIntersect(
              items[a].x, items[a].y, items[a].z, items[a].dx, items[a].dy, items[a].dz,
              items[b].x, items[b].y, items[b].z, items[b].dx, items[b].dy, items[b].dz
            );
            expect(overlap).toBe(false);
          }
        }

        // 4. Support check: items at y > 0 must have >= 65% base support
        for (const item of items) {
          if (item.y > EPSILON) {
            const prod = testProducts.find(p => p.id === item.productId)!;
            const validSupport = checkSupportAndFragility(
              item.x, item.y, item.z, item.dx, item.dy, item.dz,
              prod,
              items.filter(it => it.instanceId !== item.instanceId)
            );
            expect(validSupport).toBe(true);
          }
        }
      }
    }

    const elapsedMs = performance.now() - start;
    const avgMsPerOrder = elapsedMs / sampleOrders.length;

    expect(totalItemsChecked).toBeGreaterThan(300);
    expect(avgMsPerOrder).toBeLessThan(30); // Spec: average execution time per order < 30ms
  });

  it('runs complete batch fleet audit and recommends optimal box dimension', () => {
    const prng = createMulberry32(133742);
    const sampleOrders: { orderId: string; items: { productId: string; quantity: number }[] }[] = [];

    for (let i = 1; i <= 60; i++) {
      const orderId = `ORD-2026-${String(i).padStart(4, '0')}`;
      const items: { productId: string; quantity: number }[] = [];
      // Varied realistic order mix
      if (i % 2 === 0) {
        items.push({ productId: testProducts[4].id, quantity: 2 }); // Mug
        items.push({ productId: testProducts[8].id, quantity: 1 }); // Hub
        items.push({ productId: testProducts[10].id, quantity: 1 }); // Vitamins
      } else {
        items.push({ productId: testProducts[7].id, quantity: 1 }); // Yoga
        items.push({ productId: testProducts[16].id, quantity: 1 }); // Knife set
        items.push({ productId: testProducts[5].id, quantity: 1 }); // Candle
      }
      sampleOrders.push({ orderId, items });
    }

    const auditRes = runBatchFleetAudit(
      sampleOrders,
      testProducts,
      testBoxes,
      testCarrier,
      { monthlyVolumeTarget: 3000 }
    );

    expect(auditRes.orderCount).toBe(60);
    expect(auditRes.fleetOptimization.recommendations.length).toBeGreaterThanOrEqual(1);
    expect(auditRes.currentCatalogSummary.naiveTotalCostEur).toBeGreaterThan(
      auditRes.currentCatalogSummary.optimizedTotalCostEur
    );
  });
});
