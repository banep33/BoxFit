import React from 'react';
import { PackResponse } from '@boxfit/shared';
import { VoidGauge, PpwrBadge } from './ui.js';

interface PackKpiBarProps {
  packResponse: PackResponse;
  isExceptionLogged?: boolean;
  exceptionId?: string | null;
}

export const PackKpiBar: React.FC<PackKpiBarProps> = ({
  packResponse,
  isExceptionLogged = false,
  exceptionId = null
}) => {
  const { optimized, savings } = packResponse;

  return (
    <div className="panel grid grid-cols-2 md:grid-cols-[minmax(0,0.9fr)_minmax(0,0.9fr)_minmax(0,1.6fr)] overflow-hidden">
      {/* Total cost */}
      <div className="p-3.5 sm:px-4 border-r border-b md:border-b-0 border-line">
        <div className="text-caption text-ink-3">Total cost</div>
        <div className="figure text-display text-ink mt-1">€{optimized.totalCostEur.toFixed(2)}</div>
        <div className="text-micro text-ink-3 mt-1">
          Shipping €{optimized.totalShippingEur}, carton €{optimized.totalBoxCostEur}
        </div>
      </div>

      {/* Savings */}
      <div className="p-3.5 sm:px-4 border-b md:border-b-0 md:border-r border-line">
        <div className="text-caption text-ink-3">Saved vs manual</div>
        <div className="flex items-baseline gap-1.5 mt-1">
          <span className="figure text-display text-ok-700">€{savings.eurPerOrder.toFixed(2)}</span>
          <span className="text-small font-semibold text-ok-700">−{savings.pctSaved}%</span>
        </div>
        <div className="text-micro text-ink-3 mt-1">{savings.cardboardSavedKg} kg less cardboard</div>
      </div>

      {/* Empty space + PPWR verdict */}
      <div className="col-span-2 md:col-span-1 p-3.5 sm:px-4">
        <div className="flex items-center justify-between gap-2">
          <span className="text-caption text-ink-3">Empty space, EU PPWR limit 50%</span>
          <span data-testid="kpi-ppwr">
            <PpwrBadge compliant={optimized.ppwrCompliant} exempt={isExceptionLogged} size="sm" />
          </span>
        </div>
        <div className="flex items-center gap-4 mt-1">
          <span className={`figure text-display shrink-0 ${optimized.ppwrCompliant ? 'text-ink' : 'text-bad-700'}`}>
            {optimized.avgEmptySpacePct}%
          </span>
          <div className="flex-1 pt-1.5">
            <VoidGauge pct={optimized.avgEmptySpacePct} showScale />
          </div>
        </div>
        <div className="text-micro text-ink-3 mt-1 tabular-nums">
          {isExceptionLogged && exceptionId
            ? `Exception ${exceptionId}`
            : `${savings.voidSpaceReducedPct}% less than manual packing`}
        </div>
      </div>
    </div>
  );
};
