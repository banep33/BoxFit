import { describe, expect, it } from 'vitest';
import {
  EPSILON,
  boxesIntersect,
  calculateBoxMetrics,
  calculateNaiveBaseline,
  calculateShippingCost,
  checkSupportAndFragility,
  checkWeightLimit,
  getAllowedRotations,
  isWithinBox,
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
  lengthCm: 10,
  widthCm: 10,
  heightCm: 10,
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
  weightKg: 1,
  fragile: false,
  uprightOnly: false,
  color: '#000000',
  ...over
});

const placed = (over: Partial<PlacedItem> = {}): PlacedItem => ({
  instanceId: 'i1',
  productId: 'p1',
  sku: 'P1',
  name: 'P1',
  color: '#000',
  fragile: false,
  uprightOnly: false,
  weightKg: 1,
  stepOrder: 1,
  x: 0,
  y: 0,
  z: 0,
  dx: 10,
  dy: 10,
  dz: 10,
  ...over
});

describe('calculateShippingCost boundaries', () => {
  it.each([
    [0.99, 4],
    [1.0, 4],
    [1.0001, 4],
    [1.01, 8],
    [5.0, 8],
    [10.0, 12]
  ])('should_pick_tier_price_when_billable_weight_is_%s', (kg, price) => {
    expect(calculateShippingCost(kg, carrier)).toBe(price);
  });

  it('should_add_ceil_of_excess_kg_times_rate_when_above_highest_tier', () => {
    expect(calculateShippingCost(10.2, carrier)).toBe(14);
    expect(calculateShippingCost(12, carrier)).toBe(16);
  });

  it('should_return_zero_when_carrier_has_no_tiers', () => {
    expect(calculateShippingCost(3, { ...carrier, tiers: [] })).toBe(0);
  });

  it.fails('BUG-UNSORTED-TIERS should_pick_cheapest_fitting_tier_when_tiers_are_unsorted', () => {
    const unsorted = { ...carrier, tiers: [...carrier.tiers].reverse() };
    expect(calculateShippingCost(0.5, unsorted)).toBe(4);
  });
});

describe('calculateBoxMetrics PPWR boundary (<= 50.0% empty)', () => {
  const b = box({ lengthCm: 10, widthCm: 10, heightCm: 10 });
  const itemWithVolume = (vol: number): PlacedItem => placed({ dx: vol / 100, dy: 10, dz: 10 });

  it('should_pass_when_empty_space_is_exactly_50_percent', () => {
    const m = calculateBoxMetrics(b, [itemWithVolume(500)], carrier);
    expect(m.emptySpacePct).toBe(50);
    expect(m.ppwrCompliant).toBe(true);
  });

  it('should_fail_when_empty_space_is_50_1_percent', () => {
    const m = calculateBoxMetrics(b, [itemWithVolume(499)], carrier);
    expect(m.emptySpacePct).toBe(50.1);
    expect(m.ppwrCompliant).toBe(false);
  });

  it('should_pass_when_empty_space_is_49_9_percent', () => {
    const m = calculateBoxMetrics(b, [itemWithVolume(501)], carrier);
    expect(m.emptySpacePct).toBe(49.9);
    expect(m.ppwrCompliant).toBe(true);
  });

  it('should_use_max_of_actual_and_dim_weight_when_billing', () => {
    const big = box({ lengthCm: 50, widthCm: 50, heightCm: 40, cardboardWeightKg: 0.5 });
    const m = calculateBoxMetrics(big, [placed({ weightKg: 1 })], carrier);
    expect(m.dimWeightKg).toBe(20);
    expect(m.actualWeightKg).toBe(1.5);
    expect(m.billableWeightKg).toBe(20);
  });
});

describe('geometry boundaries', () => {
  it('should_accept_item_that_exactly_fills_box', () => {
    expect(isWithinBox(0, 0, 0, 10, 10, 10, box())).toBe(true);
  });

  it('should_reject_item_that_exceeds_box_by_more_than_epsilon', () => {
    expect(isWithinBox(0, 0, 0, 10.01, 10, 10, box())).toBe(false);
  });

  it('should_not_flag_touching_faces_as_intersection', () => {
    expect(boxesIntersect(0, 0, 0, 5, 5, 5, 5, 0, 0, 5, 5, 5)).toBe(false);
  });

  it('should_flag_overlap_deeper_than_epsilon', () => {
    expect(boxesIntersect(0, 0, 0, 5, 5, 5, 4.9, 0, 0, 5, 5, 5)).toBe(true);
  });

  it.each([
    [0.6, true],
    [0.61, false]
  ])('should_allow_fragile_on_fragile_only_when_weight_is_at_most_0_6_(%s)', (weight, allowed) => {
    const base = placed({ fragile: true });
    const top = product({ fragile: true, weightKg: weight, lengthCm: 10, widthCm: 10, heightCm: 2 });
    expect(checkSupportAndFragility(0, 10, 0, 10, 2, 10, top, [base])).toBe(allowed);
  });

  it('should_reject_light_non_fragile_item_on_fragile_item', () => {
    const base = placed({ fragile: true });
    const top = product({ fragile: false, weightKg: 0.1, lengthCm: 10, widthCm: 10, heightCm: 2 });
    expect(checkSupportAndFragility(0, 10, 0, 10, 2, 10, top, [base])).toBe(false);
  });

  it.each([
    [6.4, false],
    [6.5, true],
    [10, true]
  ])('should_require_65_percent_support_(overlap_width_%s_of_10)', (width, ok) => {
    const base = placed({ dx: width, dy: 5, dz: 10 });
    const top = product({ lengthCm: 10, widthCm: 10, heightCm: 2 });
    expect(checkSupportAndFragility(0, 5, 0, 10, 2, 10, top, [base])).toBe(ok);
  });

  it('should_allow_total_weight_exactly_at_limit_and_reject_above', () => {
    const b = box({ maxWeightKg: 10 });
    expect(checkWeightLimit(5, [placed({ weightKg: 5 })], b)).toBe(true);
    expect(checkWeightLimit(5.01, [placed({ weightKg: 5 })], b)).toBe(false);
  });

  it('should_give_two_rotations_for_upright_only_and_one_for_cube', () => {
    expect(getAllowedRotations(product({ uprightOnly: true, lengthCm: 3, widthCm: 4, heightCm: 9 }))).toHaveLength(2);
    expect(getAllowedRotations(product({ lengthCm: 5, widthCm: 5, heightCm: 5 }))).toHaveLength(1);
  });
});

describe('packSingleBox invariants', () => {
  function assertInvariants(b: BoxType, items: PlacedItem[]) {
    for (const it of items) {
      expect(isWithinBox(it.x, it.y, it.z, it.dx, it.dy, it.dz, b)).toBe(true);
    }
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i];
        const c = items[j];
        expect(boxesIntersect(a.x, a.y, a.z, a.dx, a.dy, a.dz, c.x, c.y, c.z, c.dx, c.dy, c.dz)).toBe(false);
      }
    }
    expect(items.reduce((s, it) => s + it.weightKg, 0)).toBeLessThanOrEqual(b.maxWeightKg + EPSILON);
  }

  it('should_keep_all_invariants_when_packing_many_small_cubes', () => {
    const b = box({ lengthCm: 20, widthCm: 20, heightCm: 20, maxWeightKg: 100 });
    const cube = product({ weightKg: 0.1 });
    const items = expandOrderItems([{ productId: 'p1', quantity: 40 }], new Map([['p1', cube]]));
    const { placedItems, unpackedItems } = packSingleBox(b, items);
    expect(placedItems.length + unpackedItems.length).toBe(40);
    assertInvariants(b, placedItems);
  });

  it('should_leave_item_unpacked_when_it_exceeds_every_dimension', () => {
    const giant = product({ lengthCm: 50, widthCm: 50, heightCm: 50 });
    const items = expandOrderItems([{ productId: 'p1', quantity: 1 }], new Map([['p1', giant]]));
    const { placedItems, unpackedItems } = packSingleBox(box(), items);
    expect(placedItems).toHaveLength(0);
    expect(unpackedItems).toHaveLength(1);
  });

  it('should_leave_items_unpacked_when_box_weight_limit_is_reached', () => {
    const b = box({ lengthCm: 30, widthCm: 30, heightCm: 30, maxWeightKg: 2 });
    const heavy = product({ weightKg: 1 });
    const items = expandOrderItems([{ productId: 'p1', quantity: 3 }], new Map([['p1', heavy]]));
    const { placedItems, unpackedItems } = packSingleBox(b, items);
    expect(placedItems).toHaveLength(2);
    expect(unpackedItems).toHaveLength(1);
  });

  it('should_keep_uprightOnly_item_height_on_y_axis_when_packed', () => {
    const tall = product({ uprightOnly: true, lengthCm: 4, widthCm: 6, heightCm: 9, weightKg: 0.5 });
    const items = expandOrderItems([{ productId: 'p1', quantity: 2 }], new Map([['p1', tall]]));
    const { placedItems } = packSingleBox(box({ lengthCm: 20, widthCm: 20, heightCm: 12 }), items);
    expect(placedItems.length).toBeGreaterThan(0);
    for (const it of placedItems) expect(it.dy).toBe(9);
  });

  it('should_place_non_fragile_before_fragile_so_fragile_is_never_underneath_heavy_items', () => {
    const heavy = product({ id: 'h', sku: 'H', weightKg: 3, lengthCm: 10, widthCm: 10, heightCm: 4 });
    const glass = product({ id: 'g', sku: 'G', weightKg: 0.2, fragile: true, lengthCm: 10, widthCm: 10, heightCm: 4 });
    const map = new Map([['h', heavy], ['g', glass]]);
    const items = expandOrderItems([{ productId: 'g', quantity: 1 }, { productId: 'h', quantity: 1 }], map);
    const { placedItems } = packSingleBox(box({ lengthCm: 10, widthCm: 10, heightCm: 10 }), items);
    const g = placedItems.find(p => p.sku === 'G')!;
    const h = placedItems.find(p => p.sku === 'H')!;
    expect(g.y).toBeGreaterThanOrEqual(h.y + h.dy - EPSILON);
  });
});

describe('packOrder behaviour', () => {
  const catalog = [product({ id: 'a', sku: 'A', weightKg: 0.5 }), product({ id: 'b', sku: 'B', weightKg: 0.5, lengthCm: 9, widthCm: 9, heightCm: 9 })];
  const boxes = [
    box({ id: 's', code: 'S', lengthCm: 10, widthCm: 10, heightCm: 10 }),
    box({ id: 'l', code: 'L', lengthCm: 30, widthCm: 30, heightCm: 30, boxCostEur: 2 })
  ];

  it('should_select_cheapest_box_when_several_fit', () => {
    const res = packOrder({ items: [{ productId: 'a', quantity: 1 }], carrierId: 'c1' }, catalog, boxes, [carrier]);
    expect(res.optimized.boxes[0].box.id).toBe('s');
  });

  it('should_split_into_multiple_boxes_when_single_box_cannot_hold_everything', () => {
    const res = packOrder({ items: [{ productId: 'b', quantity: 2 }], carrierId: 'c1' }, catalog, [boxes[0]], [carrier]);
    expect(res.optimized.boxes.length).toBe(2);
    expect(res.unpackedProductIds).toHaveLength(0);
  });

  it('should_report_unpacked_ids_when_no_box_can_hold_item', () => {
    const giant = product({ id: 'g', sku: 'G', lengthCm: 99, widthCm: 99, heightCm: 99 });
    const res = packOrder({ items: [{ productId: 'g', quantity: 1 }], carrierId: 'c1' }, [giant], boxes, [carrier]);
    expect(res.unpackedProductIds).toEqual(['g']);
    expect(res.optimized.boxes).toHaveLength(0);
    expect(res.optimized.ppwrCompliant).toBe(false);
  });

  it('should_ignore_inactive_boxes', () => {
    const res = packOrder(
      { items: [{ productId: 'a', quantity: 1 }], carrierId: 'c1' },
      catalog,
      [{ ...boxes[0], active: false }, boxes[1]],
      [carrier]
    );
    expect(res.optimized.boxes[0].box.id).toBe('l');
  });

  it('should_offer_rescue_box_when_catalog_boxes_violate_ppwr', () => {
    const res = packOrder({ items: [{ productId: 'a', quantity: 1 }], carrierId: 'c1' }, catalog, [boxes[1]], [carrier]);
    expect(res.optimized.ppwrCompliant).toBe(false);
    expect(res.ppwrRescueCandidate).toBeDefined();
  });

  it.fails('BUG-RESCUE-NOT-COMPLIANT should_offer_rescue_box_that_actually_passes_ppwr_for_small_items', () => {
    const res = packOrder({ items: [{ productId: 'a', quantity: 1 }], carrierId: 'c1' }, catalog, [boxes[1]], [carrier]);
    expect(res.ppwrRescueCandidate!.emptySpacePct).toBeLessThanOrEqual(50);
  });

  it('should_produce_identical_placements_when_same_order_is_packed_twice', () => {
    const run = () =>
      packOrder({ items: [{ productId: 'a', quantity: 3 }, { productId: 'b', quantity: 2 }], carrierId: 'c1' }, catalog, boxes, [carrier])
        .optimized.boxes.map(bx => bx.items.map(i => [i.sku, i.x, i.y, i.z, i.dx, i.dy, i.dz]));
    expect(run()).toEqual(run());
  });

  it.fails('BUG-RANDOM-INSTANCEID should_produce_identical_instance_ids_when_same_order_is_packed_twice', () => {
    const run = () =>
      packOrder({ items: [{ productId: 'a', quantity: 3 }], carrierId: 'c1' }, catalog, boxes, [carrier])
        .optimized.boxes.flatMap(bx => bx.items.map(i => i.instanceId));
    expect(run()).toEqual(run());
  });

  it.fails('BUG-EMPTY-ORDER should_not_return_a_box_when_every_productId_is_unknown', () => {
    const res = packOrder({ items: [{ productId: 'ghost', quantity: 1 }], carrierId: 'c1' }, catalog, boxes, [carrier]);
    expect(res.optimized.boxes).toHaveLength(0);
  });
});

describe('naive baseline', () => {
  it('should_return_fallback_box_when_no_active_boxes', () => {
    const res = calculateNaiveBaseline([product()], [], carrier);
    expect(res.box.id).toBe('fallback');
    expect(res.boxCount).toBe(1);
  });

  it.fails('BUG-NAIVE-MULTIBOX should_report_box_count_equal_to_optimised_boxes_for_multibox_orders', () => {
    const items = [product({ lengthCm: 9, widthCm: 9, heightCm: 9 }), product({ id: 'p2', lengthCm: 9, widthCm: 9, heightCm: 9 })];
    const res = calculateNaiveBaseline(items, [box()], carrier);
    expect(res.boxCount).toBeGreaterThan(1);
  });
});

describe('runBatchFleetAudit', () => {
  const catalog = [product({ id: 'a', sku: 'A' })];
  const boxes = [box({ lengthCm: 30, widthCm: 30, heightCm: 30 })];

  it('should_handle_empty_order_list_without_throwing', () => {
    const res = runBatchFleetAudit([], catalog, boxes, carrier);
    expect(res).toBeDefined();
  });

  it('should_scale_monthly_projection_with_volume_target', () => {
    const orders = [{ orderId: 'O1', items: [{ productId: 'a', quantity: 1 }] }];
    const small = runBatchFleetAudit(orders, catalog, boxes, carrier, { monthlyVolumeTarget: 100 });
    const large = runBatchFleetAudit(orders, catalog, boxes, carrier, { monthlyVolumeTarget: 1000 });
    expect(JSON.stringify(large)).not.toEqual(JSON.stringify(small));
  });

  it.fails('BUG-FAKE-CARDBOARD should_report_zero_cardboard_saving_when_naive_and_optimised_use_same_box', () => {
    const orders = [{ orderId: 'O1', items: [{ productId: 'a', quantity: 1 }] }];
    const res = runBatchFleetAudit(orders, catalog, boxes, carrier);
    expect(res.currentCatalogSummary.cardboardSavedKg).toBe(0);
  });
});
