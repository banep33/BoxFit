import React from 'react';
import { ShieldAlert, ArrowUpFromLine } from 'lucide-react';
import { Dim } from './ui.js';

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
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="chip chip-neutral">
        <Dim l={lengthCm} w={widthCm} h={heightCm} />
      </span>
      {weightKg !== undefined && <span className="chip chip-neutral tabular-nums">{weightKg} kg</span>}
      {fragile && (
        <span className="chip chip-warn">
          <ShieldAlert className="w-3 h-3" />
          Fragile
        </span>
      )}
      {uprightOnly && (
        <span className="chip chip-cobalt">
          <ArrowUpFromLine className="w-3 h-3" />
          Upright
        </span>
      )}
    </div>
  );
};
