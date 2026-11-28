import { BoxType, CarrierTariff, DemoPreset, Product } from '@boxfit/shared';

export const SEED_PRODUCTS: Product[] = [
  {
    id: 'prod-whey-protein',
    sku: 'WHEY-2KG',
    name: 'Whey Protein Isolate 2kg',
    category: 'Supplements',
    lengthCm: 18,
    widthCm: 18,
    heightCm: 28,
    weightKg: 2.2,
    fragile: false,
    uprightOnly: true,
    color: '#3B82F6' // Electric Blue
  },
  {
    id: 'prod-shampoo-1l',
    sku: 'SHAMP-1L',
    name: 'Organic Biotin Shampoo 1L',
    category: 'Cosmetics',
    lengthCm: 9,
    widthCm: 9,
    heightCm: 24,
    weightKg: 1.05,
    fragile: false,
    uprightOnly: true,
    color: '#059669' // Emerald
  },
  {
    id: 'prod-olive-oil-1l',
    sku: 'OIL-TIN-1L',
    name: 'Extra Virgin Olive Oil Tin 1L',
    category: 'Gourmet Food',
    lengthCm: 10,
    widthCm: 10,
    heightCm: 22,
    weightKg: 1.1,
    fragile: false,
    uprightOnly: true,
    color: '#D97706' // Warm Amber
  },
  {
    id: 'prod-glass-serum',
    sku: 'SERUM-GLASS',
    name: 'Hyaluronic Acid Glass Serum 50ml',
    category: 'Cosmetics',
    lengthCm: 7,
    widthCm: 7,
    heightCm: 14,
    weightKg: 0.25,
    fragile: true,
    uprightOnly: false,
    color: '#EC4899' // Pink
  },
  {
    id: 'prod-ceramic-mug',
    sku: 'CERAMIC-MUG',
    name: 'Artisan Ceramic Coffee Mug',
    category: 'Home Goods',
    lengthCm: 11,
    widthCm: 11,
    heightCm: 11,
    weightKg: 0.45,
    fragile: true,
    uprightOnly: false,
    color: '#F97316' // Orange
  },
  {
    id: 'prod-scented-candle',
    sku: 'CANDLE-GLASS',
    name: 'Lavender Scented Glass Candle',
    category: 'Home Goods',
    lengthCm: 10,
    widthCm: 10,
    heightCm: 12,
    weightKg: 0.55,
    fragile: true,
    uprightOnly: false,
    color: '#8B5CF6' // Purple
  },
  {
    id: 'prod-keyboard-box',
    sku: 'KB-MECH-RGB',
    name: 'Slim Mechanical Keyboard Box',
    category: 'Electronics',
    lengthCm: 36,
    widthCm: 15,
    heightCm: 5,
    weightKg: 0.85,
    fragile: false,
    uprightOnly: false,
    color: '#0EA5E9' // Sky Blue
  },
  {
    id: 'prod-yoga-kit',
    sku: 'YOGA-KIT-RES',
    name: 'Yoga Resistance Bands Set',
    category: 'Fitness',
    lengthCm: 22,
    widthCm: 14,
    heightCm: 8,
    weightKg: 0.65,
    fragile: false,
    uprightOnly: false,
    color: '#10B981' // Green
  },
  {
    id: 'prod-usbc-hub',
    sku: 'HUB-USBC-8IN1',
    name: 'Aluminum 8-in-1 USB-C Hub',
    category: 'Electronics',
    lengthCm: 14,
    widthCm: 9,
    heightCm: 4,
    weightKg: 0.2,
    fragile: false,
    uprightOnly: false,
    color: '#64748B' // Slate
  },
  {
    id: 'prod-smart-scale',
    sku: 'SCALE-SMART',
    name: 'Bluetooth Body Fat Smart Scale',
    category: 'Fitness',
    lengthCm: 30,
    widthCm: 30,
    heightCm: 4,
    weightKg: 1.4,
    fragile: false,
    uprightOnly: false,
    color: '#2563EB' // Royal Blue
  },
  {
    id: 'prod-vitamin-jar',
    sku: 'VIT-D3-K2',
    name: 'Vitamin D3 + K2 Complex Jar',
    category: 'Supplements',
    lengthCm: 8,
    widthCm: 8,
    heightCm: 13,
    weightKg: 0.35,
    fragile: false,
    uprightOnly: false,
    color: '#EAB308' // Yellow
  },
  {
    id: 'prod-bt-speaker',
    sku: 'SPK-BT-PORT',
    name: 'Portable Bluetooth Speaker',
    category: 'Electronics',
    lengthCm: 16,
    widthCm: 8,
    heightCm: 8,
    weightKg: 0.6,
    fragile: false,
    uprightOnly: false,
    color: '#6366F1' // Indigo
  },
  {
    id: 'prod-water-bottle',
    sku: 'BOT-STEEL-750',
    name: 'Stainless Insulated Bottle 750ml',
    category: 'Fitness',
    lengthCm: 8,
    widthCm: 8,
    heightCm: 26,
    weightKg: 0.4,
    fragile: false,
    uprightOnly: true,
    color: '#06B6D4' // Cyan
  },
  {
    id: 'prod-face-cleanser',
    sku: 'FACE-CLEANSER',
    name: 'Gentle Foaming Face Wash 150ml',
    category: 'Cosmetics',
    lengthCm: 6,
    widthCm: 6,
    heightCm: 16,
    weightKg: 0.25,
    fragile: false,
    uprightOnly: false,
    color: '#F43F5E' // Rose
  },
  {
    id: 'prod-headphones',
    sku: 'HEADPHONE-NC',
    name: 'Noise Cancelling Wireless Headphones',
    category: 'Electronics',
    lengthCm: 20,
    widthCm: 18,
    heightCm: 8,
    weightKg: 0.5,
    fragile: false,
    uprightOnly: false,
    color: '#84CC16' // Lime
  },
  {
    id: 'prod-table-lamp',
    sku: 'LAMP-DESK-MIN',
    name: 'Minimalist Glass Base Desk Lamp',
    category: 'Home Goods',
    lengthCm: 14,
    widthCm: 14,
    heightCm: 25,
    weightKg: 1.2,
    fragile: true,
    uprightOnly: true,
    color: '#A855F7' // Purple Light
  },
  {
    id: 'prod-knife-set',
    sku: 'KNIFE-SET-JAP',
    name: 'Chef Knife 3-Piece Gift Box',
    category: 'Home Goods',
    lengthCm: 34,
    widthCm: 10,
    heightCm: 4,
    weightKg: 0.9,
    fragile: false,
    uprightOnly: false,
    color: '#475569' // Slate Dark
  },
  {
    id: 'prod-linen-sheets',
    sku: 'LINEN-SHEETS',
    name: 'Pure French Linen Bed Sheet Set',
    category: 'Home Goods',
    lengthCm: 28,
    widthCm: 22,
    heightCm: 10,
    weightKg: 1.3,
    fragile: false,
    uprightOnly: false,
    color: '#78716C' // Warm Stone
  }
];

export const SEED_BOXES: BoxType[] = [
  {
    id: 'box-xs',
    code: 'BOX-XS',
    name: 'Box XS (Small Items)',
    lengthCm: 18,
    widthCm: 14,
    heightCm: 10,
    maxWeightKg: 5,
    boxCostEur: 0.35,
    cardboardWeightKg: 0.12,
    active: true
  },
  {
    id: 'box-s',
    code: 'BOX-S',
    name: 'Box S (Standard Parcel)',
    lengthCm: 24,
    widthCm: 18,
    heightCm: 14,
    maxWeightKg: 10,
    boxCostEur: 0.52,
    cardboardWeightKg: 0.18,
    active: true
  },
  {
    id: 'box-m',
    code: 'BOX-M',
    name: 'Box M (Medium Multi-Item)',
    lengthCm: 30,
    widthCm: 22,
    heightCm: 16,
    maxWeightKg: 15,
    boxCostEur: 0.74,
    cardboardWeightKg: 0.26,
    active: true
  },
  {
    // Deliberate gap between M and L!
    id: 'box-l',
    code: 'BOX-L',
    name: 'Box L (Large Bulk)',
    lengthCm: 44,
    widthCm: 34,
    heightCm: 26,
    maxWeightKg: 25,
    boxCostEur: 1.25,
    cardboardWeightKg: 0.48,
    active: true
  },
  {
    id: 'box-xl',
    code: 'BOX-XL',
    name: 'Box XL (Heavy Logistics)',
    lengthCm: 54,
    widthCm: 40,
    heightCm: 32,
    maxWeightKg: 30,
    boxCostEur: 1.75,
    cardboardWeightKg: 0.68,
    active: true
  },
  {
    id: 'box-flat',
    code: 'BOX-FLAT',
    name: 'Box Flat (Slim & Broad)',
    lengthCm: 40,
    widthCm: 32,
    heightCm: 10,
    maxWeightKg: 12,
    boxCostEur: 0.88,
    cardboardWeightKg: 0.3,
    active: true
  }
];

export const SEED_CARRIERS: CarrierTariff[] = [
  {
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
  },
  {
    id: 'regional-eco',
    name: 'Regional Courier (DIM / 6000)',
    dimDivisor: 6000,
    overweightPerKgEur: 1.5,
    tiers: [
      { maxBillableKg: 2, priceEur: 3.9 },
      { maxBillableKg: 5, priceEur: 5.6 },
      { maxBillableKg: 10, priceEur: 8.4 },
      { maxBillableKg: 20, priceEur: 12.9 },
      { maxBillableKg: 30, priceEur: 17.5 }
    ]
  }
];

export const SEED_PRESETS: DemoPreset[] = [
  {
    id: 'preset-electronics',
    name: 'Standard Consumer Goods',
    description: 'Portable BT Speaker + Linen Bed Sheets + USB-C Hubs. Neatly packs with 36% void space.',
    badge: 'PPWR Compliant',
    carrierId: 'eu-express',
    items: [
      { productId: 'prod-bt-speaker', quantity: 1 },
      { productId: 'prod-linen-sheets', quantity: 1 },
      { productId: 'prod-usbc-hub', quantity: 2 }
    ]
  },
  {
    id: 'preset-bulky',
    name: 'Bulky Tech & Fragile Ceramic',
    description: 'Long mechanical keyboard + smart scale + fragile ceramic mug. Exceeds 50% empty space.',
    badge: 'PPWR Violation',
    carrierId: 'eu-express',
    items: [
      { productId: 'prod-keyboard-box', quantity: 1 },
      { productId: 'prod-smart-scale', quantity: 1 },
      { productId: 'prod-ceramic-mug', quantity: 1 }
    ]
  },
  {
    id: 'preset-wellness',
    name: 'Wellness & Fragile Mix',
    description: 'Heavy upright whey protein + shampoo + fragile glass serum + vitamins + ceramic mug.',
    badge: 'Physics & Fragility',
    carrierId: 'eu-express',
    items: [
      { productId: 'prod-whey-protein', quantity: 1 },
      { productId: 'prod-shampoo-1l', quantity: 1 },
      { productId: 'prod-glass-serum', quantity: 1 },
      { productId: 'prod-vitamin-jar', quantity: 1 },
      { productId: 'prod-ceramic-mug', quantity: 1 },
      { productId: 'prod-water-bottle', quantity: 1 }
    ]
  },
  {
    id: 'preset-tech',
    name: 'Tech & Accessories Bundle',
    description: 'Long mechanical keyboard + smart scale + USB hub + headphones. Proves Box Flat vs. oversized Box L.',
    badge: 'Smart Rotations',
    carrierId: 'eu-express',
    items: [
      { productId: 'prod-keyboard-box', quantity: 1 },
      { productId: 'prod-smart-scale', quantity: 1 },
      { productId: 'prod-usbc-hub', quantity: 2 },
      { productId: 'prod-headphones', quantity: 1 }
    ]
  },
  {
    id: 'preset-multibox',
    name: 'Heavy Multi-Box Split',
    description: '11 bulky items exceeding single box capacity. Automatic intelligent split into 2 compact parcels.',
    badge: 'Greedy Split',
    carrierId: 'eu-express',
    items: [
      { productId: 'prod-whey-protein', quantity: 2 },
      { productId: 'prod-olive-oil-1l', quantity: 2 },
      { productId: 'prod-shampoo-1l', quantity: 2 },
      { productId: 'prod-linen-sheets', quantity: 2 },
      { productId: 'prod-ceramic-mug', quantity: 2 },
      { productId: 'prod-knife-set', quantity: 1 }
    ]
  },
  {
    id: 'preset-ppwr',
    name: 'PPWR Violation Rescue',
    description: 'Items where manual packing picks Box L with 57% empty space (>50% PPWR fine), while BoxFit fits Box M at 33%.',
    badge: 'EU PPWR Rescue',
    carrierId: 'regional-eco',
    items: [
      { productId: 'prod-yoga-kit', quantity: 1 },
      { productId: 'prod-knife-set', quantity: 1 },
      { productId: 'prod-scented-candle', quantity: 1 },
      { productId: 'prod-bt-speaker', quantity: 1 }
    ]
  }
];

/**
 * Deterministic pseudo-random number generator (Mulberry32).
 */
function createMulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates deterministic 120 orders CSV string and data structures.
 * ~35% of orders target the gap between Box M and Box L.
 */
export function generateSampleOrdersCsv(): { csvContent: string; orders: { orderId: string; items: { productId: string; quantity: number }[] }[] } {
  const prng = createMulberry32(133742);
  const orders: { orderId: string; items: { productId: string; quantity: number }[] }[] = [];
  const lines: string[] = ['order_id,sku,quantity'];

  const prodCount = SEED_PRODUCTS.length;

  for (let i = 1; i <= 120; i++) {
    const orderId = `ORD-2026-${String(i).padStart(4, '0')}`;
    const orderItems: { productId: string; quantity: number }[] = [];

    // Bias ~35% of orders to fit precisely between Box M (10,560 cm3) and Box L (38,896 cm3)
    const isGapOrder = i % 3 === 0;

    let itemCount = isGapOrder
      ? 3 + Math.floor(prng() * 3) // 3 to 5 items
      : 2 + Math.floor(prng() * 4); // 2 to 5 items

    const pickedProductIndices = new Set<number>();

    // For gap orders, include bulkier items like Protein, Bed sheets, Scale
    if (isGapOrder) {
      const bulkyIndices = [0, 9, 17, 1]; // Protein, Scale, Linen Sheets, Shampoo
      const pickBulky = bulkyIndices[Math.floor(prng() * bulkyIndices.length)];
      pickedProductIndices.add(pickBulky);
      orderItems.push({ productId: SEED_PRODUCTS[pickBulky].id, quantity: 1 });
      lines.push(`${orderId},${SEED_PRODUCTS[pickBulky].sku},1`);
    }

    while (orderItems.length < itemCount) {
      const idx = Math.floor(prng() * prodCount);
      if (!pickedProductIndices.has(idx)) {
        pickedProductIndices.add(idx);
        const qty = 1 + (prng() < 0.25 ? 1 : 0); // Mostly 1, sometimes 2
        orderItems.push({ productId: SEED_PRODUCTS[idx].id, quantity: qty });
        lines.push(`${orderId},${SEED_PRODUCTS[idx].sku},${qty}`);
      }
    }

    orders.push({ orderId, items: orderItems });
  }

  return {
    csvContent: lines.join('\n'),
    orders
  };
}
