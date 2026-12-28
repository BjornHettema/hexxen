import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@hexxen/engine';
import { catchUpDrinksFor, feedFor } from '../src/game/eventFeed.ts';

const base = { online: false, waterEvery: 5, controls: () => true };
const drink = (reason: Extract<GameEvent, { type: 'drink' }>['reason'], ids: string[], causedBy: string | null = null): GameEvent => ({
  type: 'drink',
  round: 1,
  playerIds: ids,
  sips: 1,
  reason,
  causedBy,
});
const roundEnded = (round: number): GameEvent => ({
  type: 'roundEnded',
  round,
  results: [
    { playerId: 'a', score: 41, coward: false },
    { playerId: 'b', score: 63, coward: false },
  ],
  lowest: ['a'],
});

describe('feedFor', () => {
  it('a witch double is a big popup on the Witch phone, before the lowest score', () => {
    const feed = feedFor([drink('witchDouble', ['w'], 'b'), roundEnded(2)], base);
    expect(feed.bigs.map((b) => b.kind)).toEqual(['witchDouble', 'lowest']);
    expect(feed.lastRound?.round).toBe(2);
    expect(feedFor([drink('witchDouble', ['w'], 'b')], base).bigs.map((b) => b.kind)).toEqual(['witchDouble']);
  });

  it('a witch double is a small notice on the other phones', () => {
    const feed = feedFor([drink('witchDouble', ['w'], 'b')], { ...base, online: true, controls: (id) => id === 'b' });
    expect(feed.bigs).toEqual([]);
    expect(feed.toasts).toEqual([{ kind: 'drink', reason: 'witchDouble', ids: ['w'], causedBy: 'b' }]);
  });

  it('coward and clumsy popups only on the phone that controls the player', () => {
    const mine = feedFor([drink('coward', ['a']), drink('incapable', ['a'])], base);
    expect(mine.bigs.map((b) => b.kind)).toEqual(['coward', 'clumsy']);
    const other = feedFor([drink('coward', ['a']), drink('incapable', ['a'])], { ...base, controls: () => false });
    expect(other.bigs).toEqual([]);
    expect(other.toasts.map((t) => t.kind)).toEqual(['drink', 'drink']);
  });

  it('D2: coward after first-throw 32 stop shows popup on thrower phone and toast on watcher phone', () => {
    const events: GameEvent[] = [
      { type: 'thrown', round: 1, playerId: 'a', dice: [3, 2], score: 32, counted: false, heldValue: null, throwNumber: 1 },
      { type: 'freeThrow', round: 1, playerId: 'a' },
      drink('coward', ['a'], 'a'),
    ];
    const thrower = feedFor(events, { ...base, online: true, controls: (id) => id === 'a' });
    expect(thrower.bigs.map((b) => b.kind)).toEqual(['coward']);
    const watcher = feedFor(events, { ...base, online: true, controls: (id) => id === 'b' });
    expect(watcher.bigs).toEqual([]);
    expect(watcher.toasts).toContainEqual({ kind: 'drink', reason: 'coward', ids: ['a'], causedBy: 'a' });
  });

  it('water reminder every N rounds, and never when switched off', () => {
    expect(feedFor([roundEnded(5)], base).bigs.map((b) => b.kind)).toEqual(['lowest', 'water']);
    expect(feedFor([roundEnded(4)], base).bigs.map((b) => b.kind)).toEqual(['lowest']);
    expect(feedFor([roundEnded(5)], { ...base, waterEvery: 0 }).bigs.map((b) => b.kind)).toEqual(['lowest']);
  });

  it('sounds for 21, a free throw and an off-table throw', () => {
    const feed = feedFor(
      [
        { type: 'thrown', round: 1, playerId: 'a', dice: [2, 1], score: 21, counted: true, heldValue: null, throwNumber: 1 },
        { type: 'freeThrow', round: 1, playerId: 'a' },
        { type: 'invalidThrow', round: 1, playerId: 'a' },
      ],
      base,
    );
    expect(feed.sounds).toEqual(['fanfare', 'coin', 'slideWhistle']);
    expect(feed.toasts).toEqual([{ kind: 'text', key: 'game.freeThrowToast', playerId: 'a' }]);
  });

  it('sounds of 11, 31, 32 and the lowest score only play on the phone they concern', () => {
    const online = { ...base, online: true, controls: (id: string) => id === 'a' };
    const events: GameEvent[] = [
      { type: 'witchAppointed', round: 1, playerId: 'b', previous: null },
      drink('everyoneElse', ['a'], 'b'),
      { type: 'freeThrow', round: 1, playerId: 'b' },
      { type: 'thrown', round: 1, playerId: 'b', dice: [2, 1], score: 21, counted: true, heldValue: null, throwNumber: 1 },
    ];
    const other = feedFor(events, online);
    expect(other.bigs.map((b) => [b.kind, !!b.quiet])).toEqual([
      ['witch', true],
      ['thirtyOne', true],
    ]);
    expect(other.sounds).toEqual(['fanfare']);
    const own = feedFor(events, { ...online, controls: (id: string) => id === 'b' });
    expect(own.bigs.map((b) => !!b.quiet)).toEqual([false, false]);
    expect(own.sounds).toEqual(['coin', 'fanfare']);
    expect(feedFor([roundEnded(1)], online).bigs[0]?.quiet).toBeUndefined();
    expect(feedFor([roundEnded(1)], { ...online, controls: () => false }).bigs[0]?.quiet).toBe(true);
  });

  it('online, only the Witch and the drinker get a continue button; others wait for them', () => {
    const online = { ...base, online: true, controls: (id: string) => id === 'b', base: 40 };
    const feed = feedFor([{ type: 'witchAppointed', round: 1, playerId: 'a', previous: null }, roundEnded(1)], online);
    expect(feed.bigs.map((b) => [b.kind, b.key, b.waitFor])).toEqual([
      ['witch', 'witch:40', ['a']],
      ['lowest', 'lowest:41', ['a']],
    ]);
    const drinker = feedFor([roundEnded(1)], { ...online, controls: (id: string) => id === 'a' });
    expect(drinker.bigs[0]?.waitFor).toBeUndefined();
    expect(feedFor([roundEnded(1)], { ...base, controls: () => false }).bigs[0]?.waitFor).toBeUndefined();
  });

  it('cockedThrow emits a silent toast with zero sounds', () => {
    const one = feedFor([{ type: 'cockedThrow', round: 1, playerId: 'a', cocked: [true, false] }], base);
    expect(one.toasts).toEqual([{ kind: 'text', key: 'toast.cockedOne', playerId: 'a' }]);
    expect(one.sounds).toEqual([]);
    expect(one.bigs).toEqual([]);

    const both = feedFor([{ type: 'cockedThrow', round: 1, playerId: 'b', cocked: [true, true] }], {
      ...base,
      online: true,
      controls: () => false,
    });
    expect(both.toasts).toEqual([{ kind: 'text', key: 'toast.cockedBoth', playerId: 'b' }]);
    expect(both.sounds).toEqual([]);
    expect(both.bigs).toEqual([]);
  });

  it('join, skip and quit notices only in online games', () => {
    const events: GameEvent[] = [
      { type: 'turnSkipped', round: 1, playerId: 'a' },
      { type: 'playerQuit', playerId: 'b' },
    ];
    expect(feedFor(events, base).toasts).toEqual([]);
    expect(feedFor(events, { ...base, online: true }).toasts.map((t) => t.kind === 'text' && t.key)).toEqual([
      'online.skipped',
      'online.left',
    ]);
  });

  it('witchDouble includes rolled dice, score, and delay when the phone threw it', () => {
    const events: GameEvent[] = [
      { type: 'thrown', round: 1, playerId: 'w', dice: [4, 4], score: 44, counted: true, heldValue: null, throwNumber: 1 },
      drink('witchDouble', ['w'], 'w'),
    ];
    const selfFeed = feedFor(events, { ...base, controls: (id) => id === 'w' });
    expect(selfFeed.bigs[0]).toMatchObject({
      kind: 'witchDouble',
      dice: [4, 4],
      score: 44,
      delayMs: 700,
    });
    const otherThrow: GameEvent[] = [
      { type: 'thrown', round: 1, playerId: 'b', dice: [6, 6], score: 66, counted: true, heldValue: null, throwNumber: 1 },
      drink('witchDouble', ['w'], 'b'),
    ];
    const witchFeed = feedFor(otherThrow, { ...base, online: true, controls: (id) => id === 'w' });
    expect(witchFeed.bigs[0]).toMatchObject({
      kind: 'witchDouble',
      dice: [6, 6],
      score: 66,
    });
    expect(witchFeed.bigs[0]?.delayMs).toBeUndefined();
  });

  it('all players rolling 21 emits a non-quiet allTwentyOne celebration', () => {
    const all21: GameEvent = {
      type: 'roundEnded',
      round: 3,
      results: [
        { playerId: 'a', score: 21, coward: false },
        { playerId: 'b', score: 21, coward: false },
      ],
      lowest: ['a', 'b'],
    };
    const feed = feedFor([all21], { ...base, online: true, controls: () => false });
    expect(feed.bigs[0]).toMatchObject({ kind: 'allTwentyOne', score: 21 });
    expect(feed.bigs[0]?.quiet).toBeUndefined();
    expect(feed.bigs[0]?.waitFor).toBeUndefined();

    const all44: GameEvent = {
      type: 'roundEnded',
      round: 3,
      results: [
        { playerId: 'a', score: 44, coward: false },
        { playerId: 'b', score: 44, coward: false },
      ],
      lowest: ['a', 'b'],
    };
    expect(feedFor([all44], base).bigs[0]?.kind).toBe('everyone');
  });

  it('catchUpDrinksFor summarizes missed drinks for controlled players only', () => {
    const events: GameEvent[] = [
      { type: 'thrown', round: 2, playerId: 'b', dice: [5, 5], score: 55, counted: true, heldValue: null, throwNumber: 1 },
      drink('witchDouble', ['w'], 'b'),
      { type: 'thrown', round: 2, playerId: 'b', dice: [3, 1], score: 31, counted: true, heldValue: null, throwNumber: 2 },
      drink('everyoneElse', ['w', 'c'], 'b'),
      { type: 'thrown', round: 3, playerId: 'c', dice: [6, 6], score: 66, counted: true, heldValue: null, throwNumber: 1 },
      drink('witchDouble', ['w'], 'c'),
      drink('coward', ['w'], 'w'),
    ];
    const summary = catchUpDrinksFor(events, (id) => id === 'w');
    expect(summary).toMatchObject({
      kind: 'catchUpDrinks',
      ids: ['w'],
      count: 3,
      breakdown: [
        { reason: 'witchDouble', count: 2, scores: [55, 66] },
        { reason: 'everyoneElse', count: 1 },
      ],
    });
    expect(catchUpDrinksFor(events, (id) => id === 'x')).toBeNull();
  });

  it('emits badge toast and badgeChime only for newly unlocked badges not already owned or in priorEvents', () => {
    const prior: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'turnStarted', round: 1, playerId: 'a' },
      { type: 'turnEnded', round: 1, playerId: 'a', score: 11, coward: false, reason: 'stopped' },
      { type: 'turnStarted', round: 1, playerId: 'b' },
    ];
    const fresh: GameEvent[] = [
      { type: 'turnEnded', round: 1, playerId: 'b', score: 11, coward: false, reason: 'stopped' },
    ];
    const feed = feedFor(fresh, { ...base, priorEvents: prior });
    expect(feed.toasts).toContainEqual({ kind: 'badge', badgeId: 'unlucky-11', playerId: 'b' });
    expect(feed.toasts.some((t) => t.kind === 'badge' && t.playerId === 'a')).toBe(false);
    expect(feed.sounds).toContain('badgeChime');

    const alreadyOwned = feedFor(fresh, {
      ...base,
      priorEvents: prior,
      hasBadge: (id, badge) => id === 'b' && badge === 'unlucky-11',
    });
    expect(alreadyOwned.toasts.some((t) => t.kind === 'badge')).toBe(false);
    expect(alreadyOwned.sounds).not.toContain('badgeChime');
  });

  it('emits milestone toast and deduplicated badgeChime at rounds 50 and 100 only', () => {
    expect(feedFor([{ type: 'roundStarted', round: 49, order: ['a', 'b'] }], base).toasts).toEqual([]);
    expect(feedFor([{ type: 'roundStarted', round: 51, order: ['a', 'b'] }], base).toasts).toEqual([]);

    const r50 = feedFor([{ type: 'roundStarted', round: 50, order: ['a', 'b'] }], base);
    expect(r50.toasts).toContainEqual({ kind: 'text', key: 'toast.milestone50', playerId: '', n: 50 });
    expect(r50.sounds).toEqual(['badgeChime']);

    const r100 = feedFor([{ type: 'roundStarted', round: 100, order: ['a', 'b'] }], base);
    expect(r100.toasts).toContainEqual({ kind: 'text', key: 'toast.milestone100', playerId: '', n: 100 });
    expect(r100.sounds).toEqual(['badgeChime']);

    const prior: GameEvent[] = [
      { type: 'roundStarted', round: 49, order: ['a', 'b'] },
      { type: 'turnStarted', round: 49, playerId: 'a' },
    ];
    const combined: GameEvent[] = [
      { type: 'turnEnded', round: 49, playerId: 'a', score: 11, coward: false, reason: 'stopped' },
      { type: 'roundStarted', round: 50, order: ['a', 'b'] },
    ];
    const both = feedFor(combined, { ...base, priorEvents: prior });
    expect(both.toasts).toContainEqual({ kind: 'text', key: 'toast.milestone50', playerId: '', n: 50 });
    expect(both.toasts).toContainEqual({ kind: 'badge', badgeId: 'unlucky-11', playerId: 'a' });
    expect(both.sounds.filter((s) => s === 'badgeChime')).toHaveLength(1);
  });
});
