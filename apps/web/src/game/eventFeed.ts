import type { DrinkReason, GameEvent } from '@hexxen/engine';
import type { Key } from '../i18n/index.ts';
import type { Big } from './Notifications.tsx';

type RoundEnded = Extract<GameEvent, { type: 'roundEnded' }>;

export type FeedSound = 'coin' | 'slideWhistle' | 'fanfare';

export type FeedToast =
  | { kind: 'drink'; reason: DrinkReason; ids: string[]; causedBy: string | null }
  | { kind: 'text'; key: Key; playerId: string; n?: number };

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
}

const QUIET_REASONS = new Set<DrinkReason>(['witchToast', 'lowest']);

export function feedFor(events: readonly GameEvent[], opts: FeedOptions): Feed {
  const feed: Feed = { bigs: [], toasts: [], sounds: [], lastRound: null };
  const endsRound = events.some((e) => e.type === 'roundEnded');
  const ownSingle = (ids: string[]) => ids.length === 1 && opts.controls(ids[0]!);

  for (const e of events) {
    switch (e.type) {
      case 'witchAppointed':
        feed.bigs.push({ kind: 'witch', ids: [e.playerId] });
        break;
      case 'roundEnded': {
        const low = e.results.find((r) => e.lowest.includes(r.playerId));
        const everyone = e.results.length > 1 && e.lowest.length === e.results.length;
        feed.bigs.push({ kind: everyone ? 'everyone' : 'lowest', ids: e.lowest, ...(low ? { score: low.score } : {}) });
        if (opts.waterEvery > 0 && e.round % opts.waterEvery === 0) feed.bigs.push({ kind: 'water', ids: [], count: e.round });
        feed.lastRound = e;
        break;
      }
      case 'drink': {
        const causedBy = e.causedBy ? { causedBy: e.causedBy } : {};
        if (e.reason === 'everyoneElse') feed.bigs.push({ kind: 'thirtyOne', ids: e.playerIds, ...causedBy });
        else if (e.reason === 'witchDouble' && endsRound) feed.bigs.push({ kind: 'witchDouble', ids: e.playerIds, ...causedBy });
        else if (e.reason === 'coward' && ownSingle(e.playerIds)) feed.bigs.push({ kind: 'coward', ids: e.playerIds });
        else if (e.reason === 'incapable' && ownSingle(e.playerIds)) feed.bigs.push({ kind: 'clumsy', ids: e.playerIds });
        else if (!QUIET_REASONS.has(e.reason)) {
          feed.toasts.push({ kind: 'drink', reason: e.reason, ids: e.playerIds, causedBy: e.causedBy });
        }
        break;
      }
      case 'freeThrow':
        feed.sounds.push('coin');
        feed.toasts.push({ kind: 'text', key: 'game.freeThrowToast', playerId: e.playerId });
        break;
      case 'invalidThrow':
        feed.sounds.push('slideWhistle');
        break;
      case 'thrown':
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
  }
  return feed;
}
