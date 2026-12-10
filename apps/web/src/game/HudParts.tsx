import type { DieFace } from '@hexxen/engine';
import { useT } from '../i18n/index.ts';
import { DieSvg } from '../components/ui.tsx';

export function TopViewIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="10" y="1.5" width="4" height="3.2" rx="1" fill="currentColor" />
      <rect x="10" y="19.3" width="4" height="3.2" rx="1" fill="currentColor" />
      <rect x="1.5" y="10" width="3.2" height="4" rx="1" fill="currentColor" />
      <rect x="19.3" y="10" width="3.2" height="4" rx="1" fill="currentColor" />
      <rect x="9.6" y="9.6" width="2.2" height="2.2" rx="0.5" fill="currentColor" />
      <rect x="12.4" y="12.4" width="2.2" height="2.2" rx="0.5" fill="currentColor" />
    </svg>
  );
}

export function ThrowRing({ n, label }: { n: number; label: string }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  const seg = c / 3;
  const gap = 4;
  return (
    <div className="throw-ring" role="img" aria-label={label}>
      <svg viewBox="0 0 40 40" width="44" height="44" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx="20"
            cy="20"
            r={r}
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            className={i < n ? 'on' : 'off'}
            strokeDasharray={`${seg - gap} ${c - seg + gap}`}
            strokeDashoffset={-(i * seg) + c / 4 - gap / 2}
          />
        ))}
      </svg>
      <span>
        {n}/3
      </span>
    </div>
  );
}

export function DiceChips({
  values,
  look,
  selected,
  held,
  small,
  onToggle,
}: {
  values: [DieFace, DieFace];
  look: { diceStyle: 'standard' | 'casino' | 'stone'; pipStyle: 'pips' | 'numbers' };
  selected: [boolean, boolean];
  held?: [boolean, boolean];
  small?: boolean;
  onToggle?: (i: 0 | 1) => void;
}) {
  const t = useT();
  return (
    <div className="dice-chips" role="group" aria-label={t('game.reroll')}>
      {([0, 1] as const).map((i) => (
        <button
          key={i}
          type="button"
          className={`die-chip ${held?.[i] ? 'held' : ''}`}
          aria-pressed={selected[i]}
          aria-label={String(values[i])}
          disabled={!onToggle}
          onClick={() => onToggle?.(i)}
        >
          <DieSvg value={values[i]} style={look.diceStyle} pips={look.pipStyle} size={small ? 40 : 64} />
        </button>
      ))}
    </div>
  );
}
