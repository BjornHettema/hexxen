import { get as idbGet } from 'idb-keyval';
import { BADGE_IDS, badgesByPlayer, isBadgeId, replay, type BadgeId } from '@hexxen/engine';
import type { BadgeMap, HistoryEntry, Profile } from '../lib/types.ts';
import { getPlayerIdentity, syncPlayerBadges, type PlayerIdentity } from '../lib/playerIdentity.ts';
import { useData } from './data.ts';
import { useHistory } from './history.ts';
import {
  buildResolutionContext,
  normalizeName,
  resolvePlayerKey,
  type PlayerAliases,
} from './stats.ts';

const entryBadgeCache = new WeakMap<HistoryEntry, Record<string, BadgeId[]>>();

export function mergeBadgeMaps(a?: BadgeMap, b?: BadgeMap): BadgeMap {
  const out: BadgeMap = {};
  for (const src of [a, b]) {
    if (!src) continue;
    for (const [k, v] of Object.entries(src)) {
      if (!isBadgeId(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
      const ts = Math.floor(v);
      const prev = out[k];
      if (prev === undefined || (ts > 0 && (prev === 0 || ts < prev))) out[k] = ts;
    }
  }
  return out;
}

export function orderedBadgeIds(map?: BadgeMap): BadgeId[] {
  if (!map) return [];
  return BADGE_IDS.filter((id) => map[id] !== undefined);
}

export function entryBadges(entry: HistoryEntry): Record<string, BadgeId[]> {
  const cached = entryBadgeCache.get(entry);
  if (cached) return cached;
  let computed: Record<string, BadgeId[]> = {};
  if (entry.actions.length > 0) {
    try {
      const { events } = replay(entry.actions);
      computed = badgesByPlayer(events);
    } catch {
      computed = {};
    }
  }
  entryBadgeCache.set(entry, computed);
  return computed;
}

function recordEarliest(target: BadgeMap, badgeId: BadgeId, ts: number): void {
  const cleanTs = Number.isFinite(ts) && ts > 0 ? Math.floor(ts) : 0;
  const prev = target[badgeId];
  if (prev === undefined || (cleanTs > 0 && (prev === 0 || cleanTs < prev))) {
    target[badgeId] = cleanTs;
  }
}

export function computeProfileBadgesFromHistory(
  entries: readonly HistoryEntry[],
  profiles: readonly Profile[],
  aliases: PlayerAliases = {},
  onlineProfileId: string | null = null,
  identity: PlayerIdentity | null = null,
): Record<string, BadgeMap> {
  const context = buildResolutionContext(entries);
  const nameCounts = new Map<string, number>();
  for (const p of profiles) {
    const norm = normalizeName(p.name);
    if (norm) nameCounts.set(norm, (nameCounts.get(norm) ?? 0) + 1);
  }

  const keyToProfileIds = new Map<string, string[]>();
  const registerKey = (key: string, profileId: string) => {
    const list = keyToProfileIds.get(key) ?? [];
    if (!list.includes(profileId)) list.push(profileId);
    keyToProfileIds.set(key, list);
  };

  const linkedProfileId =
    onlineProfileId && profiles.some((p) => p.id === onlineProfileId)
      ? onlineProfileId
      : profiles.length === 1
        ? profiles[0]!.id
        : null;

  for (const p of profiles) {
    registerKey(`profile:${p.id}`, p.id);
    if (linkedProfileId && linkedProfileId === p.id && identity?.playerId) {
      registerKey(`profile:${identity.playerId}`, p.id);
    }
    const norm = normalizeName(p.name);
    if (norm && nameCounts.get(norm) === 1) {
      registerKey(`name:${norm}`, p.id);
    }
  }

  const out: Record<string, BadgeMap> = {};
  for (const p of profiles) {
    const base = p.badges ? mergeBadgeMaps(p.badges) : {};
    if (linkedProfileId && linkedProfileId === p.id && identity?.badges) {
      out[p.id] = mergeBadgeMaps(base, identity.badges);
    } else {
      out[p.id] = base;
    }
  }

  const matchProfileIds = (player: HistoryEntry['players'][number], mode: HistoryEntry['mode']): string[] => {
    const matched = new Set<string>();
    const resolved = resolvePlayerKey(player, mode, aliases, context);
    for (const id of keyToProfileIds.get(resolved) ?? []) matched.add(id);

    const pid = player.profileId?.trim();
    if (pid) {
      for (const id of keyToProfileIds.get(`profile:${pid}`) ?? []) matched.add(id);
    }

    const norm = normalizeName(player.name);
    if (norm && !pid && nameCounts.get(norm) === 1) {
      for (const id of keyToProfileIds.get(`name:${norm}`) ?? []) matched.add(id);
    }

    return [...matched];
  };

  for (const entry of entries) {
    const earned = entryBadges(entry);
    const ts = entry.endedAt || entry.startedAt || 0;
    for (const p of entry.players) {
      const ids = Object.hasOwn(earned, p.id) ? earned[p.id] : undefined;
      if (!ids?.length) continue;
      const targets = matchProfileIds(p, entry.mode);
      for (const profileId of targets) {
        const bucket = (out[profileId] ??= {});
        for (const badgeId of ids) recordEarliest(bucket, badgeId, ts);
      }
    }
  }

  return out;
}

export async function reconcileBadgesFromHistory(opts?: {
  entries?: readonly HistoryEntry[];
  profiles?: readonly Profile[];
  aliases?: PlayerAliases;
  onlineProfileId?: string | null;
  identity?: PlayerIdentity | null;
}): Promise<void> {
  const entries = opts?.entries ?? useHistory.getState().entries;
  const profiles = opts?.profiles ?? useData.getState().profiles;
  const aliases = opts?.aliases ?? useHistory.getState().playerAliases;
  const onlineProfileId =
    opts?.onlineProfileId !== undefined
      ? opts.onlineProfileId
      : await idbGet<string>('onlineProfileId').then((v) => v ?? null).catch(() => null);
  const identity = opts?.identity !== undefined ? opts.identity : await getPlayerIdentity();

  if (profiles.length === 0) return;

  const computed = computeProfileBadgesFromHistory(entries, profiles, aliases, onlineProfileId, identity);
  const mergeProfileBadges = useData.getState().mergeProfileBadges;

  for (const p of profiles) {
    const next = computed[p.id];
    if (next && Object.keys(next).length > 0) {
      mergeProfileBadges(p.id, next);
    }
  }

  const syncTargetId =
    onlineProfileId && profiles.some((p) => p.id === onlineProfileId)
      ? onlineProfileId
      : profiles.length === 1
        ? profiles[0]!.id
        : null;
  if (syncTargetId && identity) {
    const toSync = computed[syncTargetId];
    if (toSync && Object.keys(toSync).length > 0) {
      const remoteMerged = await syncPlayerBadges(toSync);
      if (remoteMerged && Object.keys(remoteMerged).length > 0) {
        useData.getState().mergeProfileBadges(syncTargetId, remoteMerged);
      }
    }
  }
}

export function recordLiveBadges(
  profileId: string,
  badges: readonly BadgeId[],
  earnedAt = Date.now(),
): BadgeId[] {
  if (!profileId || badges.length === 0) return [];
  const patch: BadgeMap = {};
  for (const id of badges) patch[id] = earnedAt;
  const added = useData.getState().mergeProfileBadges(profileId, patch);
  if (added.length > 0) {
    void idbGet<string>('onlineProfileId')
      .then((onlineProfileId) => {
        if (onlineProfileId === profileId || useData.getState().profiles.length === 1) {
          const profile = useData.getState().profiles.find((p) => p.id === profileId);
          return syncPlayerBadges(profile?.badges ?? patch);
        }
        return null;
      })
      .catch(() => null);
  }
  return added;
}
