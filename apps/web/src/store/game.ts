import { create } from 'zustand';
import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { EngineError, apply, replay, type Action, type GameEvent, type GameState } from '@hexxen/engine';
import type { GameRecord, Profile, TableConfig } from '../lib/types.ts';
import { seatOrder } from '../lib/table.ts';
import { randomInt, uid } from '../lib/random.ts';
import { playerLooks } from '../game/players.ts';
import { buildEntry, useHistory } from './history.ts';

export const MAX_PAUSED_GAMES = 5;
const PAUSED_KEY = 'pausedGames';
const LEGACY_KEY = 'currentGame';
const UNDOABLE = new Set<Action['type']>(['throw', 'invalidThrow', 'cockedThrow', 'stop', 'skipTurn', 'startRound']);

interface GameStore {
  record: GameRecord | null;
  pausedGames: GameRecord[];
  loaded: boolean;
  state: GameState | null;
  events: GameEvent[];
  lastEvents: GameEvent[];
  seq: number;
  load: () => Promise<void>;
  start: (players: Profile[], table: TableConfig, location?: string, starterId?: string) => void;
  savePausedRecord: (record: GameRecord) => void;
  dispatch: (action: Action) => GameEvent[] | null;
  undo: () => void;
  pauseCurrent: () => void;
  resumeGame: (id: string) => boolean;
  discardGame: (id: string) => void;
  endAndSaveGame: (id: string, profiles: Profile[]) => string | null;
  clear: () => void;
}

function isGameRecordCandidate(v: unknown): v is GameRecord {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const rec = v as Record<string, unknown>;
  return typeof rec.id === 'string' && rec.id.length > 0 && Array.isArray(rec.actions);
}

function recordTimestamp(g: GameRecord): number {
  if (typeof g.updatedAt === 'number' && Number.isFinite(g.updatedAt)) return g.updatedAt;
  if (typeof g.startedAt === 'number' && Number.isFinite(g.startedAt)) return g.startedAt;
  return 0;
}

function upsertPaused(list: GameRecord[], record: GameRecord): GameRecord[] {
  const stamped: GameRecord = {
    ...record,
    updatedAt: typeof record.updatedAt === 'number' && Number.isFinite(record.updatedAt) ? record.updatedAt : Date.now(),
  };
  const merged = [stamped, ...list.filter((g) => g.id !== stamped.id)];
  merged.sort((a, b) => recordTimestamp(b) - recordTimestamp(a));
  return merged.slice(0, MAX_PAUSED_GAMES);
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;
let pendingPersistList: GameRecord[] | null = null;

function writePaused(list: GameRecord[]) {
  if (list.length > 0) void idbSet(PAUSED_KEY, list);
  else void idbDel(PAUSED_KEY);
}

function flushPersistPaused(list?: GameRecord[]) {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  const target = list ?? pendingPersistList;
  pendingPersistList = null;
  if (target) writePaused(target);
}

function schedulePersistPaused(list: GameRecord[]) {
  pendingPersistList = list;
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = null;
    const target = pendingPersistList;
    pendingPersistList = null;
    if (target) writePaused(target);
  }, 350);
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', () => flushPersistPaused());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') flushPersistPaused();
  });
}

export const useGame = create<GameStore>((set, get) => ({
  record: null,
  pausedGames: [],
  loaded: false,
  state: null,
  events: [],
  lastEvents: [],
  seq: 0,

  async load() {
    let stored: unknown;
    let legacy: unknown;
    try {
      [stored, legacy] = await Promise.all([
        idbGet<unknown>(PAUSED_KEY),
        idbGet<unknown>(LEGACY_KEY),
      ]);
    } catch {
      set({ pausedGames: [], loaded: true });
      return;
    }
    let list: GameRecord[] = Array.isArray(stored) ? stored.filter(isGameRecordCandidate) : [];
    if (legacy !== undefined) {
      if (isGameRecordCandidate(legacy)) {
        const stamped: GameRecord = {
          ...legacy,
          updatedAt:
            typeof legacy.updatedAt === 'number' && Number.isFinite(legacy.updatedAt) ? legacy.updatedAt : Date.now(),
        };
        list = [stamped, ...list.filter((g) => g.id !== stamped.id)];
      }
      void idbDel(LEGACY_KEY);
    }
    const valid: GameRecord[] = [];
    const seenIds = new Set<string>();
    for (const item of list) {
      if (seenIds.has(item.id)) continue;
      try {
        replay(item.actions);
        seenIds.add(item.id);
        valid.push(item);
      } catch {
        continue;
      }
    }
    valid.sort((a, b) => recordTimestamp(b) - recordTimestamp(a));
    const hadCorruptStored = stored !== undefined && !Array.isArray(stored);
    const rawCount = Array.isArray(stored) ? stored.length : 0;
    const capped = valid.slice(0, MAX_PAUSED_GAMES);
    if (legacy !== undefined || hadCorruptStored || capped.length !== rawCount) flushPersistPaused(capped);
    set({ pausedGames: capped, loaded: true });
  },

  start(players, table, location, starterId) {
    const ids = players.map((p) => p.id);
    const order = seatOrder(table, ids);
    const pickedStarter = starterId && order.includes(starterId) ? starterId : order[randomInt(order.length)]!;
    const actions: Action[] = [
      ...players.map((p): Action => ({ type: 'addPlayer', id: p.id, name: p.name })),
      { type: 'setSeatOrder', seatOrder: order },
      { type: 'startRound', starterId: pickedStarter },
    ];
    const cleanLocation = location?.replace(/\s+/g, ' ').trim().slice(0, 48);
    const now = Date.now();
    const record: GameRecord = {
      id: uid(),
      startedAt: now,
      updatedAt: now,
      profileIds: ids,
      table,
      ...(cleanLocation ? { location: cleanLocation } : {}),
      actions,
    };
    const { state, events } = replay(actions);
    const pausedGames = upsertPaused(get().pausedGames, record);
    set({ record, pausedGames, state, events, lastEvents: events, seq: get().seq + 1 });
    flushPersistPaused(pausedGames);
  },

  savePausedRecord(record) {
    const nextList = upsertPaused(get().pausedGames, { ...record, updatedAt: Date.now() });
    set({ pausedGames: nextList });
    flushPersistPaused(nextList);
  },

  dispatch(action) {
    const { record, state } = get();
    if (!record || !state) return null;
    try {
      const r = apply(state, action);
      const next: GameRecord = { ...record, updatedAt: Date.now(), actions: [...record.actions, action] };
      const pausedGames = upsertPaused(get().pausedGames, next);
      set({
        record: next,
        pausedGames,
        state: r.state,
        events: [...get().events, ...r.events],
        lastEvents: r.events,
        seq: get().seq + 1,
      });
      schedulePersistPaused(pausedGames);
      return r.events;
    } catch (e) {
      if (e instanceof EngineError) {
        console.warn('[hexxen] action rejected', e.code, e.message, action);
        return null;
      }
      throw e;
    }
  },

  undo() {
    const { record } = get();
    if (!record) return;
    const actions = record.actions;
    const last = actions[actions.length - 1];
    const firstStart = actions.findIndex((a) => a.type === 'startRound');
    if (!last || firstStart < 0 || !UNDOABLE.has(last.type) || actions.length - 1 <= firstStart) return;
    let cut = actions.length - 1;
    if (last.type === 'startRound' && actions[cut - 1]?.type === 'setSeatOrder') cut -= 1;
    const nextActions = actions.slice(0, cut);
    const { state, events } = replay(nextActions);
    const next: GameRecord = { ...record, updatedAt: Date.now(), actions: nextActions };
    const pausedGames = upsertPaused(get().pausedGames, next);
    set({ record: next, pausedGames, state, events, lastEvents: [], seq: get().seq + 1 });
    schedulePersistPaused(pausedGames);
  },

  pauseCurrent() {
    const { record, pausedGames } = get();
    if (!record) return;
    const nextList = upsertPaused(pausedGames, { ...record, updatedAt: Date.now() });
    set({ record: null, pausedGames: nextList, state: null, events: [], lastEvents: [], seq: get().seq + 1 });
    flushPersistPaused(nextList);
  },

  resumeGame(id) {
    const found = get().pausedGames.find((g) => g.id === id);
    if (!found) return false;
    try {
      const { state, events } = replay(found.actions);
      const touched = { ...found, updatedAt: Date.now() };
      const pausedGames = upsertPaused(get().pausedGames, touched);
      set({ record: touched, pausedGames, state, events, lastEvents: [], seq: get().seq + 1 });
      flushPersistPaused(pausedGames);
      return true;
    } catch {
      const remaining = get().pausedGames.filter((g) => g.id !== id);
      set({ pausedGames: remaining });
      flushPersistPaused(remaining);
      return false;
    }
  },

  discardGame(id) {
    const remaining = get().pausedGames.filter((g) => g.id !== id);
    const isCurrent = get().record?.id === id;
    set({
      pausedGames: remaining,
      ...(isCurrent ? { record: null, state: null, events: [], lastEvents: [], seq: get().seq + 1 } : {}),
    });
    flushPersistPaused(remaining);
  },

  endAndSaveGame(id, profiles) {
    const found = get().pausedGames.find((g) => g.id === id) ?? (get().record?.id === id ? get().record : null);
    if (!found) return null;
    try {
      const { state } = replay(found.actions);
      const looks = playerLooks(state, profiles);
      const entry = buildEntry(
        found.id,
        'local',
        found.startedAt,
        Object.values(looks).map((p) => ({ id: p.id, name: p.name, color: p.color, profileId: p.id })),
        found.actions,
        found.location,
      );
      if (entry) useHistory.getState().add(entry);
      const remaining = get().pausedGames.filter((g) => g.id !== id);
      const isCurrent = get().record?.id === id;
      set({
        pausedGames: remaining,
        ...(isCurrent ? { record: null, state: null, events: [], lastEvents: [], seq: get().seq + 1 } : {}),
      });
      flushPersistPaused(remaining);
      return entry?.id ?? null;
    } catch {
      return null;
    }
  },

  clear() {
    const curId = get().record?.id;
    const remaining = curId ? get().pausedGames.filter((g) => g.id !== curId) : get().pausedGames;
    set({ record: null, pausedGames: remaining, state: null, events: [], lastEvents: [], seq: get().seq + 1 });
    flushPersistPaused(remaining);
  },
}));
