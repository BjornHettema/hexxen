import { describe, expect, it } from 'vitest';
import { apply, createGame, replay, sipsByPlayer, sipsByReason, type Action, type GameEvent } from '../src/index.ts';
import { invalid, ofType, players, start, stop, t } from './helpers.ts';

describe('scenario: 2 rounds, 4 players', () => {
  const actions: Action[] = [
    ...players('A', 'B', 'C', 'D'),

    start('B'),
    t(3, 1),
    t(6, 4),
    stop,
    t(1, 1),
    t(2, 2),
    t(5, 3),
    t(6, 6),
    stop,
    invalid,
    t(3, 2),
    t(4, 1),
    t(4, 2, 4),
    stop,

    start(),
    t(2, 1),
    stop,
    t(5, 5),
    t(1, 1),
    stop,
    t(3, 3),
    t(6, 1),
    stop,
    t(4, 3),
    stop,
  ];
  const game = replay(actions);

  it('sips per player', () => {
    expect(sipsByPlayer(game.events)).toEqual({ A: 5, B: 4, C: 6, D: 5 });
  });

  it('sips per reason', () => {
    expect(sipsByReason(game.events)).toEqual({
      A: { everyoneElse: 1, witchToast: 2, incapable: 1, lowest: 1 },
      B: { witchToast: 2, witchDouble: 1, lowest: 1 },
      C: { everyoneElse: 1, witchToast: 2, witchDouble: 3 },
      D: { everyoneElse: 1, witchToast: 2, coward: 2 },
    });
  });

  it('final standings', () => {
    expect(game.state).toMatchObject({
      completedRounds: 2,
      lastRoundFinalPlayer: 'D',
      witch: { playerId: 'B', appointedInRound: 2 },
      round: null,
    });
    const ends = ofType(game.events, 'roundEnded');
    expect(ends.map((e) => e.lowest)).toEqual([['A'], ['B']]);
    expect(ends[0]?.results.map((r) => [r.playerId, r.score, r.coward])).toEqual([
      ['B', 64, false],
      ['C', 53, false],
      ['D', 66, true],
      ['A', 42, false],
    ]);
  });

  it('single-clone replay matches sequential apply and preserves initial state', () => {
    const initial = createGame();
    const before = JSON.parse(JSON.stringify(initial)) as typeof initial;
    const replayed = replay(actions, initial);
    expect(initial).toEqual(before);

    let seqState = initial;
    const seqEvents: GameEvent[] = [];
    for (const action of actions) {
      const r = apply(seqState, action);
      seqState = r.state;
      seqEvents.push(...r.events);
    }
    expect(replayed.state).toEqual(seqState);
    expect(replayed.events).toEqual(seqEvents);
  });
});
