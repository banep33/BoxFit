import { BoxType, CarrierTariff, PackedBoxResult, PlacedItem } from '@boxfit/shared';

/**
 * Calculates shipping cost based on carrier tiers and overweight penalty.
 */
export function calculateShippingCost(
  billableWeightKg: number,
  carrier: CarrierTariff,
  box?: BoxType
): number {
  if (!carrier.tiers || carrier.tiers.length === 0) {
    return 0;
  }

  // Tariffs are not guaranteed to arrive sorted; pick the lowest tier that fits.
  const tiers = [...carrier.tiers].sort((a, b) => a.maxBillableKg - b.maxBillableKg);

  let baseCost = 0;
  let matched = false;
  for (const tier of tiers) {
    if (billableWeightKg <= tier.maxBillableKg + 1e-4) {
      baseCost = tier.priceEur;
      matched = true;
      break;
    }
  }

  if (!matched) {
    // Above highest tier: highest tier price + excess kg * overweight rate
    const highestTier = tiers[tiers.length - 1];
    const excessKg = billableWeightKg - highestTier.maxBillableKg;
    baseCost = highestTier.priceEur + Math.ceil(excessKg) * carrier.overweightPerKgEur;
  }

  // Apply optional fuel surcharge
  if (carrier.fuelSurchargePct && carrier.fuelSurchargePct > 0) {
    baseCost = baseCost * (1 + carrier.fuelSurchargePct / 100);
  }

  // Apply optional dimensional surcharges (longest side & length+girth)
  if (box) {
    const dims = [box.lengthCm, box.widthCm, box.heightCm].sort((a, b) => b - a);
    const longestSide = dims[0];
    const lengthPlusGirth = longestSide + 2 * (dims[1] + dims[2]);

    if (carrier.oversizeLengthCm && carrier.oversizeFeeEur && longestSide > carrier.oversizeLengthCm) {
      baseCost += carrier.oversizeFeeEur;
    }
    if (carrier.maxLengthPlusGirthCm && carrier.girthFeeEur && lengthPlusGirth > carrier.maxLengthPlusGirthCm) {
      baseCost += carrier.girthFeeEur;
    }
  }

  return Number(baseCost.toFixed(2));
}

/**
 * Calculates full dimensional weight, void ratio, costs and EU PPWR compliance for a packed box.
 */
export function calculateBoxMetrics(
  box: BoxType,
  items: PlacedItem[],
  carrier: CarrierTariff
): PackedBoxResult {
  const boxVolumeCm3 = Math.round(box.lengthCm * box.heightCm * box.widthCm);
  // Diagonally placed items reserve their bounding box (dx, dz) but occupy only their true body volume.
  const itemsVolumeCm3 = Math.round(
    items.reduce((acc, it) => acc + (it.bodyDx ?? it.dx) * it.dy * (it.bodyDz ?? it.dz), 0)
  );

  const utilizationPct = boxVolumeCm3 > 0
    ? Number(((itemsVolumeCm3 / boxVolumeCm3) * 100).toFixed(1))
    : 0;

  const emptySpacePct = Number(Math.max(0, 100 - utilizationPct).toFixed(1));
  const ppwrCompliant = emptySpacePct <= 50.0;

  const itemsWeightKg = items.reduce((acc, it) => acc + it.weightKg, 0);
  const actualWeightKg = Number((itemsWeightKg + box.cardboardWeightKg).toFixed(2));

  const dimDivisor = carrier.dimDivisor > 0 ? carrier.dimDivisor : 5000;
  const dimWeightKg = Number(((box.lengthCm * box.heightCm * box.widthCm) / dimDivisor).toFixed(2));

  const billableWeightKg = Number(Math.max(actualWeightKg, dimWeightKg).toFixed(2));

  const shippingCostEur = calculateShippingCost(billableWeightKg, carrier, box);
  const totalCostEur = Number((shippingCostEur + box.boxCostEur).toFixed(2));

  return {
    box,
    items,
    itemsVolumeCm3,
    boxVolumeCm3,
    utilizationPct,
    emptySpacePct,
    ppwrCompliant,
    actualWeightKg,
    dimWeightKg,
    billableWeightKg,
    shippingCostEur,
    totalCostEur
  };
}
