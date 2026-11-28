import React from 'react';
import { NaiveBaselineResult, PackedBoxResult } from '@boxfit/shared';
import { AlertCircle, CheckCircle, ShieldAlert } from 'lucide-react';

interface ComparisonCardProps {
  naive: NaiveBaselineResult;
  optimizedBox: PackedBoxResult;
  boxIndex?: number;
  totalBoxes?: number;
}

export const ComparisonCard: React.FC<ComparisonCardProps> = ({
  naive,
  optimizedBox,
  boxIndex = 1,
  totalBoxes = 1
}) => {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-4">
      <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
        <h3 className="font-semibold text-slate-900 text-sm">
          Today (Manual) vs. BoxFit 3D
        </h3>
        {totalBoxes > 1 && (
          <span className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full font-medium">
            Box {boxIndex} of {totalBoxes}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3">
        {/* Manual Packing Column */}
        <div className="bg-slate-50 rounded-lg p-3 border border-slate-200/80 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">
              Manual Picker
            </span>
            <span className="text-[10px] bg-slate-200 text-slate-600 px-1.5 py-0.5 rounded">
              Baseline
            </span>
          </div>

          <div>
            <div className="font-bold text-slate-900 text-sm truncate">{naive.box.name}</div>
            <div className="text-[11px] text-slate-500">
              {naive.box.lengthCm}×{naive.box.widthCm}×{naive.box.heightCm} cm
            </div>
          </div>

          <div className="pt-1 border-t border-slate-200 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Total Cost:</span>
              <span className="font-bold text-slate-900">€{naive.totalCostEur.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Billable Wt:</span>
              <span className="text-slate-600">{naive.billableWeightKg} kg (DIM: {naive.dimWeightKg}kg)</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Cardboard:</span>
              <span className="text-slate-600">{naive.cardboardWeightKg} kg</span>
            </div>
          </div>

          {/* Void Ratio Progress Bar */}
          <div className="pt-2">
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-500">Void Space:</span>
              <span className={`font-semibold ${naive.emptySpacePct > 50 ? 'text-rose-600' : 'text-slate-700'}`}>
                {naive.emptySpacePct}%
              </span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden relative">
              <div
                className={`h-full transition-all duration-300 ${
                  naive.emptySpacePct > 50 ? 'bg-rose-500' : 'bg-amber-400'
                }`}
                style={{ width: `${Math.min(100, naive.emptySpacePct)}%` }}
              />
              {/* 50% Threshold marker */}
              <div className="absolute top-0 bottom-0 left-1/2 w-0.5 bg-rose-700 z-10 opacity-75" title="EU PPWR 50% Limit" />
            </div>
            <div className="flex items-center gap-1 mt-1 text-[10px]">
              {naive.ppwrCompliant ? (
                <span className="text-emerald-700 inline-flex items-center gap-0.5">
                  <CheckCircle className="w-3 h-3" /> PPWR PASS
                </span>
              ) : (
                <span className="text-rose-600 font-semibold inline-flex items-center gap-0.5">
                  <ShieldAlert className="w-3 h-3" /> PPWR FAIL (&gt;50%)
                </span>
              )}
            </div>
          </div>
        </div>

        {/* BoxFit 3D Column */}
        <div className="bg-indigo-50/50 rounded-lg p-3 border border-indigo-200 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-indigo-700 uppercase tracking-wider">
              BoxFit 3D
            </span>
            <span className="text-[10px] bg-indigo-600 text-white font-semibold px-1.5 py-0.5 rounded">
              Optimal
            </span>
          </div>

          <div>
            <div className="font-bold text-slate-900 text-sm truncate">{optimizedBox.box.name}</div>
            <div className="text-[11px] text-slate-500">
              {optimizedBox.box.lengthCm}×{optimizedBox.box.widthCm}×{optimizedBox.box.heightCm} cm
            </div>
          </div>

          <div className="pt-1 border-t border-indigo-100 space-y-1 text-xs">
            <div className="flex justify-between">
              <span className="text-slate-500">Total Cost:</span>
              <span className="font-bold text-emerald-600">€{optimizedBox.totalCostEur.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Billable Wt:</span>
              <span className="text-slate-600">{optimizedBox.billableWeightKg} kg (DIM: {optimizedBox.dimWeightKg}kg)</span>
            </div>
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-400">Cardboard:</span>
              <span className="text-slate-600">{optimizedBox.box.cardboardWeightKg} kg</span>
            </div>
          </div>

          {/* Void Ratio Progress Bar */}
          <div className="pt-2">
            <div className="flex justify-between text-[11px] mb-1">
              <span className="text-slate-500">Void Space:</span>
              <span className={`font-semibold ${optimizedBox.ppwrCompliant ? 'text-emerald-600' : 'text-rose-600'}`}>
                {optimizedBox.emptySpacePct}%
              </span>
            </div>
            <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden relative">
              <div
                className={`h-full transition-all duration-300 ${
                  optimizedBox.ppwrCompliant ? 'bg-emerald-500' : 'bg-rose-500'
                }`}
                style={{ width: `${Math.min(100, optimizedBox.emptySpacePct)}%` }}
              />
              <div className="absolute top-0 bottom-0 left-1/2 w-0.5 bg-rose-700 z-10 opacity-75" title="EU PPWR 50% Limit" />
            </div>
            <div className="flex items-center gap-1 mt-1 text-[10px]">
              {optimizedBox.ppwrCompliant ? (
                <span className="text-emerald-700 font-semibold inline-flex items-center gap-0.5">
                  <CheckCircle className="w-3 h-3" /> PPWR PASS (≤50%)
                </span>
              ) : (
                <span className="text-rose-600 font-semibold inline-flex items-center gap-0.5">
                  <AlertCircle className="w-3 h-3" /> PPWR FAIL
                </span>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
