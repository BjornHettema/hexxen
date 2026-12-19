import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { replay, sipsByPlayer, type Action, type GameEvent } from '@hexxen/engine';
import type { HistoryEntry, HistoryPlayer, PlayerSummary } from '../lib/types.ts';
import type { PlayerAliases } from './stats.ts';

interface HistoryStore {
  entries: HistoryEntry[];
  playerAliases: PlayerAliases;
  loaded: boolean;
  load: () => Promise<void>;
  add: (entry: HistoryEntry) => void;
  remove: (id: string) => void;
  update: (id: string, patch: Partial<Pick<HistoryEntry, 'location'>>) => void;
  setAlias: (sourceKey: string, targetKey: string) => void;
  removeAlias: (sourceKey: string) => void;
}

const KEY = 'history';
const ALIASES_KEY = 'playerAliases';
const MAX_ENTRIES = 200;

export function summarize(players: HistoryPlayer[], events: readonly GameEvent[]): PlayerSummary[] {
  const sips = sipsByPlayer(events);
  const rows = new Map<string, PlayerSummary>(
    players.map((p) => [p.id, { ...p, sips: sips[p.id] ?? 0, lowest: 0, witch: 0, twentyOnes: 0, cowards: 0 }]),
  );
  const bump = (id: string, key: 'lowest' | 'witch' | 'twentyOnes' | 'cowards') => {
    const row = rows.get(id);
    if (row) row[key] += 1;
  };
  for (const e of events) {
    if (e.type === 'roundEnded') e.lowest.forEach((id) => bump(id, 'lowest'));
    else if (e.type === 'witchAppointed') bump(e.playerId, 'witch');
    else if (e.type === 'thrown' && e.score === 21) bump(e.playerId, 'twentyOnes');
    else if (e.type === 'turnEnded' && e.coward) bump(e.playerId, 'cowards');
  }
  return [...rows.values()].sort((a, b) => b.sips - a.sips);
}

export function buildEntry(
  id: string,
  mode: HistoryEntry['mode'],
  startedAt: number,
  players: HistoryPlayer[],
  actions: Action[],
  location?: string,
): HistoryEntry | null {
  try {
    const { state, events } = replay(actions);
    const played = players.filter((p) => state.players[p.id]);
    if (played.length === 0) return null;
    const cleanLocation = location?.replace(/\s+/g, ' ').trim().slice(0, 48);
    return {
      id,
      mode,
      startedAt,
      endedAt: Date.now(),
      rounds: state.completedRounds,
      ...(cleanLocation ? { location: cleanLocation } : {}),
      players: summarize(played, events),
      actions,
    };
  } catch (e) {
    console.warn('[hexxen] could not build history entry', e);
    return null;
  }
}

export const useHistory = create<HistoryStore>((set, get) => ({
  entries: [],
  playerAliases: {},
  loaded: false,

  async load() {
    const [entries, playerAliases] = await Promise.all([
      idbGet<HistoryEntry[]>(KEY),
      idbGet<PlayerAliases>(ALIASES_KEY),
    ]);
    set({ entries: entries ?? [], playerAliases: playerAliases ?? {}, loaded: true });
  },

  add(entry) {
    if (get().entries.some((e) => e.id === entry.id)) return;
    const entries = [entry, ...get().entries].slice(0, MAX_ENTRIES);
    set({ entries });
    void idbSet(KEY, entries);
  },

  update(id, patch) {
    const entries = get().entries.map((e) => (e.id === id ? { ...e, ...patch } : e));
    set({ entries });
    void idbSet(KEY, entries);
  },

  remove(id) {
    const entries = get().entries.filter((e) => e.id !== id);
    set({ entries });
    void idbSet(KEY, entries);
  },

  setAlias(sourceKey, targetKey) {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    const playerAliases = { ...get().playerAliases, [sourceKey]: targetKey };
    set({ playerAliases });
    void idbSet(ALIASES_KEY, playerAliases);
  },

  removeAlias(sourceKey) {
    if (!(sourceKey in get().playerAliases)) return;
    const playerAliases = { ...get().playerAliases };
    delete playerAliases[sourceKey];
    set({ playerAliases });
    void idbSet(ALIASES_KEY, playerAliases);
  },
}));
