import { useMemo } from 'react';
import { nextRoundStarter, type Action, type GameEvent, type GameState } from '@hexxen/engine';
import { seatOrderOf, type RoomPlayer, type RoomSnapshot, type TableLive, type TableSpec, type ThrowFrame } from '@hexxen/room';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { sendTableLive, sendThrowFrame, subscribeTableLive, subscribeThrowFrames, useOnline } from '../store/online.ts';
import { coasterPhotoOf } from '../store/onlineSync.ts';
import { buildEntry, useHistory } from '../store/history.ts';
import { reconcileBadgesFromHistory } from '../store/badges.ts';
import type { TableConfig } from '../lib/types.ts';
import { playerLooks, type PlayerLook } from './players.ts';
import { playerPresence } from './presence.ts';

export interface GameSource {
  online: boolean;
  state: GameState | null;
  events: GameEvent[];
  lastEvents: GameEvent[];
  missedEvents?: GameEvent[] | undefined;
  ackEvents?: ((count: number) => void) | undefined;
  clearMissed?: (() => void) | undefined;
  seq: number;
  resync: number;
  quiet: boolean;
  dismissed: readonly string[];
  dismiss: (key: string) => void;
  table: TableConfig | null;
  players: Record<string, PlayerLook>;
  me: string | null;
  isHost: boolean;
  canUndo: boolean;
  latest: () => GameState | null;
  dispatch: (action: Action) => GameEvent[] | null;
  undo: () => void;
  controls: (playerId: string) => boolean;
  isGuest: (playerId: string) => boolean;
  startRole: 'starter' | 'host' | 'none';
  canEnd: boolean;
  endGame: () => string | null;
  presence?: Record<string, 'offline' | 'reconnecting'> | undefined;
  skip?: (() => void) | undefined;
  poke?: (() => void) | undefined;
  pokeState?: { playerId: string; until: number; seq: number; sent: boolean } | null | undefined;
  sendThrowFrame?: ((frame: ThrowFrame) => void) | undefined;
  subscribeThrowFrames?: ((cb: (playerId: string, frame: ThrowFrame) => void) => () => void) | undefined;
  sendTableLive?: ((live: TableLive) => void) | undefined;
  subscribeTableLive?: ((cb: (playerId: string, live: TableLive) => void) => () => void) | undefined;
  roomCode?: string | undefined;
}

const UNDOABLE = new Set<Action['type']>(['throw', 'invalidThrow', 'cockedThrow', 'stop', 'skipTurn', 'startRound']);
const NONE: readonly string[] = [];

export function tableFromSpec(spec: TableSpec, code: string): TableConfig {
  return { ...spec, id: `room-${code}`, name: '', updatedAt: 0 };
}

export function looksFromRoom(players: RoomPlayer[], photos: Record<string, string> = {}): Record<string, PlayerLook> {
  const out: Record<string, PlayerLook> = {};
  for (const p of players) {
    const coasterPhoto = coasterPhotoOf(p, photos);
    out[p.id] = {
      id: p.id,
      name: p.name,
      color: p.color,
      diceStyle: p.diceStyle,
      pipStyle: p.pipStyle,
      ...(p.coasterId ? { coasterId: p.coasterId } : {}),
      ...(p.coasterShape ? { coasterShape: p.coasterShape } : {}),
      ...(coasterPhoto ? { coasterPhoto } : {}),
    };
  }
  return out;
}

export function canUndoActions(actions: readonly Action[]): boolean {
  const last = actions[actions.length - 1];
  const firstStart = actions.findIndex((a) => a.type === 'startRound');
  return !!last && firstStart >= 0 && UNDOABLE.has(last.type) && actions.length - 1 > firstStart;
}

export function onlineCanUndo(snapshot: RoomSnapshot | null): boolean {
  if (!snapshot || snapshot.phase !== 'playing') return false;
  return canUndoActions(snapshot.actions);
}

export function useLocalSource(): GameSource {
  const { record, state, events, lastEvents, seq, dispatch, undo, clear } = useGame();
  const profiles = useData((s) => s.profiles);
  const players = useMemo(() => (state ? playerLooks(state, profiles) : {}), [state, profiles]);
  return {
    online: false,
    state,
    events,
    lastEvents,
    seq,
    resync: 0,
    quiet: false,
    dismissed: NONE,
    dismiss: () => undefined,
    table: record?.table ?? null,
    players,
    me: null,
    isHost: true,
    canUndo: !!record && canUndoActions(record.actions),
    latest: () => useGame.getState().state,
    dispatch,
    undo,
    controls: () => true,
    isGuest: () => false,
    startRole: 'starter',
    canEnd: true,
    endGame: () => {
      if (!record) return null;
      const entry = buildEntry(
        record.id,
        'local',
        record.startedAt,
        Object.values(players).map((p) => ({ id: p.id, name: p.name, color: p.color, profileId: p.id })),
        record.actions,
        record.location,
      );
      if (entry) {
        useHistory.getState().add(entry);
        void reconcileBadgesFromHistory();
      }
      clear();
      return entry?.id ?? null;
    },
  };
}

export function useOnlineSource(): GameSource {
  const {
    state,
    events,
    lastEvents,
    missedEvents,
    ackEvents,
    clearMissed,
    seq,
    resync,
    quiet,
    dismissed,
    dismiss,
    poke,
    pokeState,
    snapshot,
    status,
    clientId,
    coasterPhotos,
    dispatch,
    send,
  } = useOnline();
  const players = useMemo(() => looksFromRoom(snapshot?.players ?? [], coasterPhotos), [snapshot?.players, coasterPhotos]);
  const presence = useMemo(() => playerPresence(snapshot, status, clientId), [snapshot, status, clientId]);
  const table = useMemo(
    () => (snapshot ? tableFromSpec(snapshot.table, snapshot.code) : null),
    [snapshot?.table, snapshot?.code],
  );
  const owners = useMemo(() => {
    const map = new Map<string, RoomPlayer>();
    for (const p of snapshot?.players ?? []) map.set(p.id, p);
    return map;
  }, [snapshot?.players]);
  const isHost = !!clientId && snapshot?.hostId === clientId;
  const myPlayer = snapshot?.players.find((p) => !p.left && !p.guest && p.ownerId === clientId);
  const starter = state ? nextRoundStarter(state, snapshot ? seatOrderOf(snapshot.table, state.seatOrder) : undefined) : null;
  const starterOwner = starter ? owners.get(starter) : undefined;
  const startRole = starterOwner && !starterOwner.left && starterOwner.ownerId === clientId ? 'starter' : isHost ? 'host' : 'none';

  return {
    online: true,
    state,
    events,
    lastEvents,
    missedEvents,
    ackEvents,
    clearMissed,
    seq,
    resync,
    quiet,
    dismissed,
    dismiss,
    poke,
    pokeState,
    table,
    players,
    me: myPlayer?.id ?? clientId,
    isHost,
    canUndo: isHost && onlineCanUndo(snapshot),
    latest: () => useOnline.getState().state,
    dispatch,
    undo: () => send({ t: 'undo' }),
    controls: (id) => {
      const p = owners.get(id);
      return !!p && !p.left && p.ownerId === clientId;
    },
    isGuest: (id) => !!owners.get(id)?.guest,
    startRole,
    canEnd: isHost,
    endGame: () => {
      send({ t: 'end' });
      return null;
    },
    presence,
    skip: isHost ? () => send({ t: 'skip' }) : undefined,
    sendThrowFrame,
    subscribeThrowFrames,
    sendTableLive,
    subscribeTableLive,
    roomCode: snapshot?.code,
  };
}
