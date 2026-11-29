import { BoxType, CarrierTariff, NaiveBaselineResult, PackedBoxResult, Product } from '@boxfit/shared';
import { calculateShippingCost } from './costCalculator.js';

/**
 * Deterministic simulation of typical warehouse manual packing.
 * - Humans apply a 1.85x volume safety buffer so items fit "without tight rotating".
 * - If the optimal packed box has utilization > 58% or the order has >= 3 items,
 *   a human picker bumps up by at least 1 box size tier to avoid packing tightly.
 */
export function calculateNaiveBaseline(
  products: Product[],
  availableBoxes: BoxType[],
  carrier: CarrierTariff,
  optimalBoxResult?: PackedBoxResult
): NaiveBaselineResult {
  const activeBoxes = availableBoxes
    .filter(b => b.active)
    .sort((a, b) => {
      const volA = a.lengthCm * a.heightCm * a.widthCm;
      const volB = b.lengthCm * b.heightCm * b.widthCm;
      return volA - volB;
    });

  if (activeBoxes.length === 0) {
    const dummyBox: BoxType = {
      id: 'fallback',
      name: 'Standard Box',
      code: 'BOX-STD',
      lengthCm: 30,
      widthCm: 20,
      heightCm: 15,
      maxWeightKg: 10,
      boxCostEur: 0.8,
      cardboardWeightKg: 0.25,
      active: true
    };
    return buildBaselineResult(dummyBox, products, carrier, 'No active boxes available');
  }

  const itemsTotalVolume = products.reduce(
    (acc, p) => acc + p.lengthCm * p.heightCm * p.widthCm,
    0
  );
  const maxItemDim = Math.max(
    ...products.map(p => Math.max(p.lengthCm, p.heightCm, p.widthCm)),
    0
  );

  // Target volume with 1.85x human safety margin
  const targetVolume = itemsTotalVolume * 1.85;

  // Find candidate boxes that satisfy target volume and can physically fit all items
  let candidateBoxes = activeBoxes.filter(box => {
    const boxVol = box.lengthCm * box.heightCm * box.widthCm;
    if (boxVol < targetVolume) return false;

    // Check that every individual item physically fits into the box
    for (const p of products) {
      if (p.uprightOnly) {
        if (box.heightCm < p.heightCm) return false;
        const boxBaseMax = Math.max(box.lengthCm, box.widthCm);
        const boxBaseMin = Math.min(box.lengthCm, box.widthCm);
        const prodBaseMax = Math.max(p.lengthCm, p.widthCm);
        const prodBaseMin = Math.min(p.lengthCm, p.widthCm);
        if (boxBaseMax < prodBaseMax || boxBaseMin < prodBaseMin) return false;
      } else {
        const boxDims = [box.lengthCm, box.widthCm, box.heightCm].sort((a, b) => b - a);
        const prodDims = [p.lengthCm, p.widthCm, p.heightCm].sort((a, b) => b - a);
        if (boxDims[0] < prodDims[0] || boxDims[1] < prodDims[1] || boxDims[2] < prodDims[2]) {
          return false;
        }
      }
    }
    return true;
  });

  if (candidateBoxes.length === 0) {
    // If no box meets 1.85x volume and physical fit, pick the largest available box
    candidateBoxes = [activeBoxes[activeBoxes.length - 1]];
  }

  let chosenBox = candidateBoxes[0];
  let reason = 'Manual sizing with 1.85x buffer';

  // Rule: If optimal box was found, and either utilization > 58% or items count >= 3,
  // manual packer typically sizes up to +1 tier
  if (optimalBoxResult) {
    const optBoxIndex = activeBoxes.findIndex(b => b.id === optimalBoxResult.box.id);
    const shouldSizeUp =
      optimalBoxResult.utilizationPct > 58 || products.length >= 3;

    if (shouldSizeUp && optBoxIndex >= 0 && optBoxIndex < activeBoxes.length - 1) {
      // Pick next tier box above optimal box
      const bumpedBox = activeBoxes[optBoxIndex + 1];
      const bumpedVol = bumpedBox.lengthCm * bumpedBox.heightCm * bumpedBox.widthCm;
      const chosenVol = chosenBox.lengthCm * chosenBox.heightCm * chosenBox.widthCm;
      if (bumpedVol >= chosenVol) {
        chosenBox = bumpedBox;
        reason = 'Typical manual over-sizing (+1 box tier)';
      }
    }
  }

  const chosenVolume = chosenBox.lengthCm * chosenBox.heightCm * chosenBox.widthCm;
  const totalWeightKg = products.reduce((acc, p) => acc + p.weightKg, 0);
  const boxesForVolume = Math.ceil(targetVolume / chosenVolume - 1e-9);
  const boxesForWeight = Math.ceil(totalWeightKg / chosenBox.maxWeightKg - 1e-9);
  const boxCount = Math.max(1, boxesForVolume, boxesForWeight);
  if (boxCount > 1) reason = `${reason}, split across ${boxCount} boxes`;

  return buildBaselineResult(chosenBox, products, carrier, reason, boxCount);
}

function buildBaselineResult(
  box: BoxType,
  products: Product[],
  carrier: CarrierTariff,
  reason: string,
  boxCount = 1
): NaiveBaselineResult {
  const boxVolumeCm3 = Math.round(box.lengthCm * box.heightCm * box.widthCm * boxCount);
  const itemsVolumeCm3 = Math.round(
    products.reduce((acc, p) => acc + p.lengthCm * p.heightCm * p.widthCm, 0)
  );

  const utilizationPct = boxVolumeCm3 > 0
    ? Number(((itemsVolumeCm3 / boxVolumeCm3) * 100).toFixed(1))
    : 0;
  const emptySpacePct = Number(Math.max(0, 100 - utilizationPct).toFixed(1));
  const ppwrCompliant = emptySpacePct <= 50.0;

  const itemsWeightKg = products.reduce((acc, p) => acc + p.weightKg, 0);
  const weightPerBoxKg = itemsWeightKg / boxCount + box.cardboardWeightKg;

  const dimDivisor = carrier.dimDivisor > 0 ? carrier.dimDivisor : 5000;
  const dimWeightPerBoxKg = (box.lengthCm * box.heightCm * box.widthCm) / dimDivisor;
  const billablePerBoxKg = Math.max(weightPerBoxKg, dimWeightPerBoxKg);

  const actualWeightKg = Number((itemsWeightKg + box.cardboardWeightKg * boxCount).toFixed(2));
  const dimWeightKg = Number((dimWeightPerBoxKg * boxCount).toFixed(2));
  const billableWeightKg = Number((billablePerBoxKg * boxCount).toFixed(2));
  const shippingCostEur = Number((calculateShippingCost(Number(billablePerBoxKg.toFixed(2)), carrier, box) * boxCount).toFixed(2));
  const totalCostEur = Number((shippingCostEur + box.boxCostEur * boxCount).toFixed(2));

  return {
    box,
    boxCount,
    emptySpacePct,
    ppwrCompliant,
    actualWeightKg,
    dimWeightKg,
    billableWeightKg,
    shippingCostEur,
    totalCostEur,
    cardboardWeightKg: Number((box.cardboardWeightKg * boxCount).toFixed(2)),
    reason
  };
}
