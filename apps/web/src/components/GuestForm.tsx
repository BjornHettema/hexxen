import { useState } from 'react';
import { PLAYER_COLORS, useData } from '../store/data.ts';
import { useOnline } from '../store/online.ts';
import { colorKey, useT } from '../i18n/index.ts';
import { PlusIcon } from './BrassIcons.tsx';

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
  const profiles = useData((s) => s.profiles);
  const { snapshot, profile, send, clearError } = useOnline();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const [pickedProfileId, setPickedProfileId] = useState<string | null>(null);
  if (!snapshot || snapshot.phase === 'ended') return null;

  const taken = snapshot.players.filter((p) => !p.left).map((p) => p.color);
  const usedProfileIds = new Set(
    snapshot.players
      .filter((p) => !p.left && p.profileId)
      .map((p) => p.profileId as string),
  );
  const availableProfiles = profiles.filter((p) => !usedProfileIds.has(p.id));
  const pickedProfile = pickedProfileId ? profiles.find((p) => p.id === pickedProfileId) ?? null : null;

  const selectSavedProfile = (id: string) => {
    const found = profiles.find((p) => p.id === id);
    if (!found) return;
    if (pickedProfileId === id) {
      setPickedProfileId(null);
      setName('');
      setColor(null);
      return;
    }
    setPickedProfileId(found.id);
    setName(found.name);
    setColor(taken.includes(found.color) ? null : found.color);
  };

  const add = () => {
    const clean = name.trim();
    const pick = color && !taken.includes(color) ? color : PLAYER_COLORS.find((c) => !taken.includes(c));
    if (!clean || !pick) return;
    clearError();
    send({
      t: 'addGuest',
      profile: {
        name: clean,
        color: pick,
        diceStyle: pickedProfile?.diceStyle ?? profile?.diceStyle ?? 'standard',
        pipStyle: pickedProfile?.pipStyle ?? profile?.pipStyle ?? 'pips',
        ...(pickedProfileId ? { profileId: pickedProfileId } : {}),
        ...(pickedProfile?.coasterId ? { coasterId: pickedProfile.coasterId } : {}),
        ...(pickedProfile?.coasterShape ? { coasterShape: pickedProfile.coasterShape } : {}),
        ...(pickedProfile?.coasterPhoto ? { coasterPhoto: pickedProfile.coasterPhoto } : {}),
      },
    });
    setName('');
    setColor(null);
    setPickedProfileId(null);
    setOpen(false);
    onDone?.();
  };

  if (!open) {
    return (
      <button type="button" className="btn small block" onClick={() => setOpen(true)}>
        <PlusIcon size={16} />
        {t('online.addGuest')}
      </button>
    );
  }

  return (
    <div className="well stack">
      {availableProfiles.length > 0 && (
        <div className="stack">
          <span className="kicker">{t('profiles.title')}</span>
          <div className="row">
            {availableProfiles.map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn small chip-btn"
                aria-pressed={pickedProfileId === p.id}
                style={pickedProfileId === p.id ? { borderColor: p.color, boxShadow: `0 0 0 2px ${p.color}` } : undefined}
                onClick={() => selectSavedProfile(p.id)}
              >
                <span className="dot" aria-hidden="true" style={{ background: p.color, display: 'inline-block' }} />
                {p.name}
              </button>
            ))}
          </div>
        </div>
      )}
      <input
        type="text"
        aria-label={t('online.guestName')}
        placeholder={t('online.guestName')}
        value={name}
        maxLength={16}
        onChange={(e) => {
          const next = e.target.value;
          setName(next);
          if (pickedProfile && next.trim() !== pickedProfile.name.trim()) {
            setPickedProfileId(null);
          }
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') add();
        }}
      />
      <ColorPicker taken={taken} label={t('profiles.color')} selected={color} onPick={setColor} />
      {snapshot.phase === 'playing' && <p className="muted small" style={{ margin: 0 }}>{t('online.guestNextRound')}</p>}
      <div className="row">
        <button
          type="button"
          className="btn small"
          onClick={() => {
            setOpen(false);
            setPickedProfileId(null);
          }}
        >
          {t('common.cancel')}
        </button>
        <button type="button" className="btn small primary" disabled={!name.trim()} onClick={add}>
          {t('online.add')}
        </button>
      </div>
    </div>
  );
}
