import type { ReactNode } from 'react';
import type { DieFace } from '@hexxen/engine';
import type { DiceStyle, PipStyle } from '../lib/types.ts';
import { useT } from '../i18n/index.ts';
import { ArrowBackIcon } from './BrassIcons.tsx';

export function TopBar({ title, onBack, right }: { title: string; onBack?: () => void; right?: ReactNode }) {
  const t = useT();
  return (
    <header className="topbar">
      {onBack ? (
        <button type="button" className="icon-btn" onClick={onBack} aria-label={t('common.back')}>
          <ArrowBackIcon size={20} />
        </button>
      ) : (
        <span className="topbar-spacer" aria-hidden="true" />
      )}
      <h1>{title}</h1>
      {right ?? <span className="topbar-spacer" aria-hidden="true" />}
    </header>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Switch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="switch-row">
      <span>{label}</span>
      <input type="checkbox" role="switch" className="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

const PIP_LAYOUT: Record<DieFace, [number, number][]> = {
  1: [[0.5, 0.5]],
  2: [
    [0.27, 0.27],
    [0.73, 0.73],
  ],
  3: [
    [0.27, 0.27],
    [0.5, 0.5],
    [0.73, 0.73],
  ],
  4: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  5: [
    [0.27, 0.27],
    [0.73, 0.27],
    [0.5, 0.5],
    [0.27, 0.73],
    [0.73, 0.73],
  ],
  6: [
    [0.27, 0.25],
    [0.73, 0.25],
    [0.27, 0.5],
    [0.73, 0.5],
    [0.27, 0.75],
    [0.73, 0.75],
  ],
};

export { PIP_LAYOUT };

export const DICE_LOOK: Record<DiceStyle, { body: string; pip: string; edge: string; radius: number }> = {
  standard: { body: '#f4f0e6', pip: '#16110c', edge: '#cfc6b4', radius: 18 },
  casino: { body: '#c21530', pip: '#ffffff', edge: '#7a0d1e', radius: 6 },
  stone: { body: '#8d877b', pip: '#2a2420', edge: '#5f5a50', radius: 12 },
};

export function DieSvg({
  value,
  style,
  pips,
  size = 64,
}: {
  value: DieFace;
  style: DiceStyle;
  pips: PipStyle;
  size?: number;
}) {
  const look = DICE_LOOK[style];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true">
      <rect x="3" y="3" width="94" height="94" rx={look.radius} fill={look.body} stroke={look.edge} strokeWidth="3" />
      {pips === 'pips' ? (
        PIP_LAYOUT[value].map(([x, y], i) => <circle key={i} cx={x * 100} cy={y * 100} r="9" fill={look.pip} />)
      ) : (
        <text
          x="50"
          y="52"
          textAnchor="middle"
          dominantBaseline="central"
          fontSize="58"
          fontWeight="700"
          fontFamily="Georgia, serif"
          fill={look.pip}
          textDecoration={value === 6 ? 'underline' : undefined}
        >
          {value}
        </text>
      )}
    </svg>
  );
}

function TurnIcon({ ccw }: { ccw: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ccw ? (
        <>
          <path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" />
          <path d="M3 3v5h5" />
        </>
      ) : (
        <>
          <path d="M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8" />
          <path d="M21 3v5h-5" />
        </>
      )}
    </svg>
  );
}

export function DirectionSwitch({
  value,
  onChange,
  label,
  cwLabel,
  ccwLabel,
}: {
  value: 'cw' | 'ccw';
  onChange: (v: 'cw' | 'ccw') => void;
  label: string;
  cwLabel: string;
  ccwLabel: string;
}) {
  const ccw = value === 'ccw';
  return (
    <button
      type="button"
      role="switch"
      aria-checked={ccw}
      aria-label={`${label}: ${ccw ? ccwLabel : cwLabel}`}
      className="direction-switch"
      onClick={() => onChange(ccw ? 'cw' : 'ccw')}
    >
      <span className="slider" aria-hidden="true" style={{ transform: ccw ? 'translateX(100%)' : 'none' }} />
      <span className={`half ${ccw ? '' : 'on'}`} title={cwLabel}>
        <TurnIcon ccw={false} />
      </span>
      <span className={`half ${ccw ? 'on' : ''}`} title={ccwLabel}>
        <TurnIcon ccw />
      </span>
    </button>
  );
}
