import { useRef, useState } from 'react';
import type { Profile } from '../lib/types.ts';
import { PLAYER_COLORS, useData } from '../store/data.ts';
import { uid } from '../lib/random.ts';
import { colorKey, useT } from '../i18n/index.ts';
import { DieSvg, Segmented } from './ui.tsx';
import { Sheet } from './Sheet.tsx';

export function ProfileDialog({
  open = true,
  profile,
  onClose,
}: {
  open?: boolean | undefined;
  profile: Profile | null;
  onClose: (saved?: Profile) => void;
}) {
  const t = useT();
  const profiles = useData((s) => s.profiles);
  const saveProfile = useData((s) => s.saveProfile);
  const [draft, setDraft] = useState<Profile>(() => profile ?? blank(profiles));
  const [prevOpen, setPrevOpen] = useState(open);
  const editSnapRef = useRef(Boolean(profile));

  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      editSnapRef.current = Boolean(profile);
      setDraft(profile ?? blank(profiles));
    }
  } else if (open) {
    editSnapRef.current = Boolean(profile);
  }
  const shownEdit = editSnapRef.current;

  const taken = new Set(profiles.filter((p) => p.id !== draft.id).map((p) => p.color));
  const allTaken = PLAYER_COLORS.every((c) => taken.has(c));

  const save = () => {
    const name = draft.name.trim();
    if (!name) return;
    const p = { ...draft, name };
    saveProfile(p);
    onClose(p);
  };

  return (
    <Sheet open={open} onClose={() => onClose()} title={shownEdit ? t('profiles.edit') : t('profiles.new')}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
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
    </Sheet>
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
