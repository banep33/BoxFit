import {
  BatchAuditResponse,
  BatchOrderInput,
  BatchOrderSummary,
  BoxType,
  CarrierTariff,
  FleetSwapSuggestion,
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
  const baseStates: OrderState[] = [];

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
    baseStates.push({
      summary,
      naiveCardboardKg: packRes.naiveBaseline.cardboardWeightKg,
      cardboardSavedKg: packRes.savings.cardboardSavedKg,
      boxIds: packRes.optimized.boxes.map(b => b.box.id),
      singleBox: packRes.optimized.boxes.length === 1
    });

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

  // 3. Generate candidate boxes (clustered by shape) and evaluate them incrementally against cached results
  const candidateBoxes = generateBoxCandidates(problematicBoundingBoxes, boxes);
  const productMap = new Map(products.map(p => [p.id, p]));
  const orderVolumes = orders.map(ord =>
    ord.items.reduce((acc, it) => {
      const p = productMap.get(it.productId);
      return acc + (p ? p.lengthCm * p.widthCm * p.heightCm * it.quantity : 0);
    }, 0)
  );

  let currentStates = baseStates;
  const chosen: { candidate: BoxType; evaluation: CandidateEvaluation }[] = [];
  const remainingCandidates = [...candidateBoxes];

  for (let round = 0; round < MAX_RECOMMENDATIONS && remainingCandidates.length > 0; round++) {
    let bestIndex = -1;
    let bestEvaluation: CandidateEvaluation | null = null;
    remainingCandidates.forEach((cand, index) => {
      const evaluation = evaluateCandidate(cand, orders, currentStates, orderVolumes, products, carrier);
      evaluation.gainEur = totalCost(currentStates) - totalCost(evaluation.states);
      evaluation.gainPpwr = failCount(currentStates) - failCount(evaluation.states);
      const best: CandidateEvaluation | null = bestEvaluation;
      const better =
        !best ||
        evaluation.gainEur > best.gainEur + EPSILON ||
        (Math.abs(evaluation.gainEur - best.gainEur) <= EPSILON && evaluation.gainPpwr > best.gainPpwr);
      if (better) {
        bestIndex = index;
        bestEvaluation = evaluation;
      }
    });

    // Later rounds must add real value on top of what is already recommended.
    const minGain = round === 0 ? 0 : SECOND_RECOMMENDATION_MIN_GAIN_EUR;
    const accepted = bestEvaluation as CandidateEvaluation | null;
    if (!accepted || (accepted.gainEur <= minGain && accepted.gainPpwr <= 0)) break;
    chosen.push({ candidate: remainingCandidates[bestIndex], evaluation: accepted });
    currentStates = accepted.states;
    remainingCandidates.splice(bestIndex, 1);
  }

  const recommendations: RecommendedBoxCandidate[] = [];
  const catalogForRationale = [...boxes];
  for (const { candidate, evaluation } of chosen) {
    const monthlySavingsEur = Number((evaluation.gainEur * monthlyMultiplier).toFixed(2));
    recommendations.push({
      suggestedBox: candidate,
      affectedOrdersCount: evaluation.affected,
      monthlySavingsEur,
      ppwrViolationsReduced: Math.max(0, evaluation.gainPpwr),
      rationale: buildRationale(candidate, catalogForRationale, evaluation, orderCount, monthlySavingsEur)
    });
    catalogForRationale.push(candidate);
  }

  const finalStates = currentStates;
  const hasRecommendation = chosen.length > 0;
  const finalSummaries = hasRecommendation ? finalStates.map(st => st.summary) : orderSummaries;
  const bestWithCandidateCost = hasRecommendation ? Number(totalCost(finalStates).toFixed(2)) : optimizedTotalCostEur;
  const bestWithCandidateCardboardSavedKg = hasRecommendation
    ? finalStates.reduce((acc, st) => acc + st.cardboardSavedKg, 0)
    : cardboardSavedTotalKg;

  for (const b of voidDistribution) {
    const bucketDef = buckets.find(bk => bk.label === b.bucket);
    if (!bucketDef) continue;
    b.recommendedCount = finalSummaries.filter(
      s => s.optimizedEmptySpacePct >= bucketDef.min && s.optimizedEmptySpacePct < bucketDef.max
    ).length;
  }

  const additionalSavingsEur = Number(Math.max(0, optimizedTotalCostEur - bestWithCandidateCost).toFixed(2));
  const totalSavingsVsNaiveEur = Number(Math.max(0, naiveTotalCostEur - bestWithCandidateCost).toFixed(2));
  const projectedMonthlySavingsEur = Number((totalSavingsVsNaiveEur * monthlyMultiplier).toFixed(2));

  const ppwrFailRateAfterRecommendationPct = hasRecommendation && orderCount > 0
    ? Number(((failCount(finalStates) / orderCount) * 100).toFixed(1))
    : optimizedPpwrFailRatePct;

  const avgEmptySpaceAfterRecommendationPct = hasRecommendation && orderCount > 0
    ? Number((finalSummaries.reduce((acc, s) => acc + s.optimizedEmptySpacePct, 0) / orderCount).toFixed(1))
    : optimizedAvgEmptySpacePct;

  const totalCardboardSavedKg = Number(bestWithCandidateCardboardSavedKg.toFixed(2));
  const redundantBoxCodes = boxes
    .filter(b => b.active && b.containerType !== 'mailer' && !usedBoxIds.has(b.id))
    .map(b => b.code);

  // Net fleet rationalisation: add the recommended cartons and retire boxes nobody needs afterwards.
  const usedAfter = new Set(finalStates.flatMap(st => st.boxIds));
  const retirable = boxes.filter(b => b.active && b.containerType !== 'mailer' && !usedAfter.has(b.id)).map(b => b.code);
  const swapSuggestion: FleetSwapSuggestion | undefined = hasRecommendation
    ? {
        addBoxCode: recommendations.map(r => r.suggestedBox.code).join(' + '),
        removeBoxCodes: retirable,
        shelfSlotsDelta: recommendations.length - retirable.length,
        monthlySavingsEur: Number((additionalSavingsEur * monthlyMultiplier).toFixed(2))
      }
    : undefined;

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
      redundantBoxCodes,
      swapSuggestion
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

const MAX_RECOMMENDATIONS = 2;
const MAX_CANDIDATES = 6;
const SECOND_RECOMMENDATION_MIN_GAIN_EUR = 0.5;
const TIGHT_VOID_PCT = 20;
const DUPLICATE_TOLERANCE_CM = 1;

interface OrderState {
  summary: BatchOrderSummary;
  naiveCardboardKg: number;
  cardboardSavedKg: number;
  boxIds: string[];
  singleBox: boolean;
}

interface CandidateEvaluation {
  states: OrderState[];
  affected: number;
  gainEur: number;
  gainPpwr: number;
}

const totalCost = (states: OrderState[]): number => states.reduce((acc, st) => acc + st.summary.optimizedCostEur, 0);
const failCount = (states: OrderState[]): number => states.filter(st => !st.summary.ppwrAfter).length;

/**
 * Tests one candidate against cached per-order results. Only the candidate carton is packed (never the whole
 * catalog), and orders that already sit in a tight single box or are far too large are skipped.
 */
function evaluateCandidate(
  candidate: BoxType,
  orders: BatchOrderInput[],
  states: OrderState[],
  orderVolumes: number[],
  products: Product[],
  carrier: CarrierTariff
): CandidateEvaluation {
  const candidateVolume = candidate.lengthCm * candidate.widthCm * candidate.heightCm;
  let affected = 0;

  const next = states.map((state, index) => {
    const current = state.summary;
    const alreadyTight = state.singleBox && current.ppwrAfter && current.optimizedEmptySpacePct <= TIGHT_VOID_PCT;
    if (alreadyTight || orderVolumes[index] > candidateVolume) return state;

    const res = packOrder(
      { items: orders[index].items, carrierId: carrier.id, allowedBoxIds: [candidate.id] },
      products,
      [candidate],
      [carrier]
    );
    const fitsSingle = res.optimized.boxes.length === 1 && res.unpackedProductIds.length === 0;
    if (!fitsSingle) return state;

    const candidateWins =
      (res.optimized.ppwrCompliant && !current.ppwrAfter) ||
      (res.optimized.ppwrCompliant === current.ppwrAfter &&
        res.optimized.totalCostEur < current.optimizedCostEur - EPSILON &&
        // Never swap to a carton with more empty space just because it is priced lower.
        res.optimized.avgEmptySpacePct <= current.optimizedEmptySpacePct + EPSILON);
    if (!candidateWins) return state;

    affected++;
    const updated: OrderState = {
      summary: {
        ...current,
        optimizedBoxNames: [candidate.name],
        optimizedCostEur: res.optimized.totalCostEur,
        optimizedEmptySpacePct: res.optimized.avgEmptySpacePct,
        ppwrAfter: res.optimized.ppwrCompliant,
        savingsEur: Number(Math.max(0, current.naiveCostEur - res.optimized.totalCostEur).toFixed(2))
      },
      naiveCardboardKg: state.naiveCardboardKg,
      cardboardSavedKg: Math.max(0, state.naiveCardboardKg - res.optimized.totalCardboardKg),
      boxIds: [candidate.id],
      singleBox: true
    };
    return updated;
  });

  return { states: next, affected, gainEur: 0, gainPpwr: 0 };
}

const dims = (b: BoxType): string => `${b.lengthCm}×${b.widthCm}×${b.heightCm} cm`;

/** Describes a recommendation from the real neighbours in the active catalog, never from fixed text. */
function buildRationale(
  candidate: BoxType,
  catalog: BoxType[],
  evaluation: CandidateEvaluation,
  orderCount: number,
  monthlySavingsEur: number
): string {
  const volume = (b: BoxType): number => b.lengthCm * b.widthCm * b.heightCm;
  const rigid = catalog.filter(b => b.active && b.containerType !== 'mailer');
  const smaller = rigid.filter(b => volume(b) < volume(candidate)).sort((a, b) => volume(b) - volume(a))[0];
  const larger = rigid.filter(b => volume(b) > volume(candidate)).sort((a, b) => volume(a) - volume(b))[0];

  const gap = smaller && larger
    ? `Fills the gap between ${smaller.code} (${dims(smaller)}) and ${larger.code} (${dims(larger)}).`
    : smaller
      ? `Extends the range above ${smaller.code} (${dims(smaller)}).`
      : larger
        ? `Adds a size below ${larger.code} (${dims(larger)}).`
        : 'Adds a first rigid carton size.';
  const share = orderCount > 0 ? Math.round((evaluation.affected / orderCount) * 100) : 0;
  const ppwr = evaluation.gainPpwr > 0
    ? ` Resolves ${evaluation.gainPpwr} PPWR violation${evaluation.gainPpwr === 1 ? '' : 's'}.`
    : '';
  return `${gap} Captures ${evaluation.affected} orders (${share}% of batch).${ppwr} Projected saving €${monthlySavingsEur.toFixed(2)} per month.`;
}

interface BoundingBoxSample {
  l: number;
  w: number;
  h: number;
}

/** Deterministic k-means over log-dimensions, so flat, cube-like and tall parcels form their own groups. */
function clusterSamples(samples: BoundingBoxSample[], k: number): BoundingBoxSample[][] {
  const features = samples.map(s => {
    const [a, b] = [s.l, s.w].sort((x, y) => y - x);
    return [Math.log(a), Math.log(b), Math.log(s.h)];
  });
  const distance = (p: number[], q: number[]): number => p.reduce((acc, v, i) => acc + (v - q[i]) ** 2, 0);

  // Farthest-first seeding keeps the result deterministic.
  const centroids = [features[0]];
  while (centroids.length < k) {
    let far = 0;
    let farDistance = -1;
    features.forEach((f, i) => {
      const d = Math.min(...centroids.map(c => distance(f, c)));
      if (d > farDistance) {
        far = i;
        farDistance = d;
      }
    });
    centroids.push(features[far]);
  }

  let assignment = new Array<number>(samples.length).fill(0);
  for (let iteration = 0; iteration < 12; iteration++) {
    assignment = features.map(f => {
      let best = 0;
      centroids.forEach((c, i) => {
        if (distance(f, c) < distance(f, centroids[best])) best = i;
      });
      return best;
    });
    centroids.forEach((_, ci) => {
      const members = features.filter((_f, i) => assignment[i] === ci);
      if (members.length > 0) {
        centroids[ci] = members[0].map((_v, d) => members.reduce((acc, m) => acc + m[d], 0) / members.length);
      }
    });
  }
  return centroids
    .map((_, ci) => samples.filter((_s, i) => assignment[i] === ci))
    .filter(group => group.length > 0);
}

const quantile = (values: number[], q: number): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))];
};

/**
 * Builds up to six meaningful carton candidates from shape clusters plus overall quantiles,
 * dropping anything that duplicates an existing box or another candidate.
 */
function generateBoxCandidates(rawSamples: BoundingBoxSample[], existingBoxes: BoxType[]): BoxType[] {
  // Longest floor side first, so clusters and quantiles describe the same orientation.
  const samples = rawSamples.map(s => ({ l: Math.max(s.l, s.w), w: Math.min(s.l, s.w), h: s.h }));
  const dimsList: [number, number, number][] = [];

  if (samples.length === 0) {
    dimsList.push([36, 26, 20]);
  } else {
    const k = Math.min(3, samples.length);
    for (const group of clusterSamples(samples, k)) {
      dimsList.push([
        roundToEven(quantile(group.map(s => s.l), 0.85)),
        roundToEven(quantile(group.map(s => s.w), 0.85)),
        roundToEven(quantile(group.map(s => s.h), 0.85))
      ]);
    }
    for (const q of [0.7, 0.85]) {
      dimsList.push([
        roundToEven(quantile(samples.map(s => s.l), q)),
        roundToEven(quantile(samples.map(s => s.w), q)),
        roundToEven(quantile(samples.map(s => s.h), q))
      ]);
    }
    dimsList.push([36, 26, 20]);
  }

  const accepted: BoxType[] = [];
  const close = (a: BoxType, l: number, w: number, h: number): boolean =>
    Math.abs(a.lengthCm - l) < DUPLICATE_TOLERANCE_CM &&
    Math.abs(a.widthCm - w) < DUPLICATE_TOLERANCE_CM &&
    Math.abs(a.heightCm - h) < DUPLICATE_TOLERANCE_CM;

  for (const [l, w, h] of dimsList) {
    if (accepted.length >= MAX_CANDIDATES) break;
    if (existingBoxes.some(ex => close(ex, l, w, h)) || accepted.some(ex => close(ex, l, w, h))) continue;
    const code = `BOX-OPT-${l}X${w}X${h}`;
    accepted.push(createBoxCandidate(code, `Box ${l}×${w}×${h} (Recommended)`, l, w, h, 20));
  }
  return accepted;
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
