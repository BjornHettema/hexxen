import { describe, expect, it } from 'vitest';
import { badgesByPlayer, earnedBadgeEvents, type GameEvent } from '../src/index.ts';

describe('badges', () => {
  it('B1: ending a turn on 11 unlocks unlucky-11, excluding coward stops', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'turnStarted', round: 1, playerId: 'a' },
      { type: 'turnEnded', round: 1, playerId: 'a', score: 11, coward: true, reason: 'stopped' },
      { type: 'turnStarted', round: 1, playerId: 'b' },
      { type: 'turnEnded', round: 1, playerId: 'b', score: 11, coward: false, reason: 'stopped' },
    ];
    expect(badgesByPlayer(events)).toEqual({ b: ['unlucky-11'] });
  });

  it('B2: three 32s in one turn unlocks lucky-32 and resets across turns', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'turnStarted', round: 1, playerId: 'a' },
      { type: 'thrown', round: 1, playerId: 'a', dice: [3, 2], score: 32, counted: false, heldValue: null, throwNumber: 1 },
      { type: 'thrown', round: 1, playerId: 'a', dice: [3, 2], score: 32, counted: false, heldValue: null, throwNumber: 2 },
      { type: 'turnEnded', round: 1, playerId: 'a', score: 54, coward: false, reason: 'stopped' },
      { type: 'turnStarted', round: 1, playerId: 'b' },
      { type: 'thrown', round: 1, playerId: 'b', dice: [3, 2], score: 32, counted: false, heldValue: null, throwNumber: 1 },
      { type: 'thrown', round: 1, playerId: 'b', dice: [3, 2], score: 32, counted: false, heldValue: null, throwNumber: 2 },
      { type: 'thrown', round: 1, playerId: 'b', dice: [3, 2], score: 32, counted: false, heldValue: null, throwNumber: 3 },
      { type: 'turnEnded', round: 1, playerId: 'b', score: 32, coward: false, reason: 'stopped' },
      { type: 'turnStarted', round: 2, playerId: 'a' },
      { type: 'thrown', round: 2, playerId: 'a', dice: [3, 2], score: 32, counted: false, heldValue: null, throwNumber: 1 },
      { type: 'turnEnded', round: 2, playerId: 'a', score: 32, coward: false, reason: 'stopped' },
    ];
    expect(badgesByPlayer(events)).toEqual({ b: ['lucky-32'] });
  });

  it('B3: three witchDouble drinks caused by the witch herself unlocks witch-cauldron', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'drink', round: 1, playerIds: ['a'], sips: 1, reason: 'witchDouble', causedBy: 'b' },
      { type: 'drink', round: 1, playerIds: ['a'], sips: 1, reason: 'witchDouble', causedBy: 'a' },
      { type: 'drink', round: 1, playerIds: ['a'], sips: 1, reason: 'witchDouble', causedBy: 'a' },
      { type: 'drink', round: 2, playerIds: ['a'], sips: 1, reason: 'witchDouble', causedBy: 'a' },
    ];
    expect(badgesByPlayer(events)).toEqual({ a: ['witch-cauldron'] });
  });

  it('B4: reaching 100 cumulative sips unlocks centurion-100 exactly at 100', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'drink', round: 1, playerIds: ['a'], sips: 99, reason: 'lowest', causedBy: null },
      { type: 'drink', round: 2, playerIds: ['b'], sips: 99, reason: 'lowest', causedBy: null },
      { type: 'drink', round: 2, playerIds: ['a'], sips: 1, reason: 'witchToast', causedBy: 'b' },
    ];
    expect(badgesByPlayer(events)).toEqual({ a: ['centurion-100'] });
  });

  it('B5: staying active witch for 10 consecutive rounds unlocks iron-witch, preserving appointedInRound on self-11', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'witchAppointed', round: 1, playerId: 'a', previous: null },
      { type: 'roundEnded', round: 9, results: [{ playerId: 'a', score: 65, coward: false }], lowest: [] },
      { type: 'witchAppointed', round: 10, playerId: 'a', previous: 'a' },
      { type: 'roundEnded', round: 10, results: [{ playerId: 'a', score: 65, coward: false }], lowest: [] },
    ];
    const earned = earnedBadgeEvents(events);
    expect(earned).toEqual([{ playerId: 'a', badgeId: 'iron-witch', eventIndex: 4 }]);
  });

  it('B5: quitting resets witch streak so round 10 does not award iron-witch', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'witchAppointed', round: 1, playerId: 'a', previous: null },
      { type: 'playerQuit', playerId: 'a' },
      { type: 'roundEnded', round: 10, results: [{ playerId: 'b', score: 65, coward: false }], lowest: [] },
    ];
    expect(badgesByPlayer(events)).toEqual({});
  });

  it('B1-B5: single-player games do not award any badges', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a'] },
      { type: 'turnStarted', round: 1, playerId: 'a' },
      { type: 'turnEnded', round: 1, playerId: 'a', score: 11, coward: false, reason: 'stopped' },
      { type: 'drink', round: 1, playerIds: ['a'], sips: 100, reason: 'lowest', causedBy: null },
    ];
    expect(earnedBadgeEvents(events)).toEqual([]);
  });
});
