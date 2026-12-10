import { useState } from 'react';
import { PLAYER_COLORS } from '../store/data.ts';
import { useOnline } from '../store/online.ts';
import { colorKey, useT } from '../i18n/index.ts';

export function ColorPicker({
  taken,
  onPick,
  label,
  selected = null,
}: {
  taken: string[];
  onPick: (c: string) => void;
  label: string;
  selected?: string | null;
}) {
  const t = useT();
  return (
    <div className="swatches" role="radiogroup" aria-label={label}>
      {PLAYER_COLORS.map((c, i) => {
        const used = taken.includes(c);
        return (
          <button
            key={c}
            type="button"
            className="swatch"
            style={{ background: c }}
            disabled={used}
            aria-pressed={selected === c}
            aria-label={used ? t('profiles.colorTaken', { color: t(colorKey(i)) }) : t(colorKey(i))}
            onClick={() => onPick(c)}
          />
        );
      })}
    </div>
  );
}

export function GuestForm({ onDone }: { onDone?: () => void }) {
  const t = useT();
  const { snapshot, profile, send, clearError } = useOnline();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  if (!snapshot || snapshot.phase === 'ended') return null;

  const taken = snapshot.players.filter((p) => !p.left).map((p) => p.color);

  const add = () => {
    const clean = name.trim();
    const pick = color && !taken.includes(color) ? color : PLAYER_COLORS.find((c) => !taken.includes(c));
    if (!clean || !pick) return;
    clearError();
    send({
      t: 'addGuest',
      profile: { name: clean, color: pick, diceStyle: profile?.diceStyle ?? 'standard', pipStyle: profile?.pipStyle ?? 'pips' },
    });
    setName('');
    setColor(null);
    setOpen(false);
    onDone?.();
  };

  if (!open) {
    return (
      <button type="button" className="btn small block" onClick={() => setOpen(true)}>
        + {t('online.addGuest')}
      </button>
    );
  }

  return (
    <div className="stack">
      <input
        type="text"
        aria-label={t('online.guestName')}
        placeholder={t('online.guestName')}
        value={name}
        maxLength={16}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add();
        }}
      />
      <ColorPicker taken={taken} label={t('profiles.color')} selected={color} onPick={setColor} />
      {snapshot.phase === 'playing' && <p className="muted small" style={{ margin: 0 }}>{t('online.guestNextRound')}</p>}
      <div className="row">
        <button type="button" className="btn small" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </button>
        <button type="button" className="btn small primary" disabled={!name.trim()} onClick={add}>
          {t('online.add')}
        </button>
      </div>
    </div>
  );
}
