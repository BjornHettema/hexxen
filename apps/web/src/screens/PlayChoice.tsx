import { useEffect, useMemo, useRef, useState } from 'react';
import { set as idbSet } from 'idb-keyval';
import type { Profile, TableConfig } from '../lib/types.ts';
import { ensurePlayerIdentity, getCachedPlayerId } from '../lib/playerIdentity.ts';
import { getHistoryTrail, setBackGuard, useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { coasterPhotoOf } from '../store/onlineSync.ts';
import { profileSpec, roomLink, useOnline, type DraftRosterPayload } from '../store/online.ts';
import { joinNames, useT } from '../i18n/index.ts';
import { DieSvg, DirectionSwitch, Segmented, TopBar } from '../components/ui.tsx';
import { Sheet } from '../components/Sheet.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import { ProfileDialog } from '../components/ProfileDialog.tsx';
import { TableEditor } from '../components/TableEditor.tsx';
import { LocationField } from '../components/LocationField.tsx';
import { QrCode } from '../components/QrCode.tsx';
import { RoomNotices } from '../components/RoomNotices.tsx';
import { RoomInviteSheet } from '../components/RoomInviteSheet.tsx';
import { BadgeStrip } from '../components/BadgeIcons.tsx';
import { DEFAULT_ROUND_DECAL_ID, ROUND_DECAL_CATALOG } from '../lib/artCatalog.ts';
import { CheckIcon, CloseIcon, EditIcon, GamesDice, LinkIcon, PlusIcon } from '../components/BrassIcons.tsx';
import { LIMITS, fillSeats, seatOrder } from '../lib/table.ts';
import { randomInt, uid } from '../lib/random.ts';
import { playerPresence } from '../game/presence.ts';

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

function photoProp(coasterPhoto: string | undefined): { coasterPhoto?: string } {
  return coasterPhoto ? { coasterPhoto } : {};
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
  const {
    code: onlineCode,
    status: onlineStatus,
    snapshot,
    clientId,
    coasterPhotos,
    isDraft,
    joined,
    openDraftLobby,
    syncDraftLobby,
    startFromDraftLobby,
    cancelDraftLobby,
    send,
    leave,
  } = useOnline();

  const [dialog, setDialog] = useState<{ open: boolean; profile: Profile | null }>({ open: false, profile: null });
  const [table, setTable] = useState<TableConfig>(() => draftTable ?? newTable(draftPlayers.filter((id) => profiles.some((p) => p.id === id))));
  const [location, setLocation] = useState<string>(() => draftTable?.location ?? '');
  const [isSaved, setIsSaved] = useState(() => tables.some((x) => x.id === table.id));
  const [saving, setSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [starting, setStarting] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(true);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [kickTarget, setKickTarget] = useState<{ id: string; name: string } | null>(null);
  const [identityId, setIdentityId] = useState<string | null>(() => getCachedPlayerId());
  const copiedTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const initializedRef = useRef(false);

  useEffect(() => {
    if (settings.quality !== 'off') void import('../three/Scene.tsx');
  }, [settings.quality]);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!justSaved) return;
    const timer = setTimeout(() => setJustSaved(false), 1800);
    return () => clearTimeout(timer);
  }, [justSaved]);

  useEffect(() => {
    if (initializedRef.current) return;
    initializedRef.current = true;
    let active = true;
    void openDraftLobby().finally(() => {
      if (active) setLoadingDraft(false);
    });
    return () => {
      active = false;
    };
  }, [openDraftLobby]);

  const draftCode = onlineCode && onlineStatus !== 'closed' ? onlineCode : null;

  const remotePlayers = useMemo(() => {
    if (!snapshot || !clientId) return [];
    return snapshot.players.filter((p) => !p.left && p.ownerId !== clientId);
  }, [snapshot, clientId]);

  const remoteIdSet = useMemo(() => new Set(remotePlayers.map((p) => p.id)), [remotePlayers]);

  const selected = useMemo(
    () => draftPlayers.filter((id) => profiles.some((p) => p.id === id)),
    [draftPlayers, profiles],
  );
  const selectedProfiles = useMemo(
    () => selected.map((id) => profiles.find((p) => p.id === id)).filter((p): p is Profile => !!p),
    [selected, profiles],
  );
  const localUnclaimedProfiles = useMemo(
    () => selectedProfiles.filter((p) => !remoteIdSet.has(p.id)),
    [selectedProfiles, remoteIdSet],
  );
  const extraRemotePlayers = useMemo(
    () => remotePlayers.filter((rp) => !profiles.some((lp) => lp.id === rp.id)),
    [remotePlayers, profiles],
  );

  const remoteAsProfiles = useMemo<Profile[]>(
    () =>
      remotePlayers.map((rp) => ({
        ...photoProp(coasterPhotoOf(rp, coasterPhotos)),
        id: rp.id,
        name: rp.name,
        color: rp.color,
        diceStyle: rp.diceStyle,
        pipStyle: rp.pipStyle,
        createdAt: 0,
        ...(rp.coasterId ? { coasterId: rp.coasterId } : {}),
        ...(rp.coasterShape ? { coasterShape: rp.coasterShape } : {}),
        ...(rp.badges ? { badges: Object.fromEntries(rp.badges.map((b) => [b, 1])) } : {}),
      })),
    [remotePlayers, coasterPhotos],
  );

  const tablePlayers = useMemo(
    () => [...localUnclaimedProfiles, ...remoteAsProfiles],
    [localUnclaimedProfiles, remoteAsProfiles],
  );
  const allActiveIds = useMemo(() => tablePlayers.map((p) => p.id), [tablePlayers]);
  const activeKey = allActiveIds.join('|');
  const totalPlayers = tablePlayers.length;

  useEffect(() => {
    const first = localUnclaimedProfiles[0];
    if (!first) return;
    void idbSet('onlineProfileId', first.id);
    if (identityId) return;
    let active = true;
    void ensurePlayerIdentity(first.name)
      .then((res) => {
        if (active && res?.playerId) setIdentityId(res.playerId);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [localUnclaimedProfiles, identityId]);

  useEffect(() => {
    setTable((cur) => {
      const mergedSeats: Record<string, number> = { ...snapshot?.table.seats, ...cur.seats };
      const nextSeats = fillSeats(mergedSeats, allActiveIds);
      const changed =
        Object.keys(nextSeats).length !== Object.keys(cur.seats).length ||
        allActiveIds.some((id) => cur.seats[id] !== nextSeats[id]);
      return changed ? { ...cur, seats: nextSeats } : cur;
    });
  }, [activeKey]);

  useEffect(() => {
    setDraftTable(table);
  }, [table, setDraftTable]);

  const cleanLocation = location.replace(/\s+/g, ' ').trim().slice(0, 48);

  const buildPayload = (
    hostList: Profile[],
    tCfg: TableConfig,
    loc: string,
    overrideIds?: string[],
  ): DraftRosterPayload => {
    const hostProfile = hostList[0] ?? null;
    const guests = hostList.slice(1);
    const idsForSeats = overrideIds ?? [...hostList.map((p) => p.id), ...remotePlayers.map((rp) => rp.id)];
    const cleanLoc = loc.replace(/\s+/g, ' ').trim().slice(0, 48);
    return {
      host: hostProfile ? { id: hostProfile.id, profile: profileSpec(hostProfile, identityId ?? hostProfile.id) } : null,
      guests: guests.map((g) => ({ id: g.id, profile: profileSpec(g, g.id) })),
      table: {
        shape: tCfg.shape,
        diameter: tCfg.diameter,
        length: tCfg.length,
        width: tCfg.width,
        seats: fillSeats(tCfg.seats, idsForSeats),
        direction: tCfg.direction,
        ...(tCfg.decalId ? { decalId: tCfg.decalId } : {}),
      },
      location: cleanLoc,
    };
  };

  useEffect(() => {
    if (!draftCode) return;
    syncDraftLobby(buildPayload(localUnclaimedProfiles, table, cleanLocation, allActiveIds));
  }, [draftCode, localUnclaimedProfiles, table, cleanLocation, activeKey, identityId, syncDraftLobby]);

  useEffect(() => {
    if (remotePlayers.length === 0) {
      setBackGuard(() => {
        cancelDraftLobby();
        return false;
      });
      return () => setBackGuard(null);
    }
    setBackGuard(() => {
      setConfirmLeave(true);
      return true;
    });
    return () => setBackGuard(null);
  }, [remotePlayers.length, cancelDraftLobby]);

  const isRoomHost = !!snapshot && joined && snapshot.hostId === clientId;
  const wasRoomHost = useRef(false);
  useEffect(() => {
    if (isRoomHost) {
      wasRoomHost.current = true;
      return;
    }
    if (!wasRoomHost.current || isDraft || !joined || snapshot?.phase !== 'lobby') return;
    setBackGuard(null);
    go('lobby');
  }, [isRoomHost, isDraft, joined, snapshot?.phase, go]);

  const presence = useMemo(
    () => (snapshot ? playerPresence(snapshot, onlineStatus, clientId) : {}),
    [snapshot, onlineStatus, clientId],
  );

  const sameColor = tablePlayers
    .filter((p) => tablePlayers.some((q) => q.id !== p.id && q.color === p.color))
    .map((p) => p.name);

  const toggle = (id: string) => {
    if (remoteIdSet.has(id)) return;
    setDraftPlayers(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };

  const lastTable = lastSetup?.tableId ? tables.find((x) => x.id === lastSetup.tableId) : undefined;
  const lastPlayers = (lastSetup?.profileIds ?? [])
    .map((id) => profiles.find((p) => p.id === id))
    .filter((p): p is Profile => !!p);
  const canQuick =
    remotePlayers.length === 0 &&
    !!lastTable &&
    lastPlayers.length >= 2 &&
    lastPlayers.every((p) => lastTable.seats[p.id] !== undefined);

  const withLocation = (tCfg: TableConfig): TableConfig => {
    if (cleanLocation) return { ...tCfg, location: cleanLocation };
    const copy = { ...tCfg };
    delete copy.location;
    return copy;
  };

  const update = (patch: Partial<TableConfig>) => setTable((cur) => ({ ...cur, ...patch }));

  const pickSaved = (saved: TableConfig) => {
    setTable({ ...saved, seats: fillSeats(saved.seats, allActiveIds) });
    if (saved.location) setLocation(saved.location);
    setIsSaved(true);
  };

  const pickNew = () => {
    setTable(newTable(allActiveIds));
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

  const retryDraft = async () => {
    setLoadingDraft(true);
    try {
      await openDraftLobby();
    } finally {
      setLoadingDraft(false);
    }
  };

  const share = async () => {
    if (!draftCode) return;
    const message = t('online.shareMessage', { url: roomLink(draftCode, snapshot?.inviteKey), code: draftCode });
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Hexxen', text: message });
        return;
      }
    } catch {
      return;
    }
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      if (copiedTimerRef.current) clearTimeout(copiedTimerRef.current);
      copiedTimerRef.current = setTimeout(() => {
        copiedTimerRef.current = null;
        setCopied(false);
      }, 2000);
    } catch {
      setCopied(false);
    }
  };

  const quickStart = async () => {
    if (!lastTable || starting) return;
    setStarting(true);
    const ids = lastPlayers.map((p) => p.id);
    const quickTable = { ...lastTable, seats: fillSeats(lastTable.seats, ids) };
    const order = seatOrder(quickTable, ids);
    const starterId = order[randomInt(order.length)]!;
    setLastSetup({ profileIds: ids, tableId: lastTable.id });
    const payload = buildPayload(lastPlayers, quickTable, lastTable.location ?? '', ids);
    const ok = await startFromDraftLobby(payload, starterId);
    setStarting(false);
    if (ok) {
      go('onlineGame');
      return;
    }
    startGame(lastPlayers, quickTable, lastTable.location, starterId);
    go('game');
  };

  const startPlay = async () => {
    if (totalPlayers < 2 || starting) return;
    setStarting(true);
    const finalTable: TableConfig = withLocation({
      ...table,
      seats: fillSeats(table.seats, allActiveIds),
      updatedAt: Date.now(),
    });
    if (isSaved && finalTable.name) store(finalTable);
    if (selectedProfiles.length >= 2) {
      setLastSetup({ profileIds: selected, tableId: isSaved && finalTable.name ? finalTable.id : null });
    }
    const order = seatOrder(finalTable, allActiveIds);
    const starterId = remotePlayers.length === 0 ? order[randomInt(order.length)]! : undefined;
    const payload = buildPayload(localUnclaimedProfiles, finalTable, location, allActiveIds);
    const ok = await startFromDraftLobby(payload, starterId);
    setStarting(false);
    if (ok) {
      go('onlineGame');
      return;
    }
    if (selectedProfiles.length >= 2) {
      startGame(selectedProfiles, finalTable, location, starterId ?? order[randomInt(order.length)]!);
      go('game');
    }
  };

  const exit = () => {
    if (remotePlayers.length > 0) {
      setConfirmLeave(true);
      return;
    }
    setBackGuard(null);
    cancelDraftLobby();
    go(getHistoryTrail().some((e) => e.screen === 'home') ? 'home' : 'home');
  };

  const performLeave = () => {
    setConfirmLeave(false);
    setBackGuard(null);
    leave(true);
    go('home');
  };

  return (
    <main className="screen">
      <RoomNotices />
      <TopBar
        title={t('play.title')}
        onBack={exit}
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

      {draftCode ? (
        <section className="well play-qr-bar" aria-label={t('online.codeLabel')}>
          <button
            type="button"
            className="qr-mini-btn"
            aria-label={t('online.enlargeQr')}
            onClick={() => setQrOpen(true)}
          >
            <QrCode text={roomLink(draftCode, snapshot?.inviteKey)} label={t('online.scan')} />
          </button>
          <div className="play-qr-meta">
            <span className="kicker">{t('online.codeLabel')}</span>
            <strong className="room-code" aria-label={draftCode.split('').join(' ')}>
              {draftCode}
            </strong>
          </div>
          <button type="button" className="btn small play-qr-share" onClick={() => void share()}>
            <LinkIcon size={16} />
            <span>{copied ? t('online.copied') : t('online.share')}</span>
          </button>
        </section>
      ) : !loadingDraft ? (
        <section className="well play-qr-bar" role="status">
          <span className="muted small grow">{t('online.offlineLocal')}</span>
          <button type="button" className="btn" onClick={() => void retryDraft()}>
            <span>{t('online.retryRoom')}</span>
          </button>
        </section>
      ) : null}

      {canQuick && lastTable && (
        <button type="button" className="btn block well" style={{ textAlign: 'left', display: 'block' }} onClick={() => void quickStart()} disabled={starting}>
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
        <strong>{totalPlayers > 0 ? t('online.players', { n: totalPlayers }) : t('setup.players.title')}</strong>
        <ul className="list" role="group" aria-label={t('setup.players.title')}>
          {profiles.map((p) => {
            const remoteClaim = remotePlayers.find((rp) => rp.id === p.id);
            const on = selected.includes(p.id) || !!remoteClaim;
            const pState = remoteClaim ? presence[remoteClaim.id] : undefined;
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
                  <span className="dot" style={{ background: remoteClaim?.color ?? p.color }} aria-hidden="true" />
                  <span className="grow row" style={{ gap: 6, minWidth: 0, textAlign: 'left' }}>
                    <span>{remoteClaim?.name ?? p.name}</span>
                    {remoteClaim && <BadgeStrip badges={remoteClaim.badges} size={18} />}
                    {remoteClaim && (
                      <span className="muted small">
                        {t('online.claimedBadge')}
                        {pState && (
                          <span className={`presence-tag ${pState}`}>
                            {' · '}
                            {t(pState === 'reconnecting' ? 'online.reconnectingBadge' : 'online.offline')}
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                  <DieSvg value={3} style={remoteClaim?.diceStyle ?? p.diceStyle} pips={remoteClaim?.pipStyle ?? p.pipStyle} size={30} />
                  <span aria-hidden="true" style={{ width: 24, display: 'grid', placeItems: 'center', color: 'var(--enamel-amber-hi)' }}>
                    {on ? <CheckIcon size={18} /> : null}
                  </span>
                </button>
                {remoteClaim ? (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('online.kick', { name: remoteClaim.name })}
                    onClick={() => setKickTarget({ id: remoteClaim.id, name: remoteClaim.name })}
                  >
                    <CloseIcon size={18} />
                  </button>
                ) : (
                  <button
                    type="button"
                    className="icon-btn"
                    aria-label={t('profiles.editNamed', { name: p.name })}
                    onClick={() => setDialog({ open: true, profile: p })}
                  >
                    <EditIcon size={18} />
                  </button>
                )}
              </li>
            );
          })}
          {extraRemotePlayers.map((rp) => {
            const pState = presence[rp.id];
            return (
              <li key={rp.id} className="row" style={{ gap: 8, alignItems: 'center' }}>
                <div className="player-row grow" style={{ width: 'auto' }}>
                  <span className="dot" style={{ background: rp.color }} aria-hidden="true" />
                  <span className="grow row" style={{ gap: 6, minWidth: 0 }}>
                    <span>{rp.name}</span>
                    <BadgeStrip badges={rp.badges} size={18} />
                    {pState && (
                      <span className={`presence-tag ${pState}`}>
                        {t(pState === 'reconnecting' ? 'online.reconnectingBadge' : 'online.offline')}
                      </span>
                    )}
                  </span>
                  <DieSvg value={3} style={rp.diceStyle} pips={rp.pipStyle} size={30} />
                </div>
                <button
                  type="button"
                  className="icon-btn"
                  aria-label={t('online.kick', { name: rp.name })}
                  onClick={() => setKickTarget({ id: rp.id, name: rp.name })}
                >
                  <CloseIcon size={18} />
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
        <TableEditor table={table} players={tablePlayers} onSeatsChange={(seats) => update({ seats })} onResize={update} />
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

      <div className="grow" />
      <div className="bottom-actions" style={{ flexDirection: 'column' }}>
        <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
          {totalPlayers < 2 ? t('setup.players.min') : t('setup.players.selected', { n: totalPlayers })}
        </p>
        <button type="button" className="btn primary big block" disabled={totalPlayers < 2 || starting} onClick={() => void startPlay()}>
          {starting ? t('online.connecting') : t('setup.table.start')}
        </button>
      </div>

      {draftCode && <RoomInviteSheet open={qrOpen} code={draftCode} inviteKey={snapshot?.inviteKey} onClose={() => setQrOpen(false)} />}

      <ProfileDialog
        open={dialog.open}
        profile={dialog.profile}
        onClose={(saved) => {
          const creating = dialog.profile === null;
          setDialog({ open: false, profile: null });
          if (creating && saved && !selected.includes(saved.id)) {
            setDraftPlayers([...selected, saved.id]);
          }
        }}
      />

      <ConfirmSheet
        open={confirmLeave}
        title={t('online.leaveTitle')}
        body={t('online.leaveConfirm')}
        confirmLabel={t('online.leave')}
        cancelLabel={t('common.cancel')}
        onConfirm={performLeave}
        onCancel={() => setConfirmLeave(false)}
      />

      <ConfirmSheet
        open={kickTarget !== null}
        title={t('online.kickTitle')}
        body={t('online.kickConfirm', { name: kickTarget?.name ?? '' })}
        confirmLabel={t('online.kickAction')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          if (kickTarget) send({ t: 'removePlayer', playerId: kickTarget.id });
          setKickTarget(null);
        }}
        onCancel={() => setKickTarget(null)}
      />
    </main>
  );
}
