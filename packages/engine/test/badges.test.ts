import { describe, expect, it } from 'vitest';
import { BADGE_IDS, badgesByPlayer, earnedBadgeEvents, isBadgeId, replay, type Action, type DieFace, type GameEvent, type Score } from '../src/index.ts';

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

  it('B5/H2: leaving to absent resets witch streak so round 10 does not award iron-witch', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'witchAppointed', round: 1, playerId: 'a', previous: null },
      { type: 'playerStatusChanged', playerId: 'a', status: 'absent' },
      { type: 'roundEnded', round: 10, results: [{ playerId: 'b', score: 65, coward: false }], lowest: [] },
    ];
    expect(badgesByPlayer(events)).toEqual({});
  });

  it('B5/H2: mid-round leaving finishes the current round before absent resets the streak on next round start', () => {
    const finishedTenth: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'witchAppointed', round: 1, playerId: 'a', previous: null },
      { type: 'playerStatusChanged', playerId: 'a', status: 'leaving' },
      { type: 'roundEnded', round: 10, results: [{ playerId: 'a', score: 65, coward: false }], lowest: [] },
      { type: 'playerStatusChanged', playerId: 'a', status: 'absent' },
    ];
    expect(earnedBadgeEvents(finishedTenth)).toEqual([{ playerId: 'a', badgeId: 'iron-witch', eventIndex: 3 }]);

    const leftBeforeTenth: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'witchAppointed', round: 1, playerId: 'a', previous: null },
      { type: 'playerStatusChanged', playerId: 'a', status: 'leaving' },
      { type: 'roundEnded', round: 5, results: [{ playerId: 'a', score: 65, coward: false }], lowest: [] },
      { type: 'playerStatusChanged', playerId: 'a', status: 'absent' },
      { type: 'roundStarted', round: 6, order: ['b', 'c'] },
      { type: 'roundEnded', round: 10, results: [{ playerId: 'b', score: 65, coward: false }], lowest: [] },
    ];
    expect(badgesByPlayer(leftBeforeTenth)).toEqual({});
  });

  it('B5/H2: after absent reset, rejoining and rolling 11 starts a fresh 10-round iron-witch streak', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'witchAppointed', round: 1, playerId: 'a', previous: null },
      { type: 'playerStatusChanged', playerId: 'a', status: 'absent' },
      { type: 'playerStatusChanged', playerId: 'a', status: 'active' },
      { type: 'witchAppointed', round: 4, playerId: 'a', previous: 'a' },
      { type: 'roundEnded', round: 12, results: [{ playerId: 'a', score: 65, coward: false }], lowest: [] },
    ];
    expect(badgesByPlayer(events)).toEqual({});

    events.push({ type: 'roundEnded', round: 13, results: [{ playerId: 'a', score: 65, coward: false }], lowest: [] });
    expect(earnedBadgeEvents(events)).toEqual([{ playerId: 'a', badgeId: 'iron-witch', eventIndex: 6 }]);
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

  it('B6: ending 3 consecutive rounds on 21 unlocks high-roller and resets on non-21 or skipped rounds', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      {
        type: 'roundEnded',
        round: 1,
        results: [
          { playerId: 'a', score: 21, coward: false },
          { playerId: 'b', score: 21, coward: false },
        ],
        lowest: ['a', 'b'],
      },
      {
        type: 'roundEnded',
        round: 2,
        results: [
          { playerId: 'a', score: 21, coward: false },
          { playerId: 'b', score: 54, coward: false },
        ],
        lowest: ['b'],
      },
      {
        type: 'roundEnded',
        round: 3,
        results: [{ playerId: 'b', score: 21, coward: false }],
        lowest: [],
      },
      {
        type: 'roundEnded',
        round: 4,
        results: [
          { playerId: 'a', score: 21, coward: false },
          { playerId: 'b', score: 21, coward: false },
        ],
        lowest: [],
      },
      {
        type: 'roundEnded',
        round: 5,
        results: [
          { playerId: 'a', score: 21, coward: false },
          { playerId: 'b', score: 21, coward: false },
        ],
        lowest: [],
      },
      {
        type: 'roundEnded',
        round: 6,
        results: [
          { playerId: 'a', score: 55, coward: false },
          { playerId: 'b', score: 21, coward: false },
        ],
        lowest: ['a'],
      },
    ];
    expect(earnedBadgeEvents(events)).toEqual([{ playerId: 'b', badgeId: 'high-roller', eventIndex: 5 }]);
    expect(badgesByPlayer(events)).toEqual({ b: ['high-roller'] });
  });

  it('B7: three invalidThrows in one round unlocks need-glasses on the 3rd miss and resets next round', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'invalidThrow', round: 1, playerId: 'a' },
      { type: 'invalidThrow', round: 1, playerId: 'a' },
      { type: 'roundStarted', round: 2, order: ['b', 'a'] },
      { type: 'invalidThrow', round: 2, playerId: 'a' },
      { type: 'invalidThrow', round: 2, playerId: 'b' },
      { type: 'invalidThrow', round: 2, playerId: 'b' },
      { type: 'invalidThrow', round: 2, playerId: 'b' },
    ];
    expect(earnedBadgeEvents(events)).toEqual([{ playerId: 'b', badgeId: 'need-glasses', eventIndex: 7 }]);
    expect(badgesByPlayer(events)).toEqual({ b: ['need-glasses'] });
  });

  it('B8: apprentice is a canonical badge ID that is not awarded by game events', () => {
    const events: GameEvent[] = [
      { type: 'roundStarted', round: 1, order: ['a', 'b'] },
      { type: 'turnStarted', round: 1, playerId: 'a' },
      { type: 'turnEnded', round: 1, playerId: 'a', score: 21, coward: false, reason: 'stopped' },
    ];
    expect(isBadgeId('apprentice')).toBe(true);
    expect(BADGE_IDS).toContain('apprentice');
    expect(earnedBadgeEvents(events).some((e) => e.badgeId === 'apprentice')).toBe(false);
    expect(badgesByPlayer(events)).toEqual({});
  });

  describe('B9: daredevil', () => {
    const start = (round: number, playerId: string): GameEvent => ({ type: 'turnStarted', round, playerId });
    const thrown = (round: number, playerId: string, dice: [DieFace, DieFace], score: Score): GameEvent => ({
      type: 'thrown',
      round,
      playerId,
      dice,
      score,
      counted: true,
      heldValue: null,
      throwNumber: 1,
    });
    const ended = (round: number, playerId: string, score: Score): GameEvent => ({
      type: 'turnEnded',
      round,
      playerId,
      score,
      coward: false,
      reason: 'stopped',
    });
    const order: GameEvent = { type: 'roundStarted', round: 1, order: ['a', 'b'] };

    it('B9: a second throw after a 21 in the same turn unlocks daredevil on that throw', () => {
      const events = [order, start(1, 'a'), thrown(1, 'a', [2, 1], 21), thrown(1, 'a', [5, 3], 53), ended(1, 'a', 53)];
      expect(earnedBadgeEvents(events)).toEqual([{ playerId: 'a', badgeId: 'daredevil', eventIndex: 3 }]);
      expect(isBadgeId('daredevil')).toBe(true);
      expect(BADGE_IDS).toHaveLength(9);
    });

    it('B9: an invalid or crooked throw after a 21 also counts', () => {
      const after: GameEvent[] = [
        { type: 'invalidThrow', round: 1, playerId: 'a' },
        { type: 'cockedThrow', round: 1, playerId: 'a', cocked: [true, false] },
      ];
      for (const next of after) {
        const events = [order, start(1, 'a'), thrown(1, 'a', [2, 1], 21), next];
        expect(earnedBadgeEvents(events)).toEqual([{ playerId: 'a', badgeId: 'daredevil', eventIndex: 3 }]);
      }
    });

    it('B9: keeping a 21, or throwing in a later turn, does not unlock daredevil', () => {
      const events = [
        order,
        start(1, 'a'),
        thrown(1, 'a', [2, 1], 21),
        ended(1, 'a', 21),
        start(1, 'b'),
        thrown(1, 'b', [5, 3], 53),
        ended(1, 'b', 53),
        start(2, 'a'),
        thrown(2, 'a', [6, 3], 63),
        thrown(2, 'a', [2, 1], 21),
        ended(2, 'a', 21),
      ];
      expect(earnedBadgeEvents(events)).toEqual([]);
    });

    it('B9: is awarded once per player per game and never in a solo game', () => {
      const turn = [start(1, 'a'), thrown(1, 'a', [2, 1], 21), thrown(1, 'a', [2, 1], 21), thrown(1, 'a', [5, 3], 53), ended(1, 'a', 53)];
      expect(earnedBadgeEvents([order, ...turn, ...turn])).toHaveLength(1);
      expect(earnedBadgeEvents(turn)).toEqual([]);
    });

    it('B9: a real turn that throws on after 21 unlocks daredevil (T6)', () => {
      const actions: Action[] = [
        { type: 'addPlayer', id: 'a', name: 'A' },
        { type: 'addPlayer', id: 'b', name: 'B' },
        { type: 'setSeatOrder', seatOrder: ['a', 'b'] },
        { type: 'startRound', starterId: 'a' },
        { type: 'throw', dice: [2, 1] },
        { type: 'throw', dice: [6, 4] },
      ];
      expect(badgesByPlayer(replay(actions).events)).toEqual({ a: ['daredevil'] });
    });
  });
});
