import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@hexxen/engine';
import { feedFor } from '../src/game/eventFeed.ts';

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
  it('a witch double that ends the round gets its own popup before the lowest score', () => {
    const feed = feedFor([drink('witchDouble', ['w'], 'b'), roundEnded(2)], base);
    expect(feed.bigs.map((b) => b.kind)).toEqual(['witchDouble', 'lowest']);
    expect(feed.lastRound?.round).toBe(2);
  });

  it('a witch double during the round stays a small notice', () => {
    const feed = feedFor([drink('witchDouble', ['w'], 'b')], base);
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
});
