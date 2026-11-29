export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  lengthCm: number;      // X axis
  widthCm: number;       // Z axis
  heightCm: number;      // Y axis (vertical UP)
  weightKg: number;
  fragile: boolean;      // Nothing heavy/non-fragile may rest above it
  uprightOnly: boolean;  // Only Y-axis rotation allowed (keeps heightCm on Y)
  color: string;         // Distinct hex color for 3D rendering
  compressible?: boolean;      // Soft goods (textiles) that may be squashed into a poly mailer
  maxLoadAboveKg?: number;     // Max weight resting directly above (fragile default: 0.6 kg)
  compatibilityGroup?: CompatibilityGroup; // Items of incompatible groups never share a box
}

export type CompatibilityGroup = 'standard' | 'food' | 'chemical' | 'battery';
export type ContainerType = 'box' | 'mailer';

export interface BoxType {
  id: string;
  name: string;
  code: string;
  lengthCm: number;      // X axis
  widthCm: number;       // Z axis
  heightCm: number;      // Y axis (vertical UP)
  maxWeightKg: number;
  boxCostEur: number;
  cardboardWeightKg: number;
  active: boolean;
  containerType?: ContainerType; // default 'box'; 'mailer' = flexible poly mailer
  maxThicknessCm?: number;       // Mailers: maximum stack thickness
}

export interface CarrierTier {
  maxBillableKg: number;
  priceEur: number;
}

export interface CarrierTariff {
  id: string;
  name: string;
  dimDivisor: number;    // e.g. 5000 (L*W*H / 5000 = DIM kg)
  tiers: CarrierTier[];  // Sorted ascending by maxBillableKg
  overweightPerKgEur: number; // Fallback rate above max tier
  fuelSurchargePct?: number; // Optional fuel surcharge % (e.g. 8 for 8%)
  oversizeLengthCm?: number; // Longest side threshold (e.g. 120 cm or 50 cm)
  oversizeFeeEur?: number;   // Fee when longest side > oversizeLengthCm
  maxLengthPlusGirthCm?: number; // Length + 2*(Width + Height) threshold
  girthFeeEur?: number;          // Fee when L+Girth exceeds threshold
}

export interface PpwrExceptionRecord {
  id: string;
  orderId: string;
  timestamp: string;
  boxCode: string;
  voidSpacePct: number;
  reason: string;
  carrierId: string;
}

export interface OrderItemInput {
  productId: string;
  quantity: number;
}

export interface PlacedItem {
  instanceId: string;
  productId: string;
  sku: string;
  name: string;
  color: string;
  fragile: boolean;
  uprightOnly: boolean;
  weightKg: number;
  stepOrder: number;     // 1-based packing sequence (bottom-up)
  // Coordinates of bottom-back-left corner inside box [0..L, 0..H, 0..W]
  x: number;
  y: number;
  z: number;
  // Dimensions AFTER applying rotation
  dx: number;            // Along X
  dy: number;            // Along Y (height)
  dz: number;            // Along Z
  rotationYRad?: number; // Diagonal placement angle around the vertical axis (default 0)
  bodyDx?: number;       // Diagonal placement only: true item length before rotation (dx/dz hold the AABB)
  bodyDz?: number;       // Diagonal placement only: true item width before rotation
  maxLoadAboveKg?: number; // Crush limit carried over from the product
}

export interface PackedBoxResult {
  box: BoxType;
  items: PlacedItem[];
  itemsVolumeCm3: number;
  boxVolumeCm3: number;
  utilizationPct: number;      // 0..100
  emptySpacePct: number;       // 100 - utilizationPct
  ppwrCompliant: boolean;      // emptySpacePct <= 50
  actualWeightKg: number;      // items + box.cardboardWeightKg
  dimWeightKg: number;         // (L * W * H) / carrier.dimDivisor
  billableWeightKg: number;    // max(actualWeightKg, dimWeightKg)
  shippingCostEur: number;
  totalCostEur: number;        // shippingCostEur + box.boxCostEur
}

export interface NaiveBaselineResult {
  box: BoxType;
  boxCount: number;
  emptySpacePct: number;
  ppwrCompliant: boolean;
  actualWeightKg: number;
  dimWeightKg: number;
  billableWeightKg: number;
  shippingCostEur: number;
  totalCostEur: number;
  cardboardWeightKg: number;
  reason: string;              // e.g. "Typical manual over-sizing (+1 box tier)"
}

export interface PackRequest {
  items: OrderItemInput[];
  carrierId: string;
  allowedBoxIds?: string[];    // Optional subset of boxes
}

export interface PpwrRescueCandidate {
  suggestedBox: BoxType;
  emptySpacePct: number;
  projectedTotalCostEur: number;
  projectedSavingsEur: number;
  rationale: string;
}

export interface PackResponse {
  carrier: CarrierTariff;
  optimized: {
    boxes: PackedBoxResult[];
    totalCostEur: number;
    totalShippingEur: number;
    totalBoxCostEur: number;
    totalCardboardKg: number;
    avgEmptySpacePct: number;
    ppwrCompliant: boolean;    // true only if ALL boxes are <= 50% empty
  };
  naiveBaseline: NaiveBaselineResult;
  savings: {
    eurPerOrder: number;
    pctSaved: number;
    cardboardSavedKg: number;
    voidSpaceReducedPct: number;
  };
  unpackedProductIds: string[];
  computeTimeMs: number;
  ppwrRescueCandidate?: PpwrRescueCandidate;
}

export interface DemoPreset {
  id: string;
  name: string;
  description: string;
  badge: string;
  carrierId: string;
  items: OrderItemInput[];
}

export interface BatchOrderInput {
  orderId: string;
  items: OrderItemInput[];
}

export interface RecommendedBoxCandidate {
  suggestedBox: BoxType;
  affectedOrdersCount: number;
  monthlySavingsEur: number;
  ppwrViolationsReduced: number;
  rationale: string;
}

export interface BatchOrderSummary {
  orderId: string;
  itemCount: number;
  items: OrderItemInput[];
  naiveBoxName: string;
  naiveCostEur: number;
  naiveEmptySpacePct: number;
  optimizedBoxNames: string[];
  optimizedCostEur: number;
  optimizedEmptySpacePct: number;
  ppwrBefore: boolean;
  ppwrAfter: boolean;
  savingsEur: number;
}

export interface BatchAuditResponse {
  carrier: CarrierTariff;
  orderCount: number;
  monthlyVolumeMultiplier: number; // e.g. scaled to 3,000 orders/month or actual batch
  currentCatalogSummary: {
    naiveTotalCostEur: number;
    optimizedTotalCostEur: number;
    immediateSavingsEur: number;
    naivePpwrFailRatePct: number;
    optimizedPpwrFailRatePct: number;
    naiveAvgEmptySpacePct: number;
    optimizedAvgEmptySpacePct: number;
    cardboardSavedKg: number;
  };
  fleetOptimization: {
    recommendations: RecommendedBoxCandidate[];
    withRecommendedTotalCostEur: number;
    additionalSavingsEur: number;
    totalSavingsVsNaiveEur: number;
    projectedMonthlySavingsEur: number; // Scaled to 3,000 orders/month (clearly labeled)
    ppwrFailRateAfterRecommendationPct: number;
    avgEmptySpaceAfterRecommendationPct: number;
    totalCardboardSavedKg: number;
    redundantBoxCodes?: string[];
    swapSuggestion?: FleetSwapSuggestion;
  };
  voidDistribution: {
    bucket: string; // "0-25%", "25-40%", "40-50%", "50-65%", "65%+"
    naiveCount: number;
    optimizedCount: number;
    recommendedCount: number;
  }[];
  orders: BatchOrderSummary[];
  computeTimeMs: number;
}

export interface CatalogResponse {
  products: Product[];
  boxes: BoxType[];
  carriers: CarrierTariff[];
}

export type PpwrShipmentStatus = 'PASS' | 'EXEMPT_ART24' | 'VIOLATION';
export type ShipmentSource = 'desktop' | 'mobile' | 'api';

export interface PackedShipmentRecord {
  id: string;
  orderId: string;
  timestamp: string;
  boxCodes: string[];
  boxCount: number;
  totalCostEur: number;
  voidSpacePct: number;
  ppwrStatus: PpwrShipmentStatus;
  exceptionId?: string | null;
  reason?: string | null;
  carrierId: string;
  source: ShipmentSource;
  operatorId?: string | null;
  cardboardSavedKg?: number;
}

export type UserRole = 'packer' | 'manager' | 'admin';

export interface AuthUser {
  id: string;
  email: string;
  role: UserRole;
  tenantId: string;
}

export interface FleetSwapSuggestion {
  addBoxCode: string;
  removeBoxCodes: string[];
  shelfSlotsDelta: number;      // negative = fewer shelf positions
  monthlySavingsEur: number;
}
