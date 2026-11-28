import React from 'react';
import { NaiveBaselineResult, PackedBoxResult } from '@boxfit/shared';
import { Scale } from 'lucide-react';
import { Dim, VoidGauge, PpwrBadge } from './ui.js';

interface ComparisonCardProps {
  naive: NaiveBaselineResult;
  optimizedBox: PackedBoxResult;
  boxIndex?: number;
  totalBoxes?: number;
}

/** Side-by-side readout: what a picker would grab today vs. the engine's pick. */
export const ComparisonCard: React.FC<ComparisonCardProps> = ({
  naive,
  optimizedBox,
  boxIndex = 1,
  totalBoxes = 1
}) => {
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
          <span className="text-caption font-semibold text-cobalt-600">BoxFit 3D</span>
        </div>

        <Row
          label="Carton"
          a={
            <span className="block min-w-0">
              <span className="box-tag opacity-80">{naive.box.code}</span>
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
          b={<span className="figure text-h2 text-ok-600">€{optimizedBox.totalCostEur.toFixed(2)}</span>}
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
              <span className={`font-semibold tabular-nums ${naive.emptySpacePct > 50 ? 'text-bad-600' : 'text-ink-2'}`}>
                {naive.emptySpacePct}%
              </span>
            </div>
            <VoidGauge pct={naive.emptySpacePct} label="Manual empty space" />
          </div>
          <div>
            <div className="flex items-center justify-between text-caption mb-1.5">
              <span className="text-ink-3">BoxFit, empty space</span>
              <span className={`font-semibold tabular-nums ${optimizedBox.emptySpacePct > 50 ? 'text-bad-600' : 'text-ok-600'}`}>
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
      </div>
    </section>
  );
};
