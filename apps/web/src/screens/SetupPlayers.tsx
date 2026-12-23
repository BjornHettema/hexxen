import { useState } from 'react';
import type { Profile } from '../lib/types.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { joinNames, useT } from '../i18n/index.ts';
import { DieSvg, TopBar } from '../components/ui.tsx';
import { ProfileDialog } from '../components/ProfileDialog.tsx';
import { CheckIcon, EditIcon, GamesDice, PlusIcon } from '../components/BrassIcons.tsx';
import { fillSeats } from '../lib/table.ts';

export function SetupPlayers() {
  const t = useT();
  const { go, draftPlayers, setDraftPlayers, setDraftTable } = useApp();
  const { profiles, tables, lastSetup, settings, setLastSetup } = useData();
  const startGame = useGame((s) => s.start);
  const [dialog, setDialog] = useState<{ open: boolean; profile: Profile | null }>({ open: false, profile: null });

  const selected = draftPlayers.filter((id) => profiles.some((p) => p.id === id));
  const selectedProfiles = profiles.filter((p) => selected.includes(p.id));
  const sameColor = selectedProfiles
    .filter((p) => selectedProfiles.some((q) => q.id !== p.id && q.color === p.color))
    .map((p) => p.name);
  const toggle = (id: string) =>
    setDraftPlayers(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);

  const lastTable = lastSetup?.tableId ? tables.find((x) => x.id === lastSetup.tableId) : undefined;
  const lastPlayers = (lastSetup?.profileIds ?? [])
    .map((id) => profiles.find((p) => p.id === id))
    .filter((p): p is Profile => !!p);
  const canQuick =
    !!lastTable && lastPlayers.length >= 2 && lastPlayers.every((p) => lastTable.seats[p.id] !== undefined);

  const quickStart = () => {
    if (!lastTable) return;
    const table = { ...lastTable, seats: fillSeats(lastTable.seats, lastPlayers.map((p) => p.id)) };
    setLastSetup({ profileIds: lastPlayers.map((p) => p.id), tableId: lastTable.id });
    startGame(lastPlayers, table);
    go('game');
  };

  return (
    <main className="screen">
      <TopBar title={t('setup.players.title')} onBack={() => go('play')} />
      <p className="kicker" style={{ margin: 0 }}>
        {t('setup.step', { n: 1 })}
      </p>

      {canQuick && lastTable && (
        <button type="button" className="btn block well" style={{ textAlign: 'left', display: 'block' }} onClick={quickStart}>
          <div className="row" style={{ gap: 8 }}>
            <GamesDice size={18} />
            <strong>{t('setup.same')}</strong>
          </div>
          <div className="muted small" style={{ marginTop: 4 }}>
            {t('setup.sameHint', {
              players: joinNames(settings.lang, lastPlayers.map((p) => p.name)),
              table: lastTable.name,
            })}
          </div>
        </button>
      )}

      <ul className="list" role="group" aria-label={t('setup.players.title')}>
        {profiles.map((p) => {
          const on = selected.includes(p.id);
          return (
            <li key={p.id} className="row" style={{ gap: 8, alignItems: 'center' }}>
              <button
                type="button"
                role="checkbox"
                aria-checked={on}
                className="player-row selectable grow"
                style={{ width: 'auto' }}
                onClick={() => toggle(p.id)}
              >
                <span className="dot" style={{ background: p.color }} aria-hidden="true" />
                <span className="grow" style={{ textAlign: 'left' }}>{p.name}</span>
                <DieSvg value={3} style={p.diceStyle} pips={p.pipStyle} size={30} />
                <span aria-hidden="true" style={{ width: 24, display: 'grid', placeItems: 'center', color: 'var(--enamel-amber-hi)' }}>
                  {on ? <CheckIcon size={18} /> : null}
                </span>
              </button>
              <button
                type="button"
                className="icon-btn"
                aria-label={t('profiles.editNamed', { name: p.name })}
                onClick={() => setDialog({ open: true, profile: p })}
              >
                <EditIcon size={18} />
              </button>
            </li>
          );
        })}
      </ul>

      <button type="button" className="btn block" onClick={() => setDialog({ open: true, profile: null })}>
        <PlusIcon size={18} />
        {t('profiles.new')}
      </button>

      {sameColor.length > 0 && (
        <p className="muted small" role="status" style={{ margin: 0, color: 'var(--enamel-amber-hi)' }}>
          {t('setup.players.sameColor', { names: joinNames(settings.lang, sameColor) })}
        </p>
      )}

      <div className="grow" />
      <div className="bottom-actions" style={{ flexDirection: 'column' }}>
        <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
          {selected.length < 2 ? t('setup.players.min') : t('setup.players.selected', { n: selected.length })}
        </p>
        <button
          type="button"
          className="btn primary big block"
          disabled={selected.length < 2}
          onClick={() => {
            setDraftTable(null);
            go('setupTable');
          }}
        >
          {t('common.next')}
        </button>
      </div>

      <ProfileDialog
        open={dialog.open}
        profile={dialog.profile}
        onClose={(saved) => {
          const creating = dialog.profile === null;
          setDialog({ open: false, profile: null });
          if (creating && saved && !selected.includes(saved.id)) setDraftPlayers([...selected, saved.id]);
        }}
      />
    </main>
  );
}
