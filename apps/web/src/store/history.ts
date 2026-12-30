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
  setAliases: (pairs: readonly [string, string][]) => void;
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

let loadPromise: Promise<void> | null = null;
const pendingRemovedIds = new Set<string>();
const pendingUpdatedPatches = new Map<string, Partial<Pick<HistoryEntry, 'location'>>>();
const pendingAddedEntries: HistoryEntry[] = [];
const pendingRemovedAliases = new Set<string>();
const pendingSetAliases = new Map<string, string>();

export function resetHistoryPendingForTest(): void {
  loadPromise = null;
  pendingRemovedIds.clear();
  pendingUpdatedPatches.clear();
  pendingAddedEntries.length = 0;
  pendingRemovedAliases.clear();
  pendingSetAliases.clear();
}

function isHistoryEntryCandidate(v: unknown): v is HistoryEntry {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const rec = v as Record<string, unknown>;
  return (
    typeof rec.id === 'string' &&
    rec.id.length > 0 &&
    Array.isArray(rec.players) &&
    Array.isArray(rec.actions)
  );
}

function sanitizeAliases(raw: unknown): PlayerAliases {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const out: PlayerAliases = {};
  for (const [k, v] of Object.entries(raw)) {
    if (k !== '__proto__' && typeof v === 'string' && v.length > 0) {
      out[k] = v;
    }
  }
  return out;
}

export const useHistory = create<HistoryStore>((set, get) => ({
  entries: [],
  playerAliases: {},
  loaded: false,

  load() {
    if (loadPromise) return loadPromise;
    loadPromise = Promise.all([
      idbGet<unknown>(KEY),
      idbGet<unknown>(ALIASES_KEY),
    ])
      .then(([storedEntries, storedAliases]) => {
        const hadEntryMutations =
          pendingAddedEntries.length > 0 ||
          pendingRemovedIds.size > 0 ||
          pendingUpdatedPatches.size > 0;
        const hadAliasMutations =
          pendingSetAliases.size > 0 ||
          pendingRemovedAliases.size > 0;

        const baseEntries: unknown[] = Array.isArray(storedEntries) ? storedEntries : [];
        const seen = new Set<string>();
        const mergedEntries: HistoryEntry[] = [];
        for (const candidate of [...pendingAddedEntries, ...baseEntries]) {
          if (!isHistoryEntryCandidate(candidate)) continue;
          if (pendingRemovedIds.has(candidate.id) || seen.has(candidate.id)) continue;
          seen.add(candidate.id);
          const patch = pendingUpdatedPatches.get(candidate.id);
          mergedEntries.push(patch ? { ...candidate, ...patch } : candidate);
          if (mergedEntries.length >= MAX_ENTRIES) break;
        }

        const mergedAliases: PlayerAliases = sanitizeAliases(storedAliases);
        for (const removed of pendingRemovedAliases) delete mergedAliases[removed];
        for (const [k, v] of pendingSetAliases.entries()) mergedAliases[k] = v;

        pendingAddedEntries.length = 0;
        pendingRemovedIds.clear();
        pendingUpdatedPatches.clear();
        pendingRemovedAliases.clear();
        pendingSetAliases.clear();

        set({ entries: mergedEntries, playerAliases: mergedAliases, loaded: true });
        if (hadEntryMutations) void idbSet(KEY, mergedEntries);
        if (hadAliasMutations) void idbSet(ALIASES_KEY, mergedAliases);
      })
      .finally(() => {
        loadPromise = null;
      });
    return loadPromise;
  },

  add(entry) {
    if (get().entries.some((e) => e.id === entry.id)) return;
    const entries = [entry, ...get().entries].slice(0, MAX_ENTRIES);
    if (!get().loaded) {
      pendingRemovedIds.delete(entry.id);
      pendingAddedEntries.unshift(entry);
    }
    set({ entries });
    if (get().loaded) void idbSet(KEY, entries);
  },

  update(id, patch) {
    const entries = get().entries.map((e) => (e.id === id ? { ...e, ...patch } : e));
    if (!get().loaded) {
      pendingUpdatedPatches.set(id, { ...pendingUpdatedPatches.get(id), ...patch });
    }
    set({ entries });
    if (get().loaded) void idbSet(KEY, entries);
  },

  remove(id) {
    const entries = get().entries.filter((e) => e.id !== id);
    if (!get().loaded) {
      pendingRemovedIds.add(id);
      const idx = pendingAddedEntries.findIndex((e) => e.id === id);
      if (idx >= 0) pendingAddedEntries.splice(idx, 1);
      pendingUpdatedPatches.delete(id);
    }
    set({ entries });
    if (get().loaded) void idbSet(KEY, entries);
  },

  setAlias(sourceKey, targetKey) {
    if (!sourceKey || !targetKey || sourceKey === targetKey) return;
    const playerAliases = { ...get().playerAliases, [sourceKey]: targetKey };
    if (!get().loaded) {
      pendingRemovedAliases.delete(sourceKey);
      pendingSetAliases.set(sourceKey, targetKey);
    }
    set({ playerAliases });
    if (get().loaded) void idbSet(ALIASES_KEY, playerAliases);
  },

  setAliases(pairs) {
    const valid = pairs.filter(([sourceKey, targetKey]) => sourceKey && targetKey && sourceKey !== targetKey);
    if (valid.length === 0) return;
    const playerAliases = { ...get().playerAliases };
    for (const [sourceKey, targetKey] of valid) {
      playerAliases[sourceKey] = targetKey;
      if (!get().loaded) {
        pendingRemovedAliases.delete(sourceKey);
        pendingSetAliases.set(sourceKey, targetKey);
      }
    }
    set({ playerAliases });
    if (get().loaded) void idbSet(ALIASES_KEY, playerAliases);
  },

  removeAlias(sourceKey) {
    const hadLoaded = sourceKey in get().playerAliases;
    if (!hadLoaded && get().loaded) return;
    const playerAliases = { ...get().playerAliases };
    delete playerAliases[sourceKey];
    if (!get().loaded) {
      pendingSetAliases.delete(sourceKey);
      pendingRemovedAliases.add(sourceKey);
    }
    set({ playerAliases });
    if (get().loaded) void idbSet(ALIASES_KEY, playerAliases);
  },
}));
