import React from 'react';
import { ShieldAlert, ArrowUpCircle } from 'lucide-react';

interface ItemBadgeProps {
  fragile?: boolean;
  uprightOnly?: boolean;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  weightKg?: number;
}

export const ItemBadge: React.FC<ItemBadgeProps> = ({
  fragile,
  uprightOnly,
  lengthCm,
  widthCm,
  heightCm,
  weightKg
}) => {
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-medium">
      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
        {lengthCm}×{widthCm}×{heightCm} cm
      </span>
      {weightKg !== undefined && (
        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
          {weightKg} kg
        </span>
      )}
      {fragile && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
          <ShieldAlert className="w-3 h-3 text-amber-600" />
          Fragile
        </span>
      )}
      {uprightOnly && (
        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-50 text-blue-800 border border-blue-200">
          <ArrowUpCircle className="w-3 h-3 text-blue-600" />
          Upright
        </span>
      )}
    </div>
  );
};
