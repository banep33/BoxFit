import React from 'react';
import { PackResponse } from '@boxfit/shared';
import { CheckCircle2, AlertTriangle, TrendingDown, Package, Coins } from 'lucide-react';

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
    <div className="grid grid-cols-2 md:grid-cols-4 gap-3 bg-white p-3.5 rounded-xl border border-slate-200 shadow-sm">
      {/* 1. Total Cost */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
          <Coins className="w-5 h-5" />
        </div>
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Total Cost</div>
          <div className="text-xl font-bold text-slate-900 leading-tight">
            €{optimized.totalCostEur.toFixed(2)}
          </div>
          <div className="text-[11px] text-slate-500">
            Ship: €{optimized.totalShippingEur} | Box: €{optimized.totalBoxCostEur}
          </div>
        </div>
      </div>

      {/* 2. Savings vs. Manual */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-100 flex items-center justify-center text-emerald-600 shrink-0">
          <TrendingDown className="w-5 h-5" />
        </div>
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Savings vs Manual</div>
          <div className="text-xl font-bold text-emerald-600 leading-tight">
            €{savings.eurPerOrder.toFixed(2)}
            <span className="text-xs font-semibold ml-1">({savings.pctSaved}%)</span>
          </div>
          <div className="text-[11px] text-slate-500">
            Cardboard: -{savings.cardboardSavedKg} kg
          </div>
        </div>
      </div>

      {/* 3. Void Space */}
      <div className="flex items-center gap-3">
        <div className="w-9 h-9 rounded-lg bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 shrink-0">
          <Package className="w-5 h-5" />
        </div>
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">Void Space</div>
          <div className="text-xl font-bold text-slate-900 leading-tight">
            {optimized.avgEmptySpacePct}%
          </div>
          <div className="text-[11px] text-slate-500">
            Reduced by {savings.voidSpaceReducedPct}%
          </div>
        </div>
      </div>

      {/* 4. EU PPWR Badge */}
      <div className="flex items-center gap-3">
        <div
          className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
            optimized.ppwrCompliant
              ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
              : isExceptionLogged
              ? 'bg-amber-50 border-amber-200 text-amber-600'
              : 'bg-rose-50 border-rose-200 text-rose-600'
          }`}
        >
          {optimized.ppwrCompliant || isExceptionLogged ? (
            <CheckCircle2 className="w-5 h-5" />
          ) : (
            <AlertTriangle className="w-5 h-5" />
          )}
        </div>
        <div>
          <div className="text-[11px] font-medium uppercase tracking-wider text-slate-500">EU PPWR (≤50%)</div>
          <div>
            {optimized.ppwrCompliant ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-emerald-100 text-emerald-800">
                COMPLIANT (PASS)
              </span>
            ) : isExceptionLogged ? (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-amber-100 text-amber-900 border border-amber-300">
                EXEMPT (ČLAN 24)
              </span>
            ) : (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-bold bg-rose-100 text-rose-800">
                VIOLATION (&gt;50%)
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-500">
            {isExceptionLogged && exceptionId ? exceptionId : 'Uredba (EU) 2025/40'}
          </div>
        </div>
      </div>
    </div>
  );
};
