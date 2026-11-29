import { describe, expect, it } from 'vitest';
import {
  calculateBoxMetrics,
  calculateNaiveBaseline,
  calculateShippingCost,
  findDiagonalFit,
  groupsConflict,
  packOrder,
  packSingleBox,
  runBatchFleetAudit,
  expandOrderItems
} from '../src/index.js';
import { BoxType, CarrierTariff, PlacedItem, Product } from '@boxfit/shared';

const carrier: CarrierTariff = {
  id: 'c1',
  name: 'Test Carrier',
  dimDivisor: 5000,
  overweightPerKgEur: 2,
  tiers: [
    { maxBillableKg: 1, priceEur: 4 },
    { maxBillableKg: 5, priceEur: 8 },
    { maxBillableKg: 10, priceEur: 12 }
  ]
};

const box = (over: Partial<BoxType> = {}): BoxType => ({
  id: 'b1',
  code: 'B1',
  name: 'B1',
  lengthCm: 20,
  widthCm: 20,
  heightCm: 20,
  maxWeightKg: 10,
  boxCostEur: 1,
  cardboardWeightKg: 0.1,
  active: true,
  ...over
});

const product = (over: Partial<Product> = {}): Product => ({
  id: 'p1',
  sku: 'P1',
  name: 'P1',
  category: 'T',
  lengthCm: 5,
  widthCm: 5,
  heightCm: 5,
  weightKg: 0.5,
  fragile: false,
  uprightOnly: false,
  color: '#111111',
  ...over
});

const expand = (p: Product, quantity = 1) => expandOrderItems([{ productId: p.id, quantity }], new Map([[p.id, p]]));

describe('carrier surcharges', () => {
  it('should_add_fuel_surcharge_percentage_to_the_tier_price', () => {
    const cost = calculateShippingCost(0.5, { ...carrier, fuelSurchargePct: 10 });
    expect(cost).toBeCloseTo(4.4, 2);
  });

  it('should_add_oversize_fee_when_longest_side_exceeds_threshold', () => {
    const long = box({ lengthCm: 130 });
    const withFee = calculateShippingCost(0.5, { ...carrier, oversizeLengthCm: 120, oversizeFeeEur: 5 }, long);
    expect(withFee).toBeCloseTo(9, 2);
  });

  it('should_add_girth_fee_when_length_plus_girth_exceeds_limit', () => {
    const big = box({ lengthCm: 60, widthCm: 40, heightCm: 40 });
    const fee = calculateShippingCost(0.5, { ...carrier, maxLengthPlusGirthCm: 150, girthFeeEur: 7 }, big);
    expect(fee).toBeCloseTo(11, 2);
  });

  it('should_apply_the_same_oversize_fee_to_the_naive_baseline', () => {
    const oversized = box({ id: 'long', code: 'LONG', lengthCm: 130, widthCm: 10, heightCm: 10 });
    const items = [product({ lengthCm: 120, widthCm: 5, heightCm: 5, weightKg: 0.2 })];
    const plain = calculateNaiveBaseline(items, [oversized], carrier);
    const surcharged = calculateNaiveBaseline(items, [oversized], { ...carrier, oversizeLengthCm: 120, oversizeFeeEur: 5 });
    expect(surcharged.shippingCostEur - plain.shippingCostEur).toBeCloseTo(5, 2);
  });
});

describe('poly mailers', () => {
  const mailer = box({ id: 'm1', code: 'MAILER', lengthCm: 30, widthCm: 22, heightCm: 5, maxThicknessCm: 5, containerType: 'mailer' });

  it('should_pack_soft_goods_into_a_mailer', () => {
    const result = packSingleBox(mailer, expand(product({ lengthCm: 20, widthCm: 15, heightCm: 2, compressible: true })));
    expect(result.unpackedItems).toHaveLength(0);
    expect(result.effectiveBox.heightCm).toBeLessThanOrEqual(5);
  });

  it('should_refuse_fragile_items_in_a_mailer', () => {
    const result = packSingleBox(mailer, expand(product({ fragile: true, lengthCm: 10, widthCm: 10, heightCm: 2 })));
    expect(result.placedItems).toHaveLength(0);
  });

  it('should_refuse_upright_only_items_in_a_mailer', () => {
    const result = packSingleBox(mailer, expand(product({ uprightOnly: true, lengthCm: 10, widthCm: 10, heightCm: 2 })));
    expect(result.placedItems).toHaveLength(0);
  });

  it('should_refuse_items_thicker_than_the_mailer_allows', () => {
    const result = packSingleBox(mailer, expand(product({ lengthCm: 10, widthCm: 10, heightCm: 9 })));
    expect(result.placedItems).toHaveLength(0);
  });

  it('should_not_use_a_mailer_for_a_fragile_order_in_pack_order', () => {
    const fragile = product({ fragile: true, lengthCm: 10, widthCm: 10, heightCm: 2 });
    const res = packOrder({ items: [{ productId: fragile.id, quantity: 1 }], carrierId: carrier.id }, [fragile], [mailer, box()], [carrier]);
    expect(res.optimized.boxes[0].box.containerType).not.toBe('mailer');
  });
});

describe('diagonal placement', () => {
  it('should_find_a_diagonal_fit_for_a_long_thin_item_in_a_small_floor', () => {
    expect(findDiagonalFit(38, 4, 30, 30)).not.toBeNull();
  });

  it('should_reject_an_item_longer_than_the_floor_diagonal', () => {
    expect(findDiagonalFit(60, 4, 30, 30)).toBeNull();
  });

  it('should_keep_the_axis_aligned_extent_inside_the_box_for_diagonal_items', () => {
    const keyboard = product({ lengthCm: 38, widthCm: 4, heightCm: 3 });
    const res = packSingleBox(box({ lengthCm: 30, widthCm: 30, heightCm: 10 }), expand(keyboard));
    expect(res.unpackedItems).toHaveLength(0);
    const placed = res.placedItems[0];
    expect(placed.rotationYRad).toBeGreaterThan(0);
    expect(placed.x + placed.dx).toBeLessThanOrEqual(30 + 1e-6);
    expect(placed.z + placed.dz).toBeLessThanOrEqual(30 + 1e-6);
  });

  it('should_count_the_true_body_volume_not_the_bounding_box_for_diagonal_items', () => {
    const keyboard = product({ lengthCm: 38, widthCm: 4, heightCm: 3 });
    const target = box({ lengthCm: 30, widthCm: 30, heightCm: 10 });
    const res = packSingleBox(target, expand(keyboard));
    const metrics = calculateBoxMetrics(res.effectiveBox, res.placedItems, carrier);
    expect(metrics.itemsVolumeCm3).toBe(38 * 4 * 3);
  });

  it('should_never_overlap_a_diagonal_item_with_other_items', () => {
    const keyboard = product({ id: 'k', sku: 'K', lengthCm: 38, widthCm: 4, heightCm: 3 });
    const book = product({ id: 'b', sku: 'B', lengthCm: 8, widthCm: 8, heightCm: 3 });
    const res = packSingleBox(
      box({ lengthCm: 30, widthCm: 30, heightCm: 10 }),
      expandOrderItems(
        [{ productId: 'k', quantity: 1 }, { productId: 'b', quantity: 2 }],
        new Map([[keyboard.id, keyboard], [book.id, book]])
      )
    );
    const placed = res.placedItems;
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const a: PlacedItem = placed[i];
        const b: PlacedItem = placed[j];
        const overlaps =
          a.x < b.x + b.dx - 1e-3 && a.x + a.dx > b.x + 1e-3 &&
          a.y < b.y + b.dy - 1e-3 && a.y + a.dy > b.y + 1e-3 &&
          a.z < b.z + b.dz - 1e-3 && a.z + a.dz > b.z + 1e-3;
        expect(overlaps).toBe(false);
      }
    }
  });
});

describe('crush limit', () => {
  const small = box({ lengthCm: 10, widthCm: 10, heightCm: 20 });

  it('should_not_stack_a_heavy_item_above_the_crush_limit', () => {
    const base = product({ id: 'base', sku: 'BASE', lengthCm: 10, widthCm: 10, heightCm: 5, weightKg: 3, maxLoadAboveKg: 1 });
    const heavy = product({ id: 'heavy', sku: 'HEAVY', lengthCm: 10, widthCm: 10, heightCm: 5, weightKg: 2 });
    const res = packSingleBox(
      small,
      expandOrderItems([{ productId: 'base', quantity: 1 }, { productId: 'heavy', quantity: 1 }], new Map([[base.id, base], [heavy.id, heavy]]))
    );
    const baseItem = res.placedItems.find(i => i.productId === 'base');
    const heavyItem = res.placedItems.find(i => i.productId === 'heavy');
    // Either the heavy item does not fit, or it is not resting on the limited item.
    if (heavyItem && baseItem) expect(heavyItem.y).not.toBeGreaterThanOrEqual(baseItem.y + baseItem.dy - 1e-6);
  });

  it('should_allow_a_light_item_within_the_crush_limit', () => {
    const base = product({ id: 'base', sku: 'BASE', lengthCm: 10, widthCm: 10, heightCm: 5, weightKg: 3, maxLoadAboveKg: 1 });
    const light = product({ id: 'light', sku: 'LIGHT', lengthCm: 10, widthCm: 10, heightCm: 5, weightKg: 0.5 });
    const res = packSingleBox(
      small,
      expandOrderItems([{ productId: 'base', quantity: 1 }, { productId: 'light', quantity: 1 }], new Map([[base.id, base], [light.id, light]]))
    );
    expect(res.unpackedItems).toHaveLength(0);
  });
});

describe('hazard groups', () => {
  it('should_flag_chemical_and_food_as_conflicting', () => {
    expect(groupsConflict('chemical', 'food')).toBe(true);
    expect(groupsConflict('food', 'standard')).toBe(false);
  });

  it('should_split_chemical_and_food_into_separate_boxes', () => {
    const food = product({ id: 'food', sku: 'FOOD', compatibilityGroup: 'food' });
    const chem = product({ id: 'chem', sku: 'CHEM', compatibilityGroup: 'chemical' });
    const res = packOrder(
      { items: [{ productId: 'food', quantity: 1 }, { productId: 'chem', quantity: 1 }], carrierId: carrier.id },
      [food, chem],
      [box()],
      [carrier]
    );
    expect(res.optimized.boxes).toHaveLength(2);
    for (const packed of res.optimized.boxes) {
      const groups = new Set(packed.items.map(i => (i.productId === 'food' ? 'food' : 'chemical')));
      expect(groups.size).toBe(1);
    }
  });

  it('should_keep_compatible_items_together', () => {
    const a = product({ id: 'a', sku: 'A' });
    const b = product({ id: 'b', sku: 'B', compatibilityGroup: 'food' });
    const res = packOrder({ items: [{ productId: 'a', quantity: 1 }, { productId: 'b', quantity: 1 }], carrierId: carrier.id }, [a, b], [box()], [carrier]);
    expect(res.optimized.boxes).toHaveLength(1);
  });
});

describe('fleet optimizer', () => {
  const catalog = [
    product({ id: 'a', sku: 'A', lengthCm: 12, widthCm: 11, heightCm: 9, weightKg: 0.4 }),
    product({ id: 'b', sku: 'B', lengthCm: 14, widthCm: 12, heightCm: 10, weightKg: 0.6 })
  ];
  const fleet = [
    box({ id: 's', code: 'S', lengthCm: 14, widthCm: 12, heightCm: 10, boxCostEur: 0.3 }),
    box({ id: 'xl', code: 'XL', lengthCm: 60, widthCm: 50, heightCm: 40, boxCostEur: 2, maxWeightKg: 30 })
  ];
  const orders = Array.from({ length: 12 }, (_, i) => ({
    orderId: `O${i}`,
    items: [{ productId: 'a', quantity: 2 }, { productId: 'b', quantity: 2 }]
  }));

  it('should_describe_a_recommendation_with_the_real_neighbouring_cartons', () => {
    const audit = runBatchFleetAudit(orders, catalog, fleet, carrier, { monthlyVolumeTarget: 1000 });
    const first = audit.fleetOptimization.recommendations[0];
    if (first) {
      expect(first.rationale).not.toContain('between M and L');
      expect(first.rationale).toMatch(/S|XL/);
    }
    expect(audit.fleetOptimization.recommendations.length).toBeLessThanOrEqual(2);
  });

  it('should_never_recommend_a_carton_that_duplicates_an_existing_one', () => {
    const audit = runBatchFleetAudit(orders, catalog, fleet, carrier);
    for (const rec of audit.fleetOptimization.recommendations) {
      const dup = fleet.some(
        b =>
          Math.abs(b.lengthCm - rec.suggestedBox.lengthCm) < 1 &&
          Math.abs(b.widthCm - rec.suggestedBox.widthCm) < 1 &&
          Math.abs(b.heightCm - rec.suggestedBox.heightCm) < 1
      );
      expect(dup).toBe(false);
    }
  });

  it('should_leave_redundant_codes_empty_when_every_box_is_used', () => {
    const audit = runBatchFleetAudit(orders, catalog, [fleet[0]], carrier);
    expect(audit.fleetOptimization.redundantBoxCodes).toEqual([]);
  });

  it('should_report_unused_boxes_as_redundant', () => {
    const audit = runBatchFleetAudit(orders, catalog, fleet, carrier);
    // Four items do not fit the small box, so only XL is ever used and S is redundant.
    expect(audit.fleetOptimization.redundantBoxCodes).toEqual(['S']);
  });
});

describe('rescue candidate', () => {
  it('should_not_offer_a_rescue_candidate_for_multi_box_orders', () => {
    const heavy = product({ id: 'h', sku: 'H', lengthCm: 18, widthCm: 18, heightCm: 18, weightKg: 6 });
    const res = packOrder({ items: [{ productId: 'h', quantity: 3 }], carrierId: carrier.id }, [heavy], [box({ maxWeightKg: 8 })], [carrier]);
    expect(res.optimized.boxes.length).toBeGreaterThan(1);
    expect(res.ppwrRescueCandidate).toBeUndefined();
  });
});
