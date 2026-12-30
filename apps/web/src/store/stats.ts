import { replay } from '@hexxen/engine';
import type { HistoryEntry, HistoryPlayer, Lang } from '../lib/types.ts';
import { translate } from '../i18n/index.ts';

export type PlayerAliases = Record<string, string>;
export type StatsFilter = 'all' | 'local' | 'online';

export interface ResolutionContext {
  clientProfiles: Map<string, Set<string>>;
}

export interface PlayerAggregate {
  key: string;
  name: string;
  color: string;
  profileId?: string;
  games: number;
  sips: number;
  avgSips: number;
  lowest: number;
  witch: number;
  twentyOnes: number;
  cowards: number;
  turns: number;
  cowardRate: number | null;
  lastPlayedAt: number;
  sourceKeys: string[];
}

export interface RecordEntry {
  value: number;
  entryId: string;
  date: number;
  location?: string;
  playerName?: string;
  playerKey?: string;
  durationMs?: number | null;
}

export interface AllTimeLeader {
  playerKey: string;
  playerName: string;
  value: number;
}

export interface StatsRecords {
  mostSipsEvening: RecordEntry[];
  longestGame: RecordEntry[];
  mostTwentyOnesGame: RecordEntry[];
  mostTwentyOnesAllTime: AllTimeLeader[];
}

export interface LocationStats {
  key: string;
  label: string;
  isEmpty: boolean;
  games: number;
  totalRounds: number;
  totalSips: number;
  avgSipsPerGame: number;
  mostSipsInOneGame: number;
  lastPlayedAt: number;
}

const MAX_DURATION_MS = 12 * 60 * 60 * 1000;
const turnCountCache = new WeakMap<HistoryEntry, Map<string, number>>();

export function isGuestId(id: string): boolean {
  return id.startsWith('guest-');
}

export function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

export function normalizeLocation(location?: string): string {
  return (location ?? '').trim().toLowerCase();
}

export function filterEntries(entries: readonly HistoryEntry[], filter: StatsFilter): HistoryEntry[] {
  if (filter === 'all') return [...entries];
  return entries.filter((e) => e.mode === filter);
}

export function buildResolutionContext(entries: readonly HistoryEntry[]): ResolutionContext {
  const clientProfiles = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (entry.mode !== 'online') continue;
    for (const p of entry.players) {
      if (!p.id || isGuestId(p.id)) continue;
      const pid = p.profileId?.trim();
      if (!pid) continue;
      let set = clientProfiles.get(p.id);
      if (!set) {
        set = new Set<string>();
        clientProfiles.set(p.id, set);
      }
      set.add(pid);
    }
  }
  return { clientProfiles };
}

function followAliases(start: string, aliases: PlayerAliases): string {
  let current = start;
  const visited = new Set<string>([current]);
  for (let i = 0; i < 5; i++) {
    const next = Object.hasOwn(aliases, current) ? aliases[current] : undefined;
    if (!next || typeof next !== 'string' || visited.has(next)) break;
    visited.add(next);
    current = next;
  }
  return current;
}

export function resolveBasePlayerKey(
  player: HistoryPlayer,
  mode: HistoryEntry['mode'],
  context?: ResolutionContext,
): string {
  const profileId = player.profileId?.trim() ?? '';
  if (profileId) return `profile:${profileId}`;

  if (mode === 'online' && player.id && !isGuestId(player.id)) {
    const linkedProfiles = context?.clientProfiles.get(player.id);
    if (linkedProfiles && linkedProfiles.size === 1) {
      return `profile:${[...linkedProfiles][0]!}`;
    }
    if (!linkedProfiles || linkedProfiles.size === 0) {
      return `client:${player.id}`;
    }
  }

  const norm = normalizeName(player.name);
  if (norm) return `name:${norm}`;
  return `id:${player.id}`;
}

export function resolvePlayerKey(
  player: HistoryPlayer,
  mode: HistoryEntry['mode'],
  aliases: PlayerAliases = {},
  context?: ResolutionContext,
): string {
  const base = resolveBasePlayerKey(player, mode, context);
  const profileId = player.profileId?.trim() ?? '';
  const norm = normalizeName(player.name);

  const candidates = [
    base,
    ...(profileId ? [`profile:${profileId}`, profileId] : []),
    ...(player.id ? [player.id] : []),
    ...(mode === 'online' && player.id && !isGuestId(player.id) ? [`client:${player.id}`] : []),
    ...(norm ? [`name:${norm}`] : []),
  ];

  for (const key of candidates) {
    if (Object.hasOwn(aliases, key) && typeof aliases[key] === 'string' && aliases[key]) {
      return followAliases(aliases[key]!, aliases);
    }
  }
  return base;
}

export function getTurnCounts(entry: HistoryEntry): Map<string, number> {
  const cached = turnCountCache.get(entry);
  if (cached) return cached;
  const counts = new Map<string, number>();
  if (entry.actions.length > 0) {
    try {
      const { events } = replay(entry.actions);
      for (const e of events) {
        if (e.type === 'turnEnded') {
          counts.set(e.playerId, (counts.get(e.playerId) ?? 0) + 1);
        }
      }
    } catch {
      counts.clear();
    }
  }
  turnCountCache.set(entry, counts);
  return counts;
}

export function aggregatePlayers(
  entries: readonly HistoryEntry[],
  aliases: PlayerAliases = {},
): PlayerAggregate[] {
  const context = buildResolutionContext(entries);
  const map = new Map<
    string,
    PlayerAggregate & { sourceSet: Set<string> }
  >();

  for (const entry of entries) {
    if (entry.rounds <= 0) continue;
    const turnCounts = getTurnCounts(entry);
    const seenInGame = new Set<string>();

    for (const p of entry.players) {
      const baseKey = resolveBasePlayerKey(p, entry.mode, context);
      const key = resolvePlayerKey(p, entry.mode, aliases, context);
      const turns = turnCounts.get(p.id) ?? 0;

      let agg = map.get(key);
      if (!agg) {
        agg = {
          key,
          name: p.name,
          color: p.color,
          ...(p.profileId?.trim() ? { profileId: p.profileId.trim() } : {}),
          games: 0,
          sips: 0,
          avgSips: 0,
          lowest: 0,
          witch: 0,
          twentyOnes: 0,
          cowards: 0,
          turns: 0,
          cowardRate: null,
          lastPlayedAt: entry.endedAt,
          sourceKeys: [],
          sourceSet: new Set<string>(),
        };
        map.set(key, agg);
      }

      if (entry.endedAt >= agg.lastPlayedAt) {
        agg.lastPlayedAt = entry.endedAt;
        agg.name = p.name;
        agg.color = p.color;
        if (p.profileId?.trim()) agg.profileId = p.profileId.trim();
      }

      agg.sourceSet.add(baseKey);
      if (!seenInGame.has(key)) {
        seenInGame.add(key);
        agg.games += 1;
      }
      agg.sips += p.sips;
      agg.lowest += p.lowest;
      agg.witch += p.witch;
      agg.twentyOnes += p.twentyOnes;
      agg.cowards += p.cowards;
      agg.turns += turns;
    }
  }

  const results: PlayerAggregate[] = [];
  for (const agg of map.values()) {
    const { sourceSet, ...rest } = agg;
    results.push({
      ...rest,
      avgSips: rest.games > 0 ? rest.sips / rest.games : 0,
      cowardRate: rest.turns > 0 ? rest.cowards / rest.turns : null,
      sourceKeys: [...sourceSet].sort(),
    });
  }

  return results.sort((a, b) => b.sips - a.sips || b.games - a.games || a.name.localeCompare(b.name));
}

export function computeRecords(
  entries: readonly HistoryEntry[],
  aliases: PlayerAliases = {},
): StatsRecords {
  const context = buildResolutionContext(entries);
  let maxSips = 0;
  let mostSipsEvening: RecordEntry[] = [];

  let maxRounds = 0;
  let longestGame: RecordEntry[] = [];

  let max21Game = 0;
  let mostTwentyOnesGame: RecordEntry[] = [];

  for (const entry of entries) {
    if (entry.rounds <= 0) continue;

    if (entry.rounds >= maxRounds) {
      const rawDuration = entry.endedAt - entry.startedAt;
      const durationMs = rawDuration > 0 && rawDuration <= MAX_DURATION_MS ? rawDuration : null;
      const rec: RecordEntry = {
        value: entry.rounds,
        entryId: entry.id,
        date: entry.endedAt,
        ...(entry.location?.trim() ? { location: entry.location.trim() } : {}),
        durationMs,
      };
      if (entry.rounds > maxRounds) {
        maxRounds = entry.rounds;
        longestGame = [rec];
      } else {
        longestGame.push(rec);
      }
    }

    for (const p of entry.players) {
      const playerKey = resolvePlayerKey(p, entry.mode, aliases, context);
      if (p.sips > 0 && p.sips >= maxSips) {
        const rec: RecordEntry = {
          value: p.sips,
          entryId: entry.id,
          date: entry.endedAt,
          ...(entry.location?.trim() ? { location: entry.location.trim() } : {}),
          playerName: p.name,
          playerKey,
        };
        if (p.sips > maxSips) {
          maxSips = p.sips;
          mostSipsEvening = [rec];
        } else {
          mostSipsEvening.push(rec);
        }
      }

      if (p.twentyOnes > 0 && p.twentyOnes >= max21Game) {
        const rec: RecordEntry = {
          value: p.twentyOnes,
          entryId: entry.id,
          date: entry.endedAt,
          ...(entry.location?.trim() ? { location: entry.location.trim() } : {}),
          playerName: p.name,
          playerKey,
        };
        if (p.twentyOnes > max21Game) {
          max21Game = p.twentyOnes;
          mostTwentyOnesGame = [rec];
        } else {
          mostTwentyOnesGame.push(rec);
        }
      }
    }
  }

  const players = aggregatePlayers(entries, aliases);
  let max21AllTime = 0;
  let mostTwentyOnesAllTime: AllTimeLeader[] = [];
  for (const p of players) {
    if (p.twentyOnes > 0 && p.twentyOnes >= max21AllTime) {
      const leader: AllTimeLeader = { playerKey: p.key, playerName: p.name, value: p.twentyOnes };
      if (p.twentyOnes > max21AllTime) {
        max21AllTime = p.twentyOnes;
        mostTwentyOnesAllTime = [leader];
      } else {
        mostTwentyOnesAllTime.push(leader);
      }
    }
  }

  return {
    mostSipsEvening,
    longestGame,
    mostTwentyOnesGame,
    mostTwentyOnesAllTime,
  };
}

export function computeLocationStats(
  entries: readonly HistoryEntry[],
  lang: Lang = 'en',
): LocationStats[] {
  const emptyLabel = translate(lang, 'history.locations.none');
  const map = new Map<string, LocationStats>();

  for (const entry of entries) {
    if (entry.rounds <= 0) continue;
    const raw = entry.location?.trim() ?? '';
    const key = normalizeLocation(raw);
    const isEmpty = key === '';
    const gameSips = entry.players.reduce((sum, p) => sum + p.sips, 0);

    let loc = map.get(key);
    if (!loc) {
      loc = {
        key,
        label: isEmpty ? emptyLabel : raw,
        isEmpty,
        games: 0,
        totalRounds: 0,
        totalSips: 0,
        avgSipsPerGame: 0,
        mostSipsInOneGame: 0,
        lastPlayedAt: entry.endedAt,
      };
      map.set(key, loc);
    }

    if (!isEmpty && entry.endedAt >= loc.lastPlayedAt) {
      loc.label = raw;
    }
    if (entry.endedAt > loc.lastPlayedAt) {
      loc.lastPlayedAt = entry.endedAt;
    }

    loc.games += 1;
    loc.totalRounds += entry.rounds;
    loc.totalSips += gameSips;
    if (gameSips > loc.mostSipsInOneGame) loc.mostSipsInOneGame = gameSips;
  }

  const list: LocationStats[] = [];
  for (const loc of map.values()) {
    list.push({
      ...loc,
      avgSipsPerGame: loc.games > 0 ? loc.totalSips / loc.games : 0,
    });
  }

  return list.sort((a, b) => b.games - a.games || b.lastPlayedAt - a.lastPlayedAt || a.label.localeCompare(b.label));
}
