import { useEffect, useRef, useState } from 'react';
import type { Profile } from '../lib/types.ts';
import { PLAYER_COLORS, useData } from '../store/data.ts';
import { uid } from '../lib/random.ts';
import { colorKey, useT } from '../i18n/index.ts';
import { DieSvg, Segmented } from './ui.tsx';

export function ProfileDialog({ profile, onClose }: { profile: Profile | null; onClose: (saved?: Profile) => void }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  const profiles = useData((s) => s.profiles);
  const saveProfile = useData((s) => s.saveProfile);
  const [draft, setDraft] = useState<Profile>(() => profile ?? blank(profiles));
  const taken = new Set(profiles.filter((p) => p.id !== draft.id).map((p) => p.color));
  const allTaken = PLAYER_COLORS.every((c) => taken.has(c));

  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const save = () => {
    const name = draft.name.trim();
    if (!name) return;
    const p = { ...draft, name };
    saveProfile(p);
    onClose(p);
  };

  return (
    <dialog ref={ref} aria-labelledby="profile-title" onClose={() => onClose()}>
      <form
        className="stack"
        method="dialog"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <h1 id="profile-title" style={{ fontSize: '1.4rem' }}>
          {profile ? t('profiles.edit') : t('profiles.new')}
        </h1>
        <label className="field">
          {t('profiles.name')}
          <input
            type="text"
            autoFocus
            maxLength={16}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            autoComplete="off"
          />
        </label>
        <div className="field" role="group" aria-label={t('profiles.color')}>
          <span>{t('profiles.color')}</span>
          <div className="swatches">
            {PLAYER_COLORS.map((c, i) => {
              const blocked = taken.has(c) && !allTaken && draft.color !== c;
              return (
                <button
                  key={c}
                  type="button"
                  className="swatch"
                  style={{ background: c }}
                  aria-label={blocked ? t('profiles.colorTaken', { color: t(colorKey(i)) }) : t(colorKey(i))}
                  aria-pressed={draft.color === c}
                  disabled={blocked}
                  onClick={() => setDraft({ ...draft, color: c })}
                />
              );
            })}
          </div>
        </div>
        <div className="field">
          <span>{t('profiles.dice')}</span>
          <Segmented
            label={t('profiles.dice')}
            value={draft.diceStyle}
            onChange={(diceStyle) => setDraft({ ...draft, diceStyle })}
            options={[
              { value: 'standard', label: t('dice.standard') },
              { value: 'casino', label: t('dice.casino') },
              { value: 'stone', label: t('dice.stone') },
            ]}
          />
        </div>
        <div className="field">
          <span>{t('profiles.pips')}</span>
          <Segmented
            label={t('profiles.pips')}
            value={draft.pipStyle}
            onChange={(pipStyle) => setDraft({ ...draft, pipStyle })}
            options={[
              { value: 'pips', label: t('pips.pips') },
              { value: 'numbers', label: t('pips.numbers') },
            ]}
          />
        </div>
        <div className="row" aria-hidden="true" style={{ justifyContent: 'center', padding: '6px 0' }}>
          <DieSvg value={6} style={draft.diceStyle} pips={draft.pipStyle} size={56} />
          <DieSvg value={2} style={draft.diceStyle} pips={draft.pipStyle} size={56} />
        </div>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn ghost" onClick={() => onClose()}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn primary" disabled={!draft.name.trim()}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </dialog>
  );
}

function blank(profiles: Profile[]): Profile {
  const used = new Set(profiles.map((p) => p.color));
  return {
    id: uid(),
    name: '',
    color: PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[profiles.length % PLAYER_COLORS.length]!,
    diceStyle: 'standard',
    pipStyle: 'pips',
    createdAt: Date.now(),
  };
}
