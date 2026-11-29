import {
  BoxType,
  CarrierTariff,
  OrderItemInput,
  PackedBoxResult,
  PackRequest,
  PackResponse,
  PlacedItem,
  PpwrRescueCandidate,
  Product
} from '@boxfit/shared';
import {
  checkSupportAndFragility,
  checkWeightLimit,
  EPSILON,
  findDiagonalFit,
  getAllowedRotations,
  groupsConflict,
  hasOverlapWithItems,
  isPointInsideAnyItem,
  isWithinBox
} from './geometry.js';
import { calculateBoxMetrics } from './costCalculator.js';
import { calculateNaiveBaseline } from './naiveBaseline.js';

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface ExpandedItem {
  instanceId: string;
  product: Product;
}

/**
 * Expands OrderItemInput list into individual product instances.
 */
export function expandOrderItems(
  items: OrderItemInput[],
  productMap: Map<string, Product>
): ExpandedItem[] {
  const expanded: ExpandedItem[] = [];
  const unitsPerSku = new Map<string, number>();
  for (const item of items) {
    const prod = productMap.get(item.productId);
    if (!prod) continue;
    for (let q = 0; q < item.quantity; q++) {
      const unitNumber = (unitsPerSku.get(prod.sku) ?? 0) + 1;
      unitsPerSku.set(prod.sku, unitNumber);
      expanded.push({ instanceId: `${prod.sku}-${unitNumber}`, product: prod });
    }
  }

  // Deterministic sorting before packing:
  // 1. Non-fragile first (heavy/rigid bottom layer)
  // 2. Weight DESC
  // 3. Volume DESC
  // 4. Tie-break: SKU ASC, instanceId ASC
  expanded.sort((a, b) => {
    if (a.product.fragile !== b.product.fragile) {
      return a.product.fragile ? 1 : -1;
    }
    if (Math.abs(b.product.weightKg - a.product.weightKg) > EPSILON) {
      return b.product.weightKg - a.product.weightKg;
    }
    const volA = a.product.lengthCm * a.product.heightCm * a.product.widthCm;
    const volB = b.product.lengthCm * b.product.heightCm * b.product.widthCm;
    if (Math.abs(volB - volA) > EPSILON) {
      return volB - volA;
    }
    return a.product.sku.localeCompare(b.product.sku);
  });

  return expanded;
}

/**
 * Extreme-Point 3D single box packer.
 * Returns placed items and any items that could not fit.
 */
export interface SingleBoxPacking {
  placedItems: PlacedItem[];
  unpackedItems: ExpandedItem[];
  /** Container as actually shipped. Differs from the catalog box for flexible mailers. */
  effectiveBox: BoxType;
}

const MAILER_THICKNESS_STEP_CM = 0.5;
const COMPRESSED_DIMENSION_RATIO = 0.7;

/** Packs into a rigid carton or a flexible poly mailer, depending on the container type. */
export function packSingleBox(box: BoxType, itemsToPack: ExpandedItem[]): SingleBoxPacking {
  if (box.containerType === 'mailer') return packMailer(box, itemsToPack);
  return { ...packRigid(box, itemsToPack), effectiveBox: box };
}

/**
 * A mailer conforms to its contents: a stack of thickness H leaves an effective floor of (L - H) × (W - H).
 * The thinnest stack that holds every item wins. Fragile and upright-only goods never go into a mailer.
 */
function packMailer(box: BoxType, itemsToPack: ExpandedItem[]): SingleBoxPacking {
  const refuse = (): SingleBoxPacking => ({ placedItems: [], unpackedItems: itemsToPack, effectiveBox: box });
  if (itemsToPack.length === 0) return refuse();
  if (itemsToPack.some(it => it.product.fragile || it.product.uprightOnly)) return refuse();

  const maxThickness = box.maxThicknessCm ?? box.heightCm;
  const squashed = itemsToPack.map(it => ({
    instanceId: it.instanceId,
    product: it.product.compressible ? compressProduct(it.product) : it.product
  }));

  for (let stack = MAILER_THICKNESS_STEP_CM; stack <= maxThickness + EPSILON; stack += MAILER_THICKNESS_STEP_CM) {
    const floorLength = box.lengthCm - stack;
    const floorWidth = box.widthCm - stack;
    if (floorLength <= 0 || floorWidth <= 0) break;
    const virtual: BoxType = { ...box, containerType: 'box', lengthCm: floorLength, widthCm: floorWidth, heightCm: stack };
    const attempt = packRigid(virtual, squashed);
    if (attempt.unpackedItems.length === 0) {
      const thickness = Math.max(stack, ...attempt.placedItems.map(it => it.y + it.dy));
      return {
        placedItems: attempt.placedItems,
        unpackedItems: [],
        effectiveBox: { ...box, heightCm: Number(thickness.toFixed(2)) }
      };
    }
  }
  return refuse();
}

/** Soft goods give way: their thinnest dimension shrinks while stacked in a mailer. */
function compressProduct(product: Product): Product {
  const dims = [product.lengthCm, product.widthCm, product.heightCm];
  const thinnest = Math.min(...dims);
  const squash = (value: number): number => (value === thinnest ? value * COMPRESSED_DIMENSION_RATIO : value);
  return { ...product, lengthCm: squash(product.lengthCm), widthCm: squash(product.widthCm), heightCm: squash(product.heightCm) };
}

function tryDiagonalPlacement(
  box: BoxType,
  product: Product,
  candidatePoints: Point3D[],
  placedItems: PlacedItem[]
): { point: Point3D; a: number; b: number; height: number; angleRad: number; extentX: number; extentZ: number } | null {
  let best: { point: Point3D; a: number; b: number; height: number; angleRad: number; extentX: number; extentZ: number } | null = null;
  for (const pt of candidatePoints) {
    if (pt.y > EPSILON) continue; // Diagonal items only rest on the floor so the AABB is a safe support proxy.
    for (const rot of getAllowedRotations(product)) {
      const fit = findDiagonalFit(rot.dx, rot.dz, box.lengthCm - pt.x, box.widthCm - pt.z);
      if (!fit || rot.dy > box.heightCm + EPSILON) continue;
      if (!checkWeightLimit(product.weightKg, placedItems, box)) continue;
      if (hasOverlapWithItems(pt.x, pt.y, pt.z, fit.extentX, rot.dy, fit.extentZ, placedItems)) continue;
      const area = fit.extentX * fit.extentZ;
      if (!best || area < best.extentX * best.extentZ) {
        best = { point: pt, a: rot.dx, b: rot.dz, height: rot.dy, ...fit };
      }
    }
  }
  return best;
}

function packRigid(
  box: BoxType,
  itemsToPack: ExpandedItem[]
): { placedItems: PlacedItem[]; unpackedItems: ExpandedItem[] } {
  const placedItems: PlacedItem[] = [];
  const unpackedItems: ExpandedItem[] = [];

  let candidatePoints: Point3D[] = [{ x: 0, y: 0, z: 0 }];

  for (const item of itemsToPack) {
    const product = item.product;
    const rotations = getAllowedRotations(product);

    let bestScore = Number.POSITIVE_INFINITY;
    let bestPlacement: { point: Point3D; rotation: { dx: number; dy: number; dz: number } } | null = null;

    // Evaluate all valid candidate points and rotations
    for (const pt of candidatePoints) {
      for (const rot of rotations) {
        // 1. Boundary check
        if (!isWithinBox(pt.x, pt.y, pt.z, rot.dx, rot.dy, rot.dz, box)) {
          continue;
        }

        // 2. Weight capacity check
        if (!checkWeightLimit(product.weightKg, placedItems, box)) {
          continue;
        }

        // 3. AABB overlap check
        if (hasOverlapWithItems(pt.x, pt.y, pt.z, rot.dx, rot.dy, rot.dz, placedItems)) {
          continue;
        }

        // 4. Gravity support and fragility check
        if (!checkSupportAndFragility(pt.x, pt.y, pt.z, rot.dx, rot.dy, rot.dz, product, placedItems)) {
          continue;
        }

        // Calculate placement score:
        // score = y * 1000 + (boundingBoxVolumeAfterPlacement) * 0.01 + x * 2 + z
        let maxBx = pt.x + rot.dx;
        let maxBy = pt.y + rot.dy;
        let maxBz = pt.z + rot.dz;
        for (const pi of placedItems) {
          if (pi.x + pi.dx > maxBx) maxBx = pi.x + pi.dx;
          if (pi.y + pi.dy > maxBy) maxBy = pi.y + pi.dy;
          if (pi.z + pi.dz > maxBz) maxBz = pi.z + pi.dz;
        }
        const bbVolume = maxBx * maxBy * maxBz;
        const score = pt.y * 1000 + bbVolume * 0.01 + pt.x * 2 + pt.z;

        if (score < bestScore) {
          bestScore = score;
          bestPlacement = { point: pt, rotation: rot };
        }
      }
    }

    let diagonal: ReturnType<typeof tryDiagonalPlacement> = null;
    if (!bestPlacement) diagonal = tryDiagonalPlacement(box, product, candidatePoints, placedItems);

    if (bestPlacement || diagonal) {
      const rotation = bestPlacement
        ? bestPlacement.rotation
        : { dx: diagonal!.extentX, dy: diagonal!.height, dz: diagonal!.extentZ };
      const point = bestPlacement ? bestPlacement.point : diagonal!.point;
      const placed: PlacedItem = {
        instanceId: item.instanceId,
        productId: product.id,
        sku: product.sku,
        name: product.name,
        color: product.color,
        fragile: product.fragile,
        uprightOnly: product.uprightOnly,
        weightKg: product.weightKg,
        stepOrder: 0, // Assigned after sorting
        x: Number(point.x.toFixed(2)),
        y: Number(point.y.toFixed(2)),
        z: Number(point.z.toFixed(2)),
        dx: Number(rotation.dx.toFixed(2)),
        dy: Number(rotation.dy.toFixed(2)),
        dz: Number(rotation.dz.toFixed(2)),
        ...(product.maxLoadAboveKg !== undefined ? { maxLoadAboveKg: product.maxLoadAboveKg } : {}),
        ...(diagonal
          ? {
              rotationYRad: Number(diagonal.angleRad.toFixed(4)),
              bodyDx: Number(diagonal.a.toFixed(2)),
              bodyDz: Number(diagonal.b.toFixed(2))
            }
          : {})
      };
      placedItems.push(placed);

      // Add new candidate points generated by this placement
      const newPoints: Point3D[] = [
        { x: placed.x + placed.dx, y: placed.y, z: placed.z },
        { x: placed.x, y: placed.y, z: placed.z + placed.dz },
        { x: placed.x, y: placed.y + placed.dy, z: placed.z }
      ];

      // Downward projections: drop py to highest supporting item surface or box floor
      for (const p of [
        { x: placed.x + placed.dx, z: placed.z },
        { x: placed.x, z: placed.z + placed.dz }
      ]) {
        let maxFloor = 0;
        for (const pi of placedItems) {
          if (
            p.x >= pi.x - EPSILON &&
            p.x < pi.x + pi.dx - EPSILON &&
            p.z >= pi.z - EPSILON &&
            p.z < pi.z + pi.dz - EPSILON
          ) {
            const topY = pi.y + pi.dy;
            if (topY > maxFloor) maxFloor = topY;
          }
        }
        if (maxFloor < placed.y) {
          newPoints.push({ x: p.x, y: maxFloor, z: p.z });
        }
      }

      // Merge and filter candidate points
      candidatePoints.push(...newPoints);
      candidatePoints = filterAndDeduplicatePoints(candidatePoints, placedItems, box);
    } else {
      unpackedItems.push(item);
    }
  }

  // Assign stepOrder sorted bottom-up (Y ASC, then Z ASC, then X ASC)
  placedItems.sort((a, b) => {
    if (Math.abs(a.y - b.y) > EPSILON) return a.y - b.y;
    if (Math.abs(a.z - b.z) > EPSILON) return a.z - b.z;
    return a.x - b.x;
  });

  placedItems.forEach((it, idx) => {
    it.stepOrder = idx + 1;
  });

  return { placedItems, unpackedItems };
}

function filterAndDeduplicatePoints(
  points: Point3D[],
  placedItems: PlacedItem[],
  box: BoxType
): Point3D[] {
  const result: Point3D[] = [];

  for (const pt of points) {
    // Within box check
    if (
      pt.x < -EPSILON ||
      pt.y < -EPSILON ||
      pt.z < -EPSILON ||
      pt.x >= box.lengthCm - EPSILON ||
      pt.y >= box.heightCm - EPSILON ||
      pt.z >= box.widthCm - EPSILON
    ) {
      continue;
    }

    // Inside any placed item check
    if (isPointInsideAnyItem(pt.x, pt.y, pt.z, placedItems)) {
      continue;
    }

    // Deduplication check
    const exists = result.some(
      r =>
        Math.abs(r.x - pt.x) < EPSILON &&
        Math.abs(r.y - pt.y) < EPSILON &&
        Math.abs(r.z - pt.z) < EPSILON
    );
    if (!exists) {
      result.push(pt);
    }
  }

  // Sort candidate points: lowest Y first, then Z, then X
  result.sort((a, b) => {
    if (Math.abs(a.y - b.y) > EPSILON) return a.y - b.y;
    if (Math.abs(a.z - b.z) > EPSILON) return a.z - b.z;
    return a.x - b.x;
  });

  return result;
}

/** Splits items so that no two incompatible compatibility groups share a partition. */
function partitionByCompatibility(items: ExpandedItem[]): ExpandedItem[][] {
  if (items.length === 0) return [items];
  const hasConflict = items.some(a => items.some(b => groupsConflict(a.product.compatibilityGroup, b.product.compatibilityGroup)));
  if (!hasConflict) return [items];
  const food = items.filter(it => it.product.compatibilityGroup === 'food');
  const rest = items.filter(it => it.product.compatibilityGroup !== 'food');
  return [rest, food].filter(group => group.length > 0);
}

/** True when `a` is no bigger, no more expensive to bill and no emptier than `b`, and strictly better in at least one of them. */
function isPhysicallyBetter(a: PackedBoxResult, b: PackedBoxResult): boolean {
  const noWorse =
    a.boxVolumeCm3 <= b.boxVolumeCm3 && a.billableWeightKg <= b.billableWeightKg && a.emptySpacePct <= b.emptySpacePct;
  const better =
    a.boxVolumeCm3 < b.boxVolumeCm3 || a.billableWeightKg < b.billableWeightKg || a.emptySpacePct < b.emptySpacePct;
  return noWorse && better;
}

/** Single-box attempt across the catalog, then greedy multi-box split, for one compatible set of items. */
function packPartition(
  items: ExpandedItem[],
  activeBoxes: BoxType[],
  carrier: CarrierTariff
): { boxes: PackedBoxResult[]; unpackedProductIds: string[] } {
  const singleBoxCandidates: PackedBoxResult[] = [];
  const singleBoxPool = items.length > 0 ? activeBoxes : [];
  for (const box of singleBoxPool) {
    const { placedItems, unpackedItems, effectiveBox } = packSingleBox(box, items);
    if (unpackedItems.length === 0 && placedItems.length === items.length) {
      singleBoxCandidates.push(calculateBoxMetrics(effectiveBox, placedItems, carrier));
    }
  }

  if (singleBoxCandidates.length > 0) {
    // A carton that is larger, heavier to bill and emptier than another one that also fits is never a sensible pick,
    // however cheap its price is (that would be a catalog pricing anomaly), so only physically undominated cartons compete.
    const undominated = singleBoxCandidates.filter(c => !singleBoxCandidates.some(d => d !== c && isPhysicallyBetter(d, c)));
    if (undominated.length > 0) singleBoxCandidates.splice(0, singleBoxCandidates.length, ...undominated);
    // Prefer EU PPWR compliant boxes, then lowest total cost (tie-breaker: lower empty space %)
    singleBoxCandidates.sort((a, b) => {
      if (a.ppwrCompliant !== b.ppwrCompliant) return a.ppwrCompliant ? -1 : 1;
      if (Math.abs(a.totalCostEur - b.totalCostEur) > EPSILON) return a.totalCostEur - b.totalCostEur;
      return a.emptySpacePct - b.emptySpacePct;
    });
    return { boxes: [singleBoxCandidates[0]], unpackedProductIds: [] };
  }

  const boxes: PackedBoxResult[] = [];
  const unpackedProductIds: string[] = [];
  let remainingItems = [...items];

  while (remainingItems.length > 0) {
    let best: (SingleBoxPacking & { score: number; metrics: PackedBoxResult }) | null = null;

    for (const box of activeBoxes) {
      const packing = packSingleBox(box, remainingItems);
      if (packing.placedItems.length === 0) continue;

      const packedVolume = packing.placedItems.reduce((acc, it) => acc + (it.bodyDx ?? it.dx) * it.dy * (it.bodyDz ?? it.dz), 0);
      const metrics = calculateBoxMetrics(packing.effectiveBox, packing.placedItems, carrier);
      // Prefer packing more items, then lower cost per packed volume
      const score = -packing.placedItems.length * 1000000 + metrics.totalCostEur / (packedVolume || 1);
      if (!best || score < best.score) best = { ...packing, score, metrics };
    }

    if (!best) {
      for (const item of remainingItems) unpackedProductIds.push(item.product.id);
      break;
    }
    boxes.push(best.metrics);
    remainingItems = best.unpackedItems;
  }
  return { boxes, unpackedProductIds };
}

/**
 * Main 3D packing solver with cost-aware box selection and multi-box fallback.
 */
export function packOrder(
  request: PackRequest,
  catalogProducts: Product[],
  catalogBoxes: BoxType[],
  catalogCarriers: CarrierTariff[]
): PackResponse {
  const startTime = performance.now();

  const productMap = new Map<string, Product>();
  for (const p of catalogProducts) {
    productMap.set(p.id, p);
  }

  const carrier =
    catalogCarriers.find(c => c.id === request.carrierId) || catalogCarriers[0];

  const activeBoxes = catalogBoxes
    .filter(b => b.active)
    .filter(b => !request.allowedBoxIds || request.allowedBoxIds.includes(b.id));

  const expandedItems = expandOrderItems(request.items, productMap);

  // Incompatible hazard groups (e.g. chemical + food) are packed into separate cartons.
  const partitions = partitionByCompatibility(expandedItems);
  const packedBoxes: PackedBoxResult[] = [];
  const unpackedProductIds: string[] = [];
  for (const partition of partitions) {
    const result = packPartition(partition, activeBoxes, carrier);
    packedBoxes.push(...result.boxes);
    unpackedProductIds.push(...result.unpackedProductIds);
  }

  // Aggregate optimized metrics
  const totalCostEur = Number(
    packedBoxes.reduce((acc, b) => acc + b.totalCostEur, 0).toFixed(2)
  );
  const totalShippingEur = Number(
    packedBoxes.reduce((acc, b) => acc + b.shippingCostEur, 0).toFixed(2)
  );
  const totalBoxCostEur = Number(
    packedBoxes.reduce((acc, b) => acc + b.box.boxCostEur, 0).toFixed(2)
  );
  const totalCardboardKg = Number(
    packedBoxes.reduce((acc, b) => acc + b.box.cardboardWeightKg, 0).toFixed(2)
  );
  const avgEmptySpacePct = packedBoxes.length > 0
    ? Number(
        (
          packedBoxes.reduce((acc, b) => acc + b.emptySpacePct, 0) /
          packedBoxes.length
        ).toFixed(1)
      )
    : 100;

  const ppwrCompliant = packedBoxes.length > 0 && packedBoxes.every(b => b.ppwrCompliant);

  // Baseline comparison
  const naiveBaseline = calculateNaiveBaseline(
    expandedItems.map(it => it.product),
    activeBoxes.filter(b => b.containerType !== 'mailer'),
    carrier,
    packedBoxes[0]
  );

  const eurPerOrder = Number(
    Math.max(0, naiveBaseline.totalCostEur - totalCostEur).toFixed(2)
  );
  const pctSaved = naiveBaseline.totalCostEur > 0
    ? Number(((eurPerOrder / naiveBaseline.totalCostEur) * 100).toFixed(1))
    : 0;
  const cardboardSavedKg = Number(
    Math.max(0, naiveBaseline.cardboardWeightKg - totalCardboardKg).toFixed(2)
  );
  const voidSpaceReducedPct = Number(
    Math.max(0, naiveBaseline.emptySpacePct - avgEmptySpacePct).toFixed(1)
  );

  const computeTimeMs = Number((performance.now() - startTime).toFixed(1));

  let ppwrRescueCandidate: PpwrRescueCandidate | undefined = undefined;

  if (!ppwrCompliant && packedBoxes.length === 1) {
    ppwrRescueCandidate = buildPpwrRescueCandidate(
      packedBoxes[0].items,
      expandedItems.reduce((acc, it) => acc + it.product.weightKg, 0),
      carrier,
      totalCostEur,
      avgEmptySpacePct
    );
  }

  return {
    carrier,
    optimized: {
      boxes: packedBoxes,
      totalCostEur,
      totalShippingEur,
      totalBoxCostEur,
      totalCardboardKg,
      avgEmptySpacePct,
      ppwrCompliant
    },
    naiveBaseline,
    savings: {
      eurPerOrder,
      pctSaved,
      cardboardSavedKg,
      voidSpaceReducedPct
    },
    unpackedProductIds,
    computeTimeMs,
    ppwrRescueCandidate
  };
}

const RESCUE_BUFFERS_CM = [1.5, 1, 0.5, 0];
const RESCUE_MIN_SIDE_CM = 4;
const CARDBOARD_EUR_PER_CM2 = 0.000215;
const CARDBOARD_KG_PER_CM2 = 0.000082;
const MIN_BOX_COST_EUR = 0.35;
const MIN_CARDBOARD_KG = 0.12;
const MIN_RESCUE_MAX_WEIGHT_KG = 10;
const RESCUE_WEIGHT_MARGIN = 1.5;

/**
 * Suggests a tailored box around the packed items. The suggestion is only returned when the
 * tailored box really satisfies EU PPWR (void <= 50%), so the rationale never overstates the result.
 */
function buildPpwrRescueCandidate(
  placed: PlacedItem[],
  itemsWeightKg: number,
  carrier: CarrierTariff,
  currentTotalCostEur: number,
  currentEmptySpacePct: number
): PpwrRescueCandidate | undefined {
  if (placed.length === 0) return undefined;

  const extentX = Math.max(...placed.map(it => it.x + it.dx));
  const extentY = Math.max(...placed.map(it => it.y + it.dy));
  const extentZ = Math.max(...placed.map(it => it.z + it.dz));

  for (const buffer of RESCUE_BUFFERS_CM) {
    const length = Math.max(RESCUE_MIN_SIDE_CM, Math.ceil(extentX + buffer));
    const height = Math.max(RESCUE_MIN_SIDE_CM, Math.ceil(extentY + buffer));
    const width = Math.max(RESCUE_MIN_SIDE_CM, Math.ceil(extentZ + buffer));

    const surfaceAreaCm2 = 2 * (length * width + length * height + width * height);
    const suggestedBox: BoxType = {
      id: `box-rescue-${length}x${width}x${height}`,
      code: `BOX-${length}X${width}X${height}`,
      name: `Box Tailored ${length}×${width}×${height} cm`,
      lengthCm: length,
      widthCm: width,
      heightCm: height,
      maxWeightKg: Math.max(MIN_RESCUE_MAX_WEIGHT_KG, Math.ceil(itemsWeightKg * RESCUE_WEIGHT_MARGIN)),
      boxCostEur: Number(Math.max(MIN_BOX_COST_EUR, surfaceAreaCm2 * CARDBOARD_EUR_PER_CM2).toFixed(2)),
      cardboardWeightKg: Number(Math.max(MIN_CARDBOARD_KG, surfaceAreaCm2 * CARDBOARD_KG_PER_CM2).toFixed(2)),
      active: true
    };

    const metrics = calculateBoxMetrics(suggestedBox, placed, carrier);
    if (!metrics.ppwrCompliant) continue;

    return {
      suggestedBox,
      emptySpacePct: metrics.emptySpacePct,
      projectedTotalCostEur: metrics.totalCostEur,
      projectedSavingsEur: Number(Math.max(0, currentTotalCostEur - metrics.totalCostEur).toFixed(2)),
      rationale: `Current catalog boxes leave ${currentEmptySpacePct}% empty space. Custom dimension ${length}×${width}×${height} cm brings void space down to ${metrics.emptySpacePct}% (PASSES EU PPWR ≤50%).`
    };
  }
  return undefined;
}
