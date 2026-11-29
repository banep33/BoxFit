import {
  BatchAuditResponse,
  BatchOrderInput,
  BatchOrderSummary,
  BoxType,
  CarrierTariff,
  Product,
  RecommendedBoxCandidate
} from '@boxfit/shared';
import { packOrder } from './packer3d.js';
import { EPSILON } from './geometry.js';

export interface FleetOptimizerOptions {
  monthlyVolumeTarget?: number; // Defaults to 3000
}

/**
 * Runs batch simulation over orders, computes void distribution, and recommends 1-2 optimal box sizes.
 */
export function runBatchFleetAudit(
  orders: BatchOrderInput[],
  products: Product[],
  boxes: BoxType[],
  carrier: CarrierTariff,
  options: FleetOptimizerOptions = {}
): BatchAuditResponse {
  const startTime = performance.now();
  const monthlyVolumeTarget = options.monthlyVolumeTarget || 3000;
  const orderCount = orders.length;
  const monthlyMultiplier = orderCount > 0 ? monthlyVolumeTarget / orderCount : 1;

  // 1. Run packOrder for all orders in current catalog
  const orderSummaries: BatchOrderSummary[] = [];
  const problematicBoundingBoxes: { l: number; w: number; h: number; orderId: string }[] = [];

  // Big virtual box to measure packed bounding box for candidate generation
  const virtualBigBox: BoxType = {
    id: 'virtual-big-box',
    name: 'Virtual Big Box',
    code: 'BOX-VIRTUAL',
    lengthCm: 150,
    widthCm: 150,
    heightCm: 150,
    maxWeightKg: 100,
    boxCostEur: 5.0,
    cardboardWeightKg: 1.5,
    active: true
  };

  let cardboardSavedTotalKg = 0;
  const usedBoxIds = new Set<string>();

  for (const ord of orders) {
    const packRes = packOrder(
      { items: ord.items, carrierId: carrier.id },
      products,
      boxes,
      [carrier]
    );
    cardboardSavedTotalKg += packRes.savings.cardboardSavedKg;
    for (const pb of packRes.optimized.boxes) {
      usedBoxIds.add(pb.box.id);
    }

    const itemCount = ord.items.reduce((acc, it) => acc + it.quantity, 0);
    const naiveCost = packRes.naiveBaseline.totalCostEur;
    const naiveEmpty = packRes.naiveBaseline.emptySpacePct;
    const naivePpwr = packRes.naiveBaseline.ppwrCompliant;

    const optCost = packRes.optimized.totalCostEur;
    const optEmpty = packRes.optimized.avgEmptySpacePct;
    const optPpwr = packRes.optimized.ppwrCompliant;
    const savings = Number(Math.max(0, naiveCost - optCost).toFixed(2));

    const summary: BatchOrderSummary = {
      orderId: ord.orderId,
      itemCount,
      items: ord.items,
      naiveBoxName: packRes.naiveBaseline.box.name,
      naiveCostEur: naiveCost,
      naiveEmptySpacePct: naiveEmpty,
      optimizedBoxNames: packRes.optimized.boxes.map(b => b.box.name),
      optimizedCostEur: optCost,
      optimizedEmptySpacePct: optEmpty,
      ppwrBefore: naivePpwr,
      ppwrAfter: optPpwr,
      savingsEur: savings
    };
    orderSummaries.push(summary);

    // Check if order is problematic: void space > 42% or split into > 1 box
    if (optEmpty > 42 || packRes.optimized.boxes.length > 1) {
      // Find packed dimensions in virtual box to see the actual compact bounding box
      const virtPack = packOrder(
        { items: ord.items, carrierId: carrier.id, allowedBoxIds: ['virtual-big-box'] },
        products,
        [virtualBigBox],
        [carrier]
      );
      if (virtPack.optimized.boxes.length > 0 && virtPack.optimized.boxes[0].items.length > 0) {
        const pItems = virtPack.optimized.boxes[0].items;
        const maxDx = Math.max(...pItems.map(it => it.x + it.dx));
        const maxDy = Math.max(...pItems.map(it => it.y + it.dy));
        const maxDz = Math.max(...pItems.map(it => it.z + it.dz));

        // Add 1.5cm buffer and round to nearest even integer
        const candL = Math.max(10, roundToEven(maxDx + 1.5));
        const candH = Math.max(10, roundToEven(maxDy + 1.5));
        const candW = Math.max(10, roundToEven(maxDz + 1.5));

        problematicBoundingBoxes.push({ l: candL, h: candH, w: candW, orderId: ord.orderId });
      }
    }
  }

  // Aggregate current catalog stats
  const naiveTotalCostEur = Number(
    orderSummaries.reduce((acc, s) => acc + s.naiveCostEur, 0).toFixed(2)
  );
  const optimizedTotalCostEur = Number(
    orderSummaries.reduce((acc, s) => acc + s.optimizedCostEur, 0).toFixed(2)
  );
  const immediateSavingsEur = Number(
    Math.max(0, naiveTotalCostEur - optimizedTotalCostEur).toFixed(2)
  );

  const naiveFails = orderSummaries.filter(s => !s.ppwrBefore).length;
  const optimizedFails = orderSummaries.filter(s => !s.ppwrAfter).length;
  const naivePpwrFailRatePct = orderCount > 0 ? Number(((naiveFails / orderCount) * 100).toFixed(1)) : 0;
  const optimizedPpwrFailRatePct = orderCount > 0 ? Number(((optimizedFails / orderCount) * 100).toFixed(1)) : 0;

  const naiveAvgEmptySpacePct = orderCount > 0
    ? Number((orderSummaries.reduce((acc, s) => acc + s.naiveEmptySpacePct, 0) / orderCount).toFixed(1))
    : 0;
  const optimizedAvgEmptySpacePct = orderCount > 0
    ? Number((orderSummaries.reduce((acc, s) => acc + s.optimizedEmptySpacePct, 0) / orderCount).toFixed(1))
    : 0;

  const cardboardSavedKg = Number(cardboardSavedTotalKg.toFixed(2));

  // 2. Void distribution buckets
  const buckets = [
    { label: '0-25%', min: 0, max: 25 },
    { label: '25-40%', min: 25, max: 40 },
    { label: '40-50%', min: 40, max: 50 },
    { label: '50-65%', min: 50, max: 65 },
    { label: '65%+', min: 65, max: 1000 }
  ];

  const voidDistribution = buckets.map(b => {
    const naiveCount = orderSummaries.filter(s => s.naiveEmptySpacePct >= b.min && s.naiveEmptySpacePct < b.max).length;
    const optimizedCount = orderSummaries.filter(s => s.optimizedEmptySpacePct >= b.min && s.optimizedEmptySpacePct < b.max).length;
    return {
      bucket: b.label,
      naiveCount,
      optimizedCount,
      recommendedCount: 0 // populated below after recommendation
    };
  });

  // 3. Generate candidate boxes
  const candidateBoxes: BoxType[] = generateBoxCandidates(problematicBoundingBoxes, boxes);

  // 4. Evaluate candidates
  let bestCandidate: RecommendedBoxCandidate | null = null;
  let bestWithCandidateCost = optimizedTotalCostEur;
  let bestWithCandidateOrders: BatchOrderSummary[] = [];
  let bestWithCandidateCardboardSavedKg = cardboardSavedTotalKg;

  for (const candBox of candidateBoxes) {
    const testBoxes = [...boxes, candBox];
    let totalCostWithCand = 0;
    let ppwrFailsWithCand = 0;
    let affectedCount = 0;
    let cardboardSavedWithCandKg = 0;
    const testOrders: BatchOrderSummary[] = [];

    for (const ord of orders) {
      const packRes = packOrder(
        { items: ord.items, carrierId: carrier.id },
        products,
        testBoxes,
        [carrier]
      );
      totalCostWithCand += packRes.optimized.totalCostEur;
      cardboardSavedWithCandKg += packRes.savings.cardboardSavedKg;
      if (!packRes.optimized.ppwrCompliant) ppwrFailsWithCand++;

      const usedCandidate = packRes.optimized.boxes.some(b => b.box.id === candBox.id);
      if (usedCandidate) affectedCount++;

      testOrders.push({
        orderId: ord.orderId,
        itemCount: ord.items.reduce((acc, it) => acc + it.quantity, 0),
        items: ord.items,
        naiveBoxName: packRes.naiveBaseline.box.name,
        naiveCostEur: packRes.naiveBaseline.totalCostEur,
        naiveEmptySpacePct: packRes.naiveBaseline.emptySpacePct,
        optimizedBoxNames: packRes.optimized.boxes.map(b => b.box.name),
        optimizedCostEur: packRes.optimized.totalCostEur,
        optimizedEmptySpacePct: packRes.optimized.avgEmptySpacePct,
        ppwrBefore: packRes.naiveBaseline.ppwrCompliant,
        ppwrAfter: packRes.optimized.ppwrCompliant,
        savingsEur: Number(Math.max(0, packRes.naiveBaseline.totalCostEur - packRes.optimized.totalCostEur).toFixed(2))
      });
    }

    const additionalSavingsBatch = Number(Math.max(0, optimizedTotalCostEur - totalCostWithCand).toFixed(2));
    const monthlySavingsEur = Number((additionalSavingsBatch * monthlyMultiplier).toFixed(2));
    const ppwrReduced = Math.max(0, optimizedFails - ppwrFailsWithCand);

    if (
      !bestCandidate ||
      monthlySavingsEur > bestCandidate.monthlySavingsEur ||
      (monthlySavingsEur === bestCandidate.monthlySavingsEur && ppwrReduced > bestCandidate.ppwrViolationsReduced)
    ) {
      bestCandidate = {
        suggestedBox: candBox,
        affectedOrdersCount: affectedCount,
        monthlySavingsEur,
        ppwrViolationsReduced: ppwrReduced,
        rationale: `Bridges catalog gap between M and L box sizes. Captures ${affectedCount} orders (${Math.round((affectedCount / orderCount) * 100)}% of batch) with minimal void space.`
      };
      bestWithCandidateCost = Number(totalCostWithCand.toFixed(2));
      bestWithCandidateOrders = testOrders;
      bestWithCandidateCardboardSavedKg = cardboardSavedWithCandKg;
    }
  }

  // Populate recommendedCount in void distribution if we have a best candidate
  if (bestWithCandidateOrders.length > 0) {
    for (const b of voidDistribution) {
      const bucketDef = buckets.find(bk => bk.label === b.bucket);
      if (bucketDef) {
        b.recommendedCount = bestWithCandidateOrders.filter(
          s => s.optimizedEmptySpacePct >= bucketDef.min && s.optimizedEmptySpacePct < bucketDef.max
        ).length;
      }
    }
  } else {
    for (const b of voidDistribution) {
      b.recommendedCount = b.optimizedCount;
    }
  }

  const recommendations = bestCandidate ? [bestCandidate] : [];
  const additionalSavingsEur = Number(Math.max(0, optimizedTotalCostEur - bestWithCandidateCost).toFixed(2));
  const totalSavingsVsNaiveEur = Number(Math.max(0, naiveTotalCostEur - bestWithCandidateCost).toFixed(2));
  const projectedMonthlySavingsEur = Number((totalSavingsVsNaiveEur * monthlyMultiplier).toFixed(2));

  const ppwrFailRateAfterRecommendationPct = bestWithCandidateOrders.length > 0
    ? Number(((bestWithCandidateOrders.filter(s => !s.ppwrAfter).length / orderCount) * 100).toFixed(1))
    : optimizedPpwrFailRatePct;

  const avgEmptySpaceAfterRecommendationPct = bestWithCandidateOrders.length > 0
    ? Number((bestWithCandidateOrders.reduce((acc, s) => acc + s.optimizedEmptySpacePct, 0) / orderCount).toFixed(1))
    : optimizedAvgEmptySpacePct;

  const totalCardboardSavedKg = Number(bestWithCandidateCardboardSavedKg.toFixed(2));
  const redundantBoxCodes = boxes
    .filter(b => b.active && !usedBoxIds.has(b.id))
    .map(b => b.code);
  const computeTimeMs = Number((performance.now() - startTime).toFixed(1));

  return {
    carrier,
    orderCount,
    monthlyVolumeMultiplier: Number(monthlyMultiplier.toFixed(2)),
    currentCatalogSummary: {
      naiveTotalCostEur,
      optimizedTotalCostEur,
      immediateSavingsEur,
      naivePpwrFailRatePct,
      optimizedPpwrFailRatePct,
      naiveAvgEmptySpacePct,
      optimizedAvgEmptySpacePct,
      cardboardSavedKg
    },
    fleetOptimization: {
      recommendations,
      withRecommendedTotalCostEur: bestWithCandidateCost,
      additionalSavingsEur,
      totalSavingsVsNaiveEur,
      projectedMonthlySavingsEur,
      ppwrFailRateAfterRecommendationPct,
      avgEmptySpaceAfterRecommendationPct,
      totalCardboardSavedKg,
      redundantBoxCodes
    },
    voidDistribution,
    orders: orderSummaries,
    computeTimeMs
  };
}

function roundToEven(val: number): number {
  const rounded = Math.round(val);
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

/**
 * Generates 2-3 standard dimension box candidates from problematic bounding boxes.
 */
function generateBoxCandidates(
  samples: { l: number; w: number; h: number }[],
  existingBoxes: BoxType[]
): BoxType[] {
  // If no problem samples found, default to bridge size between M (30x22x16) and L (44x34x26)
  if (samples.length === 0) {
    return [createBoxCandidate('BOX-M-PLUS', 'Box M+ (Optimized)', 36, 26, 20, 20)];
  }

  // Sort dimensions to find 70th and 85th percentiles
  const lengths = samples.map(s => s.l).sort((a, b) => a - b);
  const widths = samples.map(s => s.w).sort((a, b) => a - b);
  const heights = samples.map(s => s.h).sort((a, b) => a - b);

  const p70 = Math.floor(samples.length * 0.7);
  const p85 = Math.floor(samples.length * 0.85);

  const cand1L = roundToEven(lengths[p70] || 36);
  const cand1W = roundToEven(widths[p70] || 26);
  const cand1H = roundToEven(heights[p70] || 20);

  const cand2L = roundToEven(lengths[p85] || 38);
  const cand2W = roundToEven(widths[p85] || 28);
  const cand2H = roundToEven(heights[p85] || 22);

  const candidates: BoxType[] = [
    createBoxCandidate('BOX-OPT-1', 'Box Midi Pro (Recommended)', cand1L, cand1W, cand1H, 20),
    createBoxCandidate('BOX-OPT-2', 'Box Medium Large (Recommended)', cand2L, cand2W, cand2H, 22),
    // Fallback standard bridge size
    createBoxCandidate('BOX-BRIDGE', 'Box M-Plus (Bridge)', 36, 26, 20, 18)
  ];

  // Filter out any candidate that already matches an existing box
  return candidates.filter(cand => {
    return !existingBoxes.some(
      ex =>
        Math.abs(ex.lengthCm - cand.lengthCm) < 1 &&
        Math.abs(ex.widthCm - cand.widthCm) < 1 &&
        Math.abs(ex.heightCm - cand.heightCm) < 1
    );
  });
}

function createBoxCandidate(
  code: string,
  name: string,
  lengthCm: number,
  widthCm: number,
  heightCm: number,
  maxWeightKg: number
): BoxType {
  // Realistic cardboard cost proportional to surface area: 2*(LW + LH + WH)
  const surfaceAreaCm2 = 2 * (lengthCm * widthCm + lengthCm * heightCm + widthCm * heightCm);
  // Calibrated boxCost: approx €0.00022 per cm2 of cardboard
  const boxCostEur = Number(Math.max(0.65, (surfaceAreaCm2 * 0.000215)).toFixed(2));
  // Cardboard weight: approx 0.000085 kg per cm2
  const cardboardWeightKg = Number(Math.max(0.2, (surfaceAreaCm2 * 0.000082)).toFixed(2));

  return {
    id: `box-cand-${code.toLowerCase()}`,
    name,
    code,
    lengthCm,
    widthCm,
    heightCm,
    maxWeightKg,
    boxCostEur,
    cardboardWeightKg,
    active: true
  };
}
