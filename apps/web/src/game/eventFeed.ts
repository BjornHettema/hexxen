import { earnedBadgeEvents, type BadgeId, type DieFace, type DrinkReason, type GameEvent } from '@hexxen/engine';
import type { Key } from '../i18n/index.ts';
import type { Big, DrinkBreakdownItem } from './Notifications.tsx';

type RoundEnded = Extract<GameEvent, { type: 'roundEnded' }>;

export type FeedSound = 'coin' | 'slideWhistle' | 'fanfare' | 'badgeChime';

export type FeedToast =
  | { kind: 'drink'; reason: DrinkReason; ids: string[]; causedBy: string | null }
  | { kind: 'text'; key: Key; playerId: string; n?: number }
  | { kind: 'badge'; badgeId: BadgeId; playerId: string };

export interface Feed {
  bigs: Omit<Big, 'id'>[];
  toasts: FeedToast[];
  sounds: FeedSound[];
  lastRound: RoundEnded | null;
}

export interface FeedOptions {
  online: boolean;
  waterEvery: number;
  controls: (playerId: string) => boolean;
  base?: number;
  priorEvents?: readonly GameEvent[];
  hasBadge?: (playerId: string, badgeId: BadgeId) => boolean;
}

const QUIET_REASONS = new Set<DrinkReason>(['witchToast', 'lowest']);
const ACTIVE_SELF_REASONS = new Set<DrinkReason>(['coward', 'incapable']);

export function catchUpDrinksFor(
  events: readonly GameEvent[],
  controls: (playerId: string) => boolean,
): Omit<Big, 'id'> | null {
  let lastScore: number | null = null;
  let lastDice: [DieFace, DieFace] | null = null;
  const affected = new Set<string>();
  const byReason = new Map<DrinkReason, DrinkBreakdownItem>();
  let totalSips = 0;

  for (const e of events) {
    if (e.type === 'thrown') {
      lastScore = e.score;
      lastDice = e.dice;
      continue;
    }
    if (e.type !== 'drink' || ACTIVE_SELF_REASONS.has(e.reason)) continue;
    const mine = e.playerIds.filter((id) => controls(id));
    if (mine.length === 0) continue;
    for (const id of mine) affected.add(id);
    totalSips += e.sips * mine.length;
    const existing = byReason.get(e.reason);
    if (existing) {
      existing.count += e.sips * mine.length;
      if (e.reason === 'witchDouble' && lastScore !== null) {
        existing.scores = [...(existing.scores ?? []), lastScore];
      }
    } else {
      const item: DrinkBreakdownItem = { reason: e.reason, count: e.sips * mine.length };
      if (e.reason === 'witchDouble' && lastScore !== null) {
        item.scores = [lastScore];
      }
      byReason.set(e.reason, item);
    }
  }

  if (totalSips === 0) return null;
  const breakdown = [...byReason.values()];
  const hasSingleDouble = breakdown.length === 1 && breakdown[0]!.reason === 'witchDouble' && breakdown[0]!.count === 1 && lastDice;
  return {
    kind: 'catchUpDrinks',
    ids: [...affected],
    count: totalSips,
    breakdown,
    ...(hasSingleDouble && lastDice ? { dice: lastDice } : {}),
  };
}

export function feedFor(events: readonly GameEvent[], opts: FeedOptions): Feed {
  const feed: Feed = { bigs: [], toasts: [], sounds: [], lastRound: null };
  const ownSingle = (ids: string[]) => ids.length === 1 && opts.controls(ids[0]!);
  const mine = (ids: string[]) => ids.some((id) => opts.controls(id));
  const base = opts.base ?? 0;
  let lastThrown: { dice: [DieFace, DieFace]; score: number; playerId: string } | null = null;
  let milestoneChime = false;

  events.forEach((e, i) => {
    const key = (kind: string) => `${kind}:${base + i}`;
    switch (e.type) {
      case 'roundStarted':
        if (e.round === 50) {
          feed.toasts.push({ kind: 'text', key: 'toast.milestone50', playerId: '', n: 50 });
          milestoneChime = true;
        } else if (e.round === 100) {
          feed.toasts.push({ kind: 'text', key: 'toast.milestone100', playerId: '', n: 100 });
          milestoneChime = true;
        }
        break;
      case 'witchAppointed': {
        const own = opts.controls(e.playerId);
        feed.bigs.push({
          kind: 'witch',
          ids: [e.playerId],
          key: key('witch'),
          ...(own ? {} : { quiet: true }),
          ...(opts.online && !own ? { waitFor: [e.playerId] } : {}),
        });
        break;
      }
      case 'roundEnded': {
        const low = e.results.find((r) => e.lowest.includes(r.playerId));
        const everyone = e.results.length > 1 && e.lowest.length === e.results.length;
        const allTwentyOne = everyone && low?.score === 21;
        if (allTwentyOne) {
          feed.bigs.push({
            kind: 'allTwentyOne',
            ids: e.lowest,
            score: 21,
            key: key('lowest'),
          });
        } else {
          const own = everyone || mine(e.lowest);
          feed.bigs.push({
            kind: everyone ? 'everyone' : 'lowest',
            ids: e.lowest,
            key: key('lowest'),
            ...(low ? { score: low.score } : {}),
            ...(own ? {} : { quiet: true }),
            ...(opts.online && !own ? { waitFor: e.lowest } : {}),
          });
        }
        if (opts.waterEvery > 0 && e.round % opts.waterEvery === 0) {
          feed.bigs.push({ kind: 'water', ids: [], count: e.round, key: key('water') });
        }
        feed.lastRound = e;
        break;
      }
      case 'drink': {
        const causedBy = e.causedBy ? { causedBy: e.causedBy } : {};
        if (e.reason === 'everyoneElse') {
          const own = !!e.causedBy && opts.controls(e.causedBy);
          feed.bigs.push({ kind: 'thirtyOne', ids: e.playerIds, key: key('thirtyOne'), ...causedBy, ...(own ? {} : { quiet: true }) });
        } else if (e.reason === 'witchDouble' && ownSingle(e.playerIds)) {
          const ownThrow = !!e.causedBy && opts.controls(e.causedBy);
          feed.bigs.push({
            kind: 'witchDouble',
            ids: e.playerIds,
            key: key('witchDouble'),
            ...causedBy,
            ...(lastThrown ? { dice: lastThrown.dice, score: lastThrown.score } : {}),
            ...(ownThrow ? { delayMs: 700 } : {}),
          });
        } else if (e.reason === 'coward' && ownSingle(e.playerIds)) {
          feed.bigs.push({ kind: 'coward', ids: e.playerIds, key: key('coward') });
        } else if (e.reason === 'incapable' && ownSingle(e.playerIds)) {
          feed.bigs.push({ kind: 'clumsy', ids: e.playerIds, key: key('clumsy') });
        } else if (!QUIET_REASONS.has(e.reason)) {
          feed.toasts.push({ kind: 'drink', reason: e.reason, ids: e.playerIds, causedBy: e.causedBy });
        }
        break;
      }
      case 'freeThrow':
        if (opts.controls(e.playerId)) feed.sounds.push('coin');
        feed.toasts.push({ kind: 'text', key: 'game.freeThrowToast', playerId: e.playerId });
        break;
      case 'invalidThrow':
        feed.sounds.push('slideWhistle');
        break;
      case 'cockedThrow': {
        const both = e.cocked[0] && e.cocked[1];
        feed.toasts.push({ kind: 'text', key: both ? 'toast.cockedBoth' : 'toast.cockedOne', playerId: e.playerId });
        break;
      }
      case 'thrown':
        lastThrown = { dice: e.dice, score: e.score, playerId: e.playerId };
        if (e.score === 21) feed.sounds.push('fanfare');
        break;
      case 'fairPlayWarning':
        feed.toasts.push({ kind: 'text', key: 'fair.warning', playerId: e.playerId, n: e.roundsAsWitch });
        break;
      case 'turnSkipped':
        if (opts.online) feed.toasts.push({ kind: 'text', key: 'online.skipped', playerId: e.playerId });
        break;
      case 'playerQuit':
        if (opts.online) feed.toasts.push({ kind: 'text', key: 'online.left', playerId: e.playerId });
        break;
      case 'playerAdded':
        if (opts.online) feed.toasts.push({ kind: 'text', key: 'online.joinedLate', playerId: e.playerId });
        break;
      default:
        break;
    }
  });
  let unlockedAny = false;
  if (opts.priorEvents !== undefined && events.length > 0) {
    const priorLen = opts.priorEvents.length;
    const allBadges = earnedBadgeEvents([...opts.priorEvents, ...events]);
    for (const item of allBadges) {
      if (item.eventIndex < priorLen) continue;
      if (opts.hasBadge?.(item.playerId, item.badgeId)) continue;
      feed.toasts.push({ kind: 'badge', badgeId: item.badgeId, playerId: item.playerId });
      unlockedAny = true;
    }
  }
  if (unlockedAny || milestoneChime) feed.sounds.push('badgeChime');
  return feed;
}
