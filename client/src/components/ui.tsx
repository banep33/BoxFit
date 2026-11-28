import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, AlertTriangle, FileCheck2, X } from 'lucide-react';

/** EU PPWR (Regulation (EU) 2025/40) empty-space ceiling, in percent. */
export const PPWR_LIMIT_PCT = 50;

/** Isometric carton drawn as a die-line: solid outer cut, dashed fold. */
export const BrandMark: React.FC<{ className?: string; tone?: 'light' | 'dark' }> = ({
  className = 'w-8 h-8',
  tone = 'light'
}) => (
  <span
    className={`${className} inline-flex items-center justify-center rounded-[9px] ${
      tone === 'light' ? 'bg-inverse text-white' : 'bg-cobalt-500 text-white'
    }`}
    aria-hidden="true"
  >
    <svg viewBox="0 0 24 24" className="w-[68%] h-[68%]" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
      <path d="M12 2.8 20.5 7.4v9.2L12 21.2 3.5 16.6V7.4L12 2.8Z" />
      <path d="M3.5 7.4 12 12l8.5-4.6M12 12v9.2" strokeDasharray="2 1.6" />
      <path d="m7.8 5.1 8.5 4.6" stroke="#93AAFF" />
    </svg>
  </span>
);

/** Dimensions in engineering notation: 32 × 24 × 18 cm */
export const Dim: React.FC<{ l: number; w: number; h: number; unit?: string; className?: string }> = ({
  l,
  w,
  h,
  unit = 'cm',
  className = ''
}) => (
  <span className={`tabular-nums whitespace-nowrap ${className}`}>
    {l}
    <span className="opacity-70 mx-[0.2em]" aria-hidden="true">×</span>
    {w}
    <span className="opacity-70 mx-[0.2em]" aria-hidden="true">×</span>
    {h}
    {unit && <span className="opacity-90 ml-[0.25em]">{unit}</span>}
  </span>
);

type GaugeTone = 'auto' | 'neutral';

/**
 * The void gauge — signature element. A ruler with 10% ticks, the measured
 * empty-space share as a filled bar, and the PPWR 50% limit marked as a cut line.
 */
export const VoidGauge: React.FC<{
  pct: number;
  size?: 'sm' | 'md';
  tone?: GaugeTone;
  dark?: boolean;
  showScale?: boolean;
  label?: string;
}> = ({ pct, size = 'md', tone = 'auto', dark = false, showScale = false, label }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const over = pct > PPWR_LIMIT_PCT;
  const fill =
    tone === 'neutral'
      ? dark ? 'bg-bay-text/60' : 'bg-ink-4'
      : over
      ? 'bg-bad-500'
      : 'bg-ok-500';
  const h = size === 'sm' ? 'h-1.5' : 'h-2.5';

  return (
    <div className="w-full" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label || 'Void space'}>
      <div className="relative">
        <div className={`relative ${h} rounded-full ${dark ? 'bg-bay-3' : 'bg-paper-2'} overflow-hidden`}>
          {/* 10% ticks */}
          {size === 'md' &&
            Array.from({ length: 9 }).map((_, i) => (
              <span
                key={i}
                className={`absolute top-0 bottom-0 w-px ${dark ? 'bg-bay-line' : 'bg-surface/80'}`}
                style={{ left: `${(i + 1) * 10}%` }}
              />
            ))}
          <div
            className={`absolute inset-y-0 left-0 ${fill} rounded-full transition-[width] duration-500 ease-out`}
            style={{ width: `${clamped}%` }}
          />
        </div>
        {/* PPWR cut line overhangs the track */}
        <span
          className={`absolute -top-[3px] -bottom-[3px] w-0 border-l-[1.5px] border-dashed ${
            dark ? 'border-white/80' : 'border-ink'
          }`}
          style={{ left: `${PPWR_LIMIT_PCT}%` }}
          aria-hidden="true"
        />
      </div>
      {showScale && (
        <div className={`relative mt-1.5 h-3.5 text-micro ${dark ? 'text-bay-text' : 'text-ink-4'}`}>
          <span className="absolute left-0">0</span>
          <span
            className={`absolute -translate-x-1/2 font-semibold ${dark ? 'text-white' : 'text-ink-2'}`}
            style={{ left: `${PPWR_LIMIT_PCT}%` }}
          >
            PPWR 50%
          </span>
          <span className="absolute right-0">100</span>
        </div>
      )}
    </div>
  );
};

/** Compliance state as a single source of wording + color. */
export const PpwrBadge: React.FC<{
  compliant: boolean;
  exempt?: boolean;
  size?: 'sm' | 'md';
  dark?: boolean;
}> = ({ compliant, exempt = false, size = 'md', dark = false }) => {
  const base = size === 'sm' ? 'chip' : 'chip h-6 px-2.5 text-caption';
  if (compliant) {
    return (
      <span className={`${base} ${dark ? 'bg-ok-500/15 text-[#6EE7B7] ring-1 ring-inset ring-ok-500/30' : 'chip-ok'}`}>
        <CheckCircle2 className="w-3.5 h-3.5" /> Compliant
      </span>
    );
  }
  if (exempt) {
    return (
      <span className={`${base} ${dark ? 'bg-warn-500/15 text-[#FCD34D] ring-1 ring-inset ring-warn-500/30' : 'chip-warn'}`}>
        <FileCheck2 className="w-3.5 h-3.5" /> Exempt, Art. 24
      </span>
    );
  }
  return (
    <span className={`${base} ${dark ? 'bg-bad-500/15 text-[#FDA4AF] ring-1 ring-inset ring-bad-500/30' : 'chip-bad'}`}>
      <AlertTriangle className="w-3.5 h-3.5" /> Over 50% void
    </span>
  );
};

/** Empty / idle state with a direct next step. */
export const EmptyState: React.FC<{
  icon: React.ReactNode;
  title: string;
  hint?: React.ReactNode;
  action?: React.ReactNode;
  dark?: boolean;
  className?: string;
}> = ({ icon, title, hint, action, dark = false, className = '' }) => (
  <div className={`flex flex-col items-center justify-center text-center px-6 py-10 ${className}`}>
    <div
      className={`w-12 h-12 rounded-[12px] border border-dashed flex items-center justify-center mb-3 ${
        dark ? 'border-bay-line text-bay-text' : 'border-line-strong text-ink-4 bg-surface'
      }`}
    >
      {icon}
    </div>
    <p className={`text-small font-semibold ${dark ? 'text-white' : 'text-ink'}`}>{title}</p>
    {hint && <p className={`mt-1 text-caption max-w-xs ${dark ? 'text-bay-text' : 'text-ink-3'}`}>{hint}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

/** Swatch for SKU 3D mesh color. */
export const Swatch: React.FC<{ color: string; size?: number }> = ({ color, size = 10 }) => (
  <span
    className="inline-block shrink-0 rounded-[3px] ring-1 ring-inset ring-black/10"
    style={{ backgroundColor: color, width: size, height: size }}
    aria-hidden="true"
  />
);

/**
 * Isometric carton drawn to scale from real dimensions, with die-line folds
 * and dimension call-outs. Used to present a recommended box size.
 */
export const IsoCarton: React.FC<{ l: number; w: number; h: number; className?: string }> = ({
  l,
  w,
  h,
  className = 'w-full h-auto'
}) => {
  const c = Math.cos(Math.PI / 6);
  const s = 0.5;
  const pt = (x: number, y: number, z: number): [number, number] => [(x - y) * c, (x + y) * s - z];
  const raw = {
    t0: pt(0, 0, h), t1: pt(l, 0, h), t2: pt(l, w, h), t3: pt(0, w, h),
    b1: pt(l, 0, 0), b2: pt(l, w, 0), b3: pt(0, w, 0)
  };
  const xs = Object.values(raw).map(p => p[0]);
  const ys = Object.values(raw).map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const W = 240, H = 180, pad = 34;
  const k = Math.min((W - pad * 2) / (maxX - minX), (H - pad * 2) / (maxY - minY));
  const ox = (W - (maxX - minX) * k) / 2 - minX * k;
  const oy = (H - (maxY - minY) * k) / 2 - minY * k;
  const P = (p: [number, number]) => [p[0] * k + ox, p[1] * k + oy] as [number, number];
  const p = Object.fromEntries(Object.entries(raw).map(([key, v]) => [key, P(v)])) as Record<keyof typeof raw, [number, number]>;
  const poly = (...pts: [number, number][]) => pts.map(q => q.join(',')).join(' ');
  const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const mL = mid(p.b2, p.b1), mW = mid(p.b3, p.b2), mH = mid(p.t1, p.b1);

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={`Carton ${l} by ${w} by ${h} cm`}>
      <polygon points={poly(p.t0, p.t1, p.t2, p.t3)} fill="#F2E4D0" stroke="#7A5222" strokeWidth="1.2" strokeLinejoin="round" />
      <polygon points={poly(p.t3, p.t2, p.b2, p.b3)} fill="#DDB88A" stroke="#7A5222" strokeWidth="1.2" strokeLinejoin="round" />
      <polygon points={poly(p.t2, p.t1, p.b1, p.b2)} fill="#C4955A" stroke="#7A5222" strokeWidth="1.2" strokeLinejoin="round" />
      {/* flap fold + tape seam */}
      <line x1={mid(p.t0, p.t3)[0]} y1={mid(p.t0, p.t3)[1]} x2={mid(p.t1, p.t2)[0]} y2={mid(p.t1, p.t2)[1]} stroke="#7A5222" strokeWidth="1" strokeDasharray="4 3" />
      {/* dimension call-outs */}
      <g fontFamily="Archivo, sans-serif" fontSize="11" fontWeight="700" fill="#FFFFFF">
        <text x={mL[0] + 10} y={mL[1] + 16} textAnchor="start">{l} cm</text>
        <text x={mW[0] - 10} y={mW[1] + 16} textAnchor="end">{w} cm</text>
        <text x={mH[0] + 12} y={mH[1] + 4} textAnchor="start">{h} cm</text>
      </g>
    </svg>
  );
};

/** Dialog shell: bottom sheet on phones, centered card from sm up. Escape and backdrop close it; focus is trapped and restored. */
export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}> = ({ open, onClose, title, subtitle, icon, children, footer, maxWidth = 'sm:max-w-lg' }) => {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusable = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter(el => el.offsetParent !== null);

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusable();
      if (items.length === 0) {
        e.preventDefault();
        panelRef.current?.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey && (active === first || active === panelRef.current)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (!panelRef.current?.contains(document.activeElement)) panelRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prevOverflow;
      // Return focus to whatever opened the dialog, so keyboard users keep their place.
      if (opener?.isConnected) opener.focus();
    };
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="modal-backdrop" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" className={`modal ${maxWidth} focus:outline-none`}>
        <div className="flex items-start gap-3 px-5 pt-5 pb-4 border-b border-line">
          {icon && (
            <span className="w-9 h-9 rounded-ctl bg-paper border border-line flex items-center justify-center text-ink-2 shrink-0">
              {icon}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <h3 className="text-h2 font-semibold text-ink">{title}</h3>
            {subtitle && <p className="text-caption text-ink-3 mt-0.5">{subtitle}</p>}
          </div>
          <button onClick={onClose} className="icon-btn -mr-1.5 -mt-1" aria-label="Close">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 px-5 py-3.5 border-t border-line bg-paper/40 rounded-b-[18px] pb-safe sm:pb-3.5">{footer}</div>}
      </div>
    </div>,
    document.body
  );
};

/** Re-mounts its child on change so the old icon blurs out as the new one blurs in. */
export const SwapIcon: React.FC<{ swapKey: string; children: React.ReactNode }> = ({ swapKey, children }) => (
  <span key={swapKey} className="icon-swap inline-flex" aria-hidden="true">
    {children}
  </span>
);
