import React from 'react';
import { NaiveBaselineResult, PackedBoxResult, PpwrRescueCandidate } from '@boxfit/shared';
import { Scale, Sparkles } from 'lucide-react';
import { Dim, VoidGauge, PpwrBadge } from './ui.js';

interface ComparisonCardProps {
  naive: NaiveBaselineResult;
  optimizedBox: PackedBoxResult;
  rescueCandidate?: PpwrRescueCandidate;
  boxIndex?: number;
  totalBoxes?: number;
}

/** Side-by-side readout: what a picker would grab today vs. the engine's pick. */
export const ComparisonCard: React.FC<ComparisonCardProps> = ({
  naive,
  optimizedBox,
  rescueCandidate,
  boxIndex = 1,
  totalBoxes = 1
}) => {
  const rescueSavingsVsManual = rescueCandidate
    ? Number(Math.max(0, naive.totalCostEur - rescueCandidate.projectedTotalCostEur).toFixed(2))
    : 0;
  const rescuePctVsManual = rescueCandidate && naive.totalCostEur > 0
    ? Math.round((rescueSavingsVsManual / naive.totalCostEur) * 100)
    : 0;

  const Row: React.FC<{ label: string; a: React.ReactNode; b: React.ReactNode }> = ({ label, a, b }) => (
    <div className="grid grid-cols-[84px_1fr_1fr] items-baseline gap-2 py-2 border-t border-line/70 text-small">
      <span className="text-caption text-ink-3">{label}</span>
      <span className="text-ink-2">{a}</span>
      <span className="text-ink font-medium">{b}</span>
    </div>
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <h3 className="panel-title">
          <Scale className="w-4 h-4 text-ink-3" />
          Manual vs BoxFit
        </h3>
        {totalBoxes > 1 && <span className="chip chip-neutral">Parcel {boxIndex} of {totalBoxes}</span>}
      </div>

      <div className="px-4 pb-4 pt-3">
        <div className="grid grid-cols-[84px_1fr_1fr] gap-2 pb-2">
          <span />
          <span className="text-caption font-medium text-ink-3">Manual picker</span>
          <span className="text-caption font-semibold text-cobalt-700">BoxFit 3D</span>
        </div>

        <Row
          label="Carton"
          a={
            <span className="block min-w-0">
              <span className="box-tag">{naive.box.code}</span>
              <span className="block text-micro text-ink-3 mt-1">
                <Dim l={naive.box.lengthCm} w={naive.box.widthCm} h={naive.box.heightCm} />
              </span>
            </span>
          }
          b={
            <span className="block min-w-0">
              <span className="box-tag">{optimizedBox.box.code}</span>
              <span className="block text-micro text-ink-3 mt-1">
                <Dim l={optimizedBox.box.lengthCm} w={optimizedBox.box.widthCm} h={optimizedBox.box.heightCm} />
              </span>
            </span>
          }
        />
        <Row
          label="Total cost"
          a={<span className="figure text-h2 text-ink-2 line-through decoration-ink-4/60">€{naive.totalCostEur.toFixed(2)}</span>}
          b={<span className="figure text-h2 text-ok-700">€{optimizedBox.totalCostEur.toFixed(2)}</span>}
        />
        <Row
          label="Billable wt"
          a={<span className="tabular-nums block">{naive.billableWeightKg} kg<span className="block text-ink-4 text-micro">DIM {naive.dimWeightKg} kg</span></span>}
          b={<span className="tabular-nums block">{optimizedBox.billableWeightKg} kg<span className="block text-ink-4 text-micro">DIM {optimizedBox.dimWeightKg} kg</span></span>}
        />
        <Row
          label="Cardboard"
          a={<span className="tabular-nums">{naive.cardboardWeightKg} kg</span>}
          b={<span className="tabular-nums">{optimizedBox.box.cardboardWeightKg} kg</span>}
        />

        {/* Void comparison on a shared ruler */}
        <div className="pt-3 mt-1 border-t border-line/70 space-y-3">
          <div>
            <div className="flex items-center justify-between text-caption mb-1.5">
              <span className="text-ink-3">Manual, empty space</span>
              <span className={`font-semibold tabular-nums ${naive.emptySpacePct > 50 ? 'text-bad-700' : 'text-ink-2'}`}>
                {naive.emptySpacePct}%
              </span>
            </div>
            <VoidGauge pct={naive.emptySpacePct} label="Manual empty space" />
          </div>
          <div>
            <div className="flex items-center justify-between text-caption mb-1.5">
              <span className="text-ink-3">BoxFit, empty space</span>
              <span className={`font-semibold tabular-nums ${optimizedBox.emptySpacePct > 50 ? 'text-bad-700' : 'text-ok-700'}`}>
                {optimizedBox.emptySpacePct}%
              </span>
            </div>
            <VoidGauge pct={optimizedBox.emptySpacePct} showScale label="BoxFit empty space" />
          </div>
          <div className="flex items-center justify-between pt-1">
            <span className="text-micro text-ink-3">Manual</span>
            <PpwrBadge compliant={naive.ppwrCompliant} size="sm" />
          </div>
          <div className="flex items-center justify-between -mt-1.5">
            <span className="text-micro text-ink-3">BoxFit</span>
            <PpwrBadge compliant={optimizedBox.ppwrCompliant} size="sm" />
          </div>
        </div>

        {/* Tailored / Recommended Box "What-If" Savings Comparison */}
        {rescueCandidate && !optimizedBox.ppwrCompliant && (
          <div className="mt-3 pt-3 border-t border-line/70">
            <div className="rounded-ctl bg-ok-50/70 border border-ok-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption font-semibold text-ink flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-ok-600 shrink-0" />
                  <span>If the warehouse stocked the suggested carton:</span>
                </span>
                <span className="box-tag text-micro">
                  {rescueCandidate.suggestedBox.lengthCm}×{rescueCandidate.suggestedBox.widthCm}×{rescueCandidate.suggestedBox.heightCm} cm
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 text-center bg-white rounded-ctl p-2 border border-line/80">
                <div>
                  <div className="text-micro text-ink-3">New price</div>
                  <div className="text-small font-bold tabular-nums text-ink">
                    €{rescueCandidate.projectedTotalCostEur.toFixed(2)}
                  </div>
                </div>
                <div>
                  <div className="text-micro text-ink-3">Savings vs. manual</div>
                  <div className="text-small font-bold tabular-nums text-ok-600">
                    €{rescueSavingsVsManual.toFixed(2)} ({rescuePctVsManual}%)
                  </div>
                </div>
                <div>
                  <div className="text-micro text-ink-3">Savings vs. {optimizedBox.box.code}</div>
                  <div className="text-small font-bold tabular-nums text-cobalt-600">
                    €{rescueCandidate.projectedSavingsEur.toFixed(2)}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-micro text-ink-3">
                <span>
                  Prazan prostor: <strong className={rescueCandidate.emptySpacePct <= 50 ? 'text-ok-600' : 'text-warn-600'}>{rescueCandidate.emptySpacePct}%</strong>
                </span>
                <span className="font-semibold text-ok-600">
                  {rescueCandidate.emptySpacePct <= 50 ? 'PPWR PASS (≤50%)' : 'Article 24 (lower DIM cost)'}
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
