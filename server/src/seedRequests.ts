import { packOrder, runBatchFleetAudit } from '@boxfit/engine';
import { BoxType } from '@boxfit/shared';
import { REAL_ORDERS } from './realData.js';
import { SEED_BOXES, SEED_CARRIERS, SEED_PRODUCTS } from './seedData.js';
import { ProcurementLog } from './storage/repository.js';

export const SEED_REQUEST_PREFIX = 'proc-seed-';

const SPREAD_DAYS = 30;
const MAX_OTHER_REQUEST_GROUPS = 3;
const MIN_GAIN_EUR = 0.01;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

interface Group {
  dims: [number, number, number];
  orderIds: string[];
  usedBoxCode: string;
  voidSum: number;
  savingsSum: number;
}

const idFor = (dims: [number, number, number]): string => `${SEED_REQUEST_PREFIX}${dims.join('x')}`;

function addTo(groups: Map<string, Group>, dims: [number, number, number], orderId: string, usedBoxCode: string, voidPct: number, savings: number): void {
  const key = dims.join('x');
  const group = groups.get(key) ?? { dims, orderIds: [], usedBoxCode, voidSum: 0, savingsSum: 0 };
  group.orderIds.push(orderId);
  group.voidSum += voidPct;
  group.savingsSum += savings;
  group.usedBoxCode = usedBoxCode;
  groups.set(key, group);
}

/**
 * Procurement requests a warehouse would have raised while packing the sample orders. Every order that a
 * recommended carton would ship cheaper or bring within the 50% void limit becomes one request for that carton
 * (the same test the fleet audit applies), so the carton the audit recommends most also has the most requests. Orders only a
 * tailored carton would fix become small requests of their own. Derived from the sample, so it follows it.
 */
let cached: ProcurementLog[] | null = null;

/** Computed once per process: packing 300 orders against the recommended cartons is not free. */
export function buildSeedProcurementLogs(): ProcurementLog[] {
  cached ??= computeSeedProcurementLogs(Date.now());
  return cached.map(log => ({ ...log }));
}

function computeSeedProcurementLogs(now: number): ProcurementLog[] {
  const carrier = SEED_CARRIERS[0];
  const audit = runBatchFleetAudit(REAL_ORDERS, SEED_PRODUCTS, SEED_BOXES, carrier, { monthlyVolumeTarget: 3000 });
  const recommended: BoxType[] = audit.fleetOptimization.recommendations.map(r => r.suggestedBox);

  const groups = new Map<string, Group>();
  const others = new Map<string, Group>();

  for (const order of REAL_ORDERS) {
    const base = packOrder({ items: order.items, carrierId: carrier.id }, SEED_PRODUCTS, SEED_BOXES, [carrier]);
    const used = base.optimized.boxes[0];
    if (!used) continue;

    let captured = false;
    for (const candidate of recommended) {
      const res = packOrder(
        { items: order.items, carrierId: carrier.id, allowedBoxIds: [candidate.id] },
        SEED_PRODUCTS,
        [candidate],
        [carrier]
      );
      const fits = res.optimized.boxes.length === 1 && res.unpackedProductIds.length === 0;
      // Same test the fleet audit uses: the carton either fixes PPWR or ships the order cheaper.
      const wins =
        fits &&
        ((res.optimized.ppwrCompliant && !base.optimized.ppwrCompliant) ||
          (res.optimized.ppwrCompliant === base.optimized.ppwrCompliant &&
            res.optimized.totalCostEur < base.optimized.totalCostEur - MIN_GAIN_EUR &&
            res.optimized.avgEmptySpacePct <= base.optimized.avgEmptySpacePct));
      if (!wins) continue;
      addTo(
        groups,
        [candidate.lengthCm, candidate.widthCm, candidate.heightCm],
        order.orderId,
        used.box.code,
        used.emptySpacePct,
        Math.max(0, base.optimized.totalCostEur - res.optimized.totalCostEur)
      );
      captured = true;
      break;
    }

    if (!captured && !base.optimized.ppwrCompliant && base.optimized.boxes.length === 1 && base.ppwrRescueCandidate) {
      const box = base.ppwrRescueCandidate.suggestedBox;
      addTo(others, [box.lengthCm, box.widthCm, box.heightCm], order.orderId, used.box.code, used.emptySpacePct, base.ppwrRescueCandidate.projectedSavingsEur);
    }
  }

  const topOthers = [...others.values()].sort((a, b) => b.orderIds.length - a.orderIds.length).slice(0, MAX_OTHER_REQUEST_GROUPS);
  const all = [...groups.values(), ...topOthers];

  return all.map((group, index): ProcurementLog => {
    const count = group.orderIds.length;
    return {
      id: idFor(group.dims),
      orderId: group.orderIds[group.orderIds.length - 1],
      timestamp: new Date(now - ((index * 7 + 2) % SPREAD_DAYS) * MS_PER_DAY).toISOString(),
      usedBoxCode: group.usedBoxCode,
      voidSpacePct: Number((group.voidSum / count).toFixed(1)),
      idealLengthCm: group.dims[0],
      idealWidthCm: group.dims[1],
      idealHeightCm: group.dims[2],
      potentialSavingsEur: Number((group.savingsSum / count).toFixed(2)),
      status: 'pending_procurement',
      requestCount: count
    };
  });
}
