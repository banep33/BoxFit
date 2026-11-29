import { BoxType, PlacedItem, Product } from '@boxfit/shared';

export const EPSILON = 1e-4;

export interface Rotation3D {
  dx: number;
  dy: number;
  dz: number;
}

/**
 * Returns allowed rotations for an item.
 * If uprightOnly: only 2 rotations around Y-axis (keeping heightCm along Y).
 * If uprightOnly is false: all 6 permutations.
 * Triplet duplicates are filtered out.
 */
export function getAllowedRotations(product: Product): Rotation3D[] {
  const l = product.lengthCm;
  const h = product.heightCm;
  const w = product.widthCm;

  if (product.uprightOnly) {
    const list: Rotation3D[] = [
      { dx: l, dy: h, dz: w },
      { dx: w, dy: h, dz: l }
    ];
    return deduplicateRotations(list);
  }

  const list: Rotation3D[] = [
    { dx: l, dy: h, dz: w },
    { dx: l, dy: w, dz: h },
    { dx: h, dy: l, dz: w },
    { dx: h, dy: w, dz: l },
    { dx: w, dy: l, dz: h },
    { dx: w, dy: h, dz: l }
  ];
  return deduplicateRotations(list);
}

function deduplicateRotations(rotations: Rotation3D[]): Rotation3D[] {
  const result: Rotation3D[] = [];
  for (const rot of rotations) {
    const exists = result.some(
      r =>
        Math.abs(r.dx - rot.dx) < EPSILON &&
        Math.abs(r.dy - rot.dy) < EPSILON &&
        Math.abs(r.dz - rot.dz) < EPSILON
    );
    if (!exists) {
      result.push(rot);
    }
  }
  return result;
}

/**
 * Checks if candidate is within box boundaries.
 */
export function isWithinBox(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  box: BoxType
): boolean {
  if (x < -EPSILON || y < -EPSILON || z < -EPSILON) return false;
  if (x + dx > box.lengthCm + EPSILON) return false;
  if (y + dy > box.heightCm + EPSILON) return false;
  if (z + dz > box.widthCm + EPSILON) return false;
  return true;
}

/**
 * Tests Axis-Aligned Bounding Box (AABB) intersection between two 3D boxes.
 */
export function boxesIntersect(
  x1: number, y1: number, z1: number, dx1: number, dy1: number, dz1: number,
  x2: number, y2: number, z2: number, dx2: number, dy2: number, dz2: number
): boolean {
  return (
    x1 < x2 + dx2 - EPSILON &&
    x1 + dx1 > x2 + EPSILON &&
    y1 < y2 + dy2 - EPSILON &&
    y1 + dy1 > y2 + EPSILON &&
    z1 < z2 + dz2 - EPSILON &&
    z1 + dz1 > z2 + EPSILON
  );
}

/**
 * Checks if candidate position overlaps with any already placed items.
 */
export function hasOverlapWithItems(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  placedItems: PlacedItem[]
): boolean {
  for (const item of placedItems) {
    if (boxesIntersect(x, y, z, dx, dy, dz, item.x, item.y, item.z, item.dx, item.dy, item.dz)) {
      return true;
    }
  }
  return false;
}

/**
 * Verifies gravitational support and fragility constraints.
 * - At y=0: 100% floor support, valid.
 * - At y > 0: At least 65% of bottom base area must rest on top surfaces of items directly underneath.
 * - Fragile protection: If any supporting item is fragile, the new item cannot rest on it
 *   unless the new item itself is fragile AND weight <= 0.6 kg.
 */
export function checkSupportAndFragility(
  x: number,
  y: number,
  z: number,
  dx: number,
  dy: number,
  dz: number,
  candidateProduct: Product,
  placedItems: PlacedItem[]
): boolean {
  if (y <= EPSILON) {
    return true; // Directly on the bottom floor of the box
  }

  const baseArea = dx * dz;
  if (baseArea <= EPSILON) return false;

  let supportedArea = 0;

  for (const item of placedItems) {
    const itemTop = item.y + item.dy;
    // Check if item's top surface aligns with candidate's bottom
    if (Math.abs(itemTop - y) <= EPSILON) {
      // Calculate 2D intersection on XZ plane
      const ox = Math.max(0, Math.min(x + dx, item.x + item.dx) - Math.max(x, item.x));
      const oz = Math.max(0, Math.min(z + dz, item.z + item.dz) - Math.max(z, item.z));
      const contactArea = ox * oz;

      if (contactArea > EPSILON) {
        if (item.maxLoadAboveKg !== undefined) {
          // Explicit crush limit: total weight resting directly on the supporter must stay within it.
          if (loadRestingOn(item, placedItems) + candidateProduct.weightKg > item.maxLoadAboveKg + EPSILON) {
            return false;
          }
        } else if (item.fragile) {
          // Legacy rule: a fragile supporter only carries another fragile item up to 0.6 kg.
          if (!candidateProduct.fragile || candidateProduct.weightKg > 0.6) {
            return false;
          }
        }
        supportedArea += contactArea;
      }
    }
  }

  const supportRatio = supportedArea / baseArea;
  return supportRatio >= 0.65 - EPSILON;
}

/** Total weight of placed items resting directly on top of `supporter`. */
function loadRestingOn(supporter: PlacedItem, placedItems: PlacedItem[]): number {
  const top = supporter.y + supporter.dy;
  let load = 0;
  for (const other of placedItems) {
    if (other === supporter || Math.abs(other.y - top) > EPSILON) continue;
    const ox = Math.min(supporter.x + supporter.dx, other.x + other.dx) - Math.max(supporter.x, other.x);
    const oz = Math.min(supporter.z + supporter.dz, other.z + other.dz) - Math.max(supporter.z, other.z);
    if (ox > EPSILON && oz > EPSILON) load += other.weightKg;
  }
  return load;
}

/** True when two compatibility groups must never share a carton. */
export function groupsConflict(a: string | undefined, b: string | undefined): boolean {
  const pair = new Set([a ?? 'standard', b ?? 'standard']);
  return pair.has('chemical') && pair.has('food');
}

export interface DiagonalFit {
  angleRad: number;
  extentX: number;
  extentZ: number;
}

const DIAGONAL_STEP_DEG = 5;

/**
 * Smallest axis-aligned footprint of an a×b rectangle rotated by θ inside a length×width floor, or null.
 * Fit conditions: a·cosθ + b·sinθ ≤ length and a·sinθ + b·cosθ ≤ width.
 */
export function findDiagonalFit(a: number, b: number, length: number, width: number): DiagonalFit | null {
  let best: DiagonalFit | null = null;
  for (let deg = DIAGONAL_STEP_DEG; deg < 90; deg += DIAGONAL_STEP_DEG) {
    const theta = (deg * Math.PI) / 180;
    const extentX = a * Math.cos(theta) + b * Math.sin(theta);
    const extentZ = a * Math.sin(theta) + b * Math.cos(theta);
    if (extentX > length + EPSILON || extentZ > width + EPSILON) continue;
    if (!best || extentX * extentZ < best.extentX * best.extentZ) {
      best = { angleRad: theta, extentX, extentZ };
    }
  }
  return best;
}

/**
 * Checks if total weight of placed items plus candidate exceeds box weight capacity.
 */
export function checkWeightLimit(
  candidateWeightKg: number,
  placedItems: PlacedItem[],
  box: BoxType
): boolean {
  const currentTotal = placedItems.reduce((acc, it) => acc + it.weightKg, 0);
  return currentTotal + candidateWeightKg <= box.maxWeightKg + EPSILON;
}

/**
 * Checks if a point is strictly inside any placed item.
 */
export function isPointInsideAnyItem(
  px: number,
  py: number,
  pz: number,
  placedItems: PlacedItem[]
): boolean {
  for (const item of placedItems) {
    if (
      px >= item.x - EPSILON &&
      px < item.x + item.dx - EPSILON &&
      py >= item.y - EPSILON &&
      py < item.y + item.dy - EPSILON &&
      pz >= item.z - EPSILON &&
      pz < item.z + item.dz - EPSILON
    ) {
      return true;
    }
  }
  return false;
}
