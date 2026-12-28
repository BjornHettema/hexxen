import { useEffect, useMemo, useRef, useState } from 'react';
import { set as idbSet } from 'idb-keyval';
import type { Profile, TableConfig } from '../lib/types.ts';
import { ensurePlayerIdentity } from '../lib/playerIdentity.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { profileSpec, useOnline } from '../store/online.ts';
import { joinNames, useT } from '../i18n/index.ts';
import { DieSvg, DirectionSwitch, Segmented, TopBar } from '../components/ui.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { ProfileDialog } from '../components/ProfileDialog.tsx';
import { TableEditor } from '../components/TableEditor.tsx';
import { LocationField } from '../components/LocationField.tsx';
import { DEFAULT_ROUND_DECAL_ID, ROUND_DECAL_CATALOG } from '../lib/artCatalog.ts';
import { CheckIcon, EditIcon, GamesDice, LinkIcon, PlusIcon } from '../components/BrassIcons.tsx';
import { LIMITS, fillSeats } from '../lib/table.ts';
import { uid } from '../lib/random.ts';

function SaveTableDialog({
  open,
  initial,
  onSave,
  onClose,
}: {
  open: boolean;
  initial: string;
  onSave: (name: string) => void;
  onClose: () => void;
}) {
  const t = useT();
  const [name, setName] = useState(initial);
  const wasOpenRef = useRef(open);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setName(initial);
    }
    wasOpenRef.current = open;
  }, [open, initial]);

  return (
    <Sheet open={open} onClose={onClose} title={t('setup.table.saveTitle')}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSave(name.trim());
        }}
      >
        <label className="field">
          {t('setup.table.name')}
          <input
            type="text"
            autoFocus
            autoComplete="off"
            maxLength={32}
            placeholder={t('setup.table.namePlaceholder')}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="button" className="btn ghost" onClick={onClose}>
            {t('common.cancel')}
          </button>
          <button type="submit" className="btn primary" disabled={!name.trim()}>
            {t('common.save')}
          </button>
        </div>
      </form>
    </Sheet>
  );
}

function SaveIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
      <path d="M5 3h11l3 3v15H5z" />
      <path d="M8 3v6h8V3" />
      <rect x="8" y="13" width="8" height="6" />
    </svg>
  );
}

function newTable(ids: string[]): TableConfig {
  return {
    id: uid(),
    name: '',
    shape: 'round',
    diameter: Math.min(LIMITS.diameter.max, 70 + Math.max(2, ids.length) * 12),
    length: 160,
    width: 90,
    seats: fillSeats({}, ids),
    direction: 'cw',
    updatedAt: Date.now(),
  };
}

export function PlayChoice() {
  const t = useT();
  const { go, draftPlayers, setDraftPlayers, draftTable, setDraftTable } = useApp();
  const { profiles, tables, lastSetup, settings, saveTable, setLastSetup } = useData();
  const startGame = useGame((s) => s.start);
  const promoteRoom = useOnline((s) => s.promoteRoom);
  const onlineJoin = useOnline((s) => s.join);

  const [dialog, setDialog] = useState<{ open: boolean; profile: Profile | null }>({ open: false, profile: null });
  const [table, setTable] = useState<TableConfig>(() => draftTable ?? newTable(draftPlayers.filter((id) => profiles.some((p) => p.id === id))));
  const [location, setLocation] = useState<string>(() => draftTable?.location ?? '');
  const [isSaved, setIsSaved] = useState(() => tables.some((x) => x.id === table.id));
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const pendingInviteAfterProfile = useRef(false);

  useEffect(() => {
    if (settings.quality !== 'off') void import('../three/Scene.tsx');
  }, [settings.quality]);

  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 1800);
    return () => clearTimeout(timer);
  }, [justSaved]);

  const selected = useMemo(
    () => draftPlayers.filter((id) => profiles.some((p) => p.id === id)),
    [draftPlayers, profiles],
  );
  const selectedProfiles = useMemo(
    () => selected.map((id) => profiles.find((p) => p.id === id)).filter((p): p is Profile => !!p),
    [selected, profiles],
  );
  const selectedKey = selected.join('|');

  useEffect(() => {
    setTable((cur) => {
      const nextSeats = fillSeats(cur.seats, selected);
      const changed =
        Object.keys(nextSeats).length !== Object.keys(cur.seats).length ||
        selected.some((id) => cur.seats[id] !== nextSeats[id]);
      return changed ? { ...cur, seats: nextSeats } : cur;
    });
  }, [selectedKey]);

  useEffect(() => {
    setDraftTable(table);
  }, [table, setDraftTable]);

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

  const withLocation = (tCfg: TableConfig): TableConfig => {
    const clean = location.replace(/\s+/g, ' ').trim().slice(0, 48);
    if (clean) return { ...tCfg, location: clean };
    const copy = { ...tCfg };
    delete copy.location;
    return copy;
  };

  const update = (patch: Partial<TableConfig>) => setTable((cur) => ({ ...cur, ...patch }));

  const pickSaved = (saved: TableConfig) => {
    setTable({ ...saved, seats: fillSeats(saved.seats, selected) });
    if (saved.location) setLocation(saved.location);
    setIsSaved(true);
  };

  const pickNew = () => {
    setTable(newTable(selected));
    setIsSaved(false);
  };

  const store = (named: TableConfig) => {
    const prev = tables.find((x) => x.id === named.id);
    saveTable(withLocation({ ...named, seats: { ...prev?.seats, ...named.seats }, updatedAt: Date.now() }));
  };

  const saveAs = (name: string) => {
    const named = withLocation({ ...table, name });
    setTable(named);
    store(named);
    setIsSaved(true);
    setSaving(false);
    setJustSaved(true);
  };

  const quickStart = () => {
    if (!lastTable) return;
    const quickTable = { ...lastTable, seats: fillSeats(lastTable.seats, lastPlayers.map((p) => p.id)) };
    setLastSetup({ profileIds: lastPlayers.map((p) => p.id), tableId: lastTable.id });
    startGame(lastPlayers, quickTable, lastTable.location);
    go('game');
  };

  const startLocal = () => {
    if (selectedProfiles.length < 2) return;
    const finalTable: TableConfig = withLocation({
      ...table,
      seats: fillSeats(table.seats, selected),
      updatedAt: Date.now(),
    });
    if (isSaved && finalTable.name) store(finalTable);
    setLastSetup({ profileIds: selected, tableId: isSaved && finalTable.name ? finalTable.id : null });
    startGame(selectedProfiles, finalTable, location);
    go('game');
  };

  const doInvitePhones = async (roster: Profile[]) => {
    const hostProfile = roster[0];
    if (!hostProfile || inviting) return;
    setInviting(true);
    setInviteError(null);
    const guests = roster.slice(1);
    void idbSet('onlineProfileId', hostProfile.id);
    const identity = await ensurePlayerIdentity(hostProfile.name).catch(() => null);
    const hostSpec = profileSpec(hostProfile, identity?.playerId ?? hostProfile.id);
    const finalTable = withLocation({
      ...table,
      seats: fillSeats(table.seats, roster.map((p) => p.id)),
    });
    const cleanLocation = location.replace(/\s+/g, ' ').trim().slice(0, 48);
    const result = await promoteRoom({
      phase: 'lobby',
      host: { id: hostProfile.id, profile: hostSpec },
      guests: guests.map((g) => ({ id: g.id, profile: profileSpec(g, g.id) })),
      table: {
        shape: finalTable.shape,
        diameter: finalTable.diameter,
        length: finalTable.length,
        width: finalTable.width,
        seats: finalTable.seats,
        direction: finalTable.direction,
        ...(finalTable.decalId ? { decalId: finalTable.decalId } : {}),
      },
      ...(cleanLocation ? { location: cleanLocation } : {}),
    });
    setInviting(false);
    if (!result) {
      setInviteError(t('online.error.NETWORK'));
      return;
    }
    onlineJoin(result.code, hostSpec, result.token);
    go('lobby');
  };

  const onInviteClick = () => {
    if (selectedProfiles.length > 0) {
      void doInvitePhones(selectedProfiles);
      return;
    }
    if (profiles.length > 0) {
      void doInvitePhones([profiles[0]!]);
      return;
    }
    pendingInviteAfterProfile.current = true;
    setDialog({ open: true, profile: null });
  };

  return (
    <main className="screen">
      <TopBar
        title={t('play.title')}
        onBack={() => go('home')}
        right={
          <button
            type="button"
            className={`icon-btn save-table-btn ${justSaved ? 'done' : ''}`}
            aria-label={justSaved ? t('setup.table.savedOk') : t('setup.table.saveTitle')}
            onClick={() => setSaving(true)}
          >
            {justSaved ? <CheckIcon size={18} /> : <SaveIcon />}
          </button>
        }
      />
      <SaveTableDialog open={saving} initial={table.name} onSave={saveAs} onClose={() => setSaving(false)} />
      <span className="sr-only" role="status">
        {justSaved ? t('setup.table.savedOk') : ''}
      </span>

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

      <section className="oak-section">
        <strong>{t('setup.players.title')}</strong>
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
      </section>

      <section className="oak-section">
        <strong>{t('setup.table.title')}</strong>
        {tables.length > 0 && (
          <div className="row">
            {tables.map((x) => (
              <button
                key={x.id}
                type="button"
                className="btn small"
                aria-pressed={table.id === x.id}
                style={table.id === x.id ? { borderColor: 'var(--enamel-amber)' } : undefined}
                onClick={() => pickSaved(x)}
              >
                {x.name}
              </button>
            ))}
            <button
              type="button"
              className="btn small"
              aria-pressed={!isSaved}
              style={!isSaved ? { borderColor: 'var(--enamel-amber)' } : undefined}
              onClick={pickNew}
            >
              <PlusIcon size={16} />
              {t('setup.table.new')}
            </button>
          </div>
        )}
        <div className="row">
          <Segmented
            label={t('setup.table.title')}
            value={table.shape}
            onChange={(shape) => update({ shape })}
            options={[
              { value: 'round', label: t('setup.table.round') },
              { value: 'rect', label: t('setup.table.rect') },
            ]}
          />
        </div>
        <TableEditor table={table} players={selectedProfiles} onSeatsChange={(seats) => update({ seats })} onResize={update} />
        {table.shape === 'round' && (
          <div className="field">
            <span className="kicker">{t('decal.title')}</span>
            <div className="thumb-strip" role="group" aria-label={t('decal.title')}>
              {ROUND_DECAL_CATALOG.map((d) => {
                const chosen = (table.decalId ?? DEFAULT_ROUND_DECAL_ID) === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    className="thumb-option"
                    aria-pressed={chosen}
                    onClick={() => update({ decalId: d.id })}
                  >
                    {d.url ? <img src={d.url} alt="" /> : <span className="thumb-none" aria-hidden="true">-</span>}
                    <span>{t(d.labelKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
          {t('setup.table.dragHint')}
        </p>
        <div className="row" style={{ justifyContent: 'center' }}>
          <DirectionSwitch
            value={table.direction}
            onChange={(direction) => update({ direction })}
            label={t('setup.table.direction')}
            cwLabel={t('setup.table.cw')}
            ccwLabel={t('setup.table.ccw')}
          />
        </div>
      </section>

      <section className="oak-section">
        <LocationField value={location} onChange={(next) => setLocation(next)} id="setup-location" />
      </section>

      {inviteError && (
        <p className="error-text small" role="alert" style={{ margin: 0 }}>
          {inviteError}
        </p>
      )}

      <div className="grow" />
      <div className="bottom-actions" style={{ flexDirection: 'column' }}>
        <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
          {selected.length < 2 ? t('setup.players.min') : t('setup.players.selected', { n: selected.length })}
        </p>
        <button type="button" className="btn primary big block" disabled={selected.length < 2} onClick={startLocal}>
          {t('setup.table.start')}
        </button>
        <button type="button" className="btn block" disabled={inviting} onClick={onInviteClick}>
          <LinkIcon size={18} />
          <span>{inviting ? t('online.connecting') : t('online.invitePhones')}</span>
        </button>
      </div>

      <ProfileDialog
        open={dialog.open}
        profile={dialog.profile}
        onClose={(saved) => {
          const creating = dialog.profile === null;
          const autoInvite = pendingInviteAfterProfile.current;
          pendingInviteAfterProfile.current = false;
          setDialog({ open: false, profile: null });
          if (creating && saved) {
            if (!selected.includes(saved.id)) setDraftPlayers([...selected, saved.id]);
            if (autoInvite) void doInvitePhones([saved]);
          }
        }}
      />
    </main>
  );
}
