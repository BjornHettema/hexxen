import { describe, expect, it } from 'vitest';
import { apply, nextRoundStarter, replay, type Action } from '../src/index.ts';
import { errorCode, fullRound, leave, ofType, players, rejoin, scoreTurn, start, stop, t } from './helpers.ts';

const ABCD = players('A', 'B', 'C', 'D');

describe('R1: 1 turn per player per round', () => {
  it('round ends after the last player', () => {
    const { state, events } = replay([...players('A', 'B'), start('A'), ...fullRound([6, 5], [6, 4])]);
    expect(state.round).toBeNull();
    expect(state.completedRounds).toBe(1);
    expect(ofType(events, 'roundEnded')[0]?.results.map((r) => r.score)).toEqual([65, 64]);
  });
});

describe('R2: round 1, random starter', () => {
  it('starter required (app draws one)', () => {
    expect(errorCode([...ABCD, start()])).toBe('STARTER_REQUIRED');
  });

  it('order begins at the starter', () => {
    const { state } = replay([...ABCD, start('C')]);
    expect(state.round?.order).toEqual(['C', 'D', 'A', 'B']);
  });

  it('starter must be playing', () => {
    expect(errorCode([...ABCD, start('X')])).toBe('STARTER_NOT_PLAYING');
  });
});

describe('R3: last player starts the next round', () => {
  it('A-B-C-D → D-A-B-C', () => {
    const { state } = replay([...ABCD, start('A'), ...fullRound([6, 5], [6, 4], [6, 3], [6, 2]), start()]);
    expect(state.round?.order).toEqual(['D', 'A', 'B', 'C']);
  });

  it('manual starter allowed as correction', () => {
    const { state } = replay([...ABCD, start('A'), ...fullRound([6, 5], [6, 4], [6, 3], [6, 2]), start('B')]);
    expect(state.round?.order).toEqual(['B', 'C', 'D', 'A']);
  });
});

describe('R4: direction = seat order', () => {
  it('different seat order → different turn order', () => {
    const { state } = replay([...players('A', 'B', 'C'), { type: 'setSeatOrder', seatOrder: ['A', 'C', 'B'] }, start('A')]);
    expect(state.round?.order).toEqual(['A', 'C', 'B']);
  });

  it('new player on a chosen seat', () => {
    const { state } = replay([...players('A', 'B'), { type: 'addPlayer', id: 'C', name: 'C', seatIndex: 1 }]);
    expect(state.seatOrder).toEqual(['A', 'C', 'B']);
  });

  it('seats can only be changed between rounds', () => {
    expect(errorCode([...players('A', 'B'), start('A'), { type: 'setSeatOrder', seatOrder: ['B', 'A'] }])).toBe('ROUND_ACTIVE');
  });

  it('seat order must be complete', () => {
    expect(errorCode([...players('A', 'B', 'C'), { type: 'setSeatOrder', seatOrder: ['A', 'B'] }])).toBe('INVALID_SEAT_ORDER');
    expect(errorCode([...players('A', 'B'), { type: 'setSeatOrder', seatOrder: ['A', 'A'] }])).toBe('INVALID_SEAT_ORDER');
  });
});

describe('R5: minimum 2 players', () => {
  it('1 player cannot start', () => {
    expect(errorCode([...players('A'), start('A')])).toBe('NOT_ENOUGH_PLAYERS');
  });

  it('too few left after leaving', () => {
    expect(errorCode([...players('A', 'B'), start('A'), ...fullRound([6, 5], [6, 4]), leave('A'), start()])).toBe(
      'NOT_ENOUGH_PLAYERS',
    );
  });
});

describe('R6: joining from the next round', () => {
  it('joining mid-round', () => {
    const mid: Action[] = [...players('A', 'B'), start('A'), { type: 'addPlayer', id: 'C', name: 'C' }];
    const during = replay(mid);
    expect(during.state.players.C?.status).toBe('joining');
    expect(during.state.round?.order).toEqual(['A', 'B']);

    const next = replay([...mid, ...fullRound([6, 5], [6, 4]), start()]);
    expect(next.state.players.C?.status).toBe('active');
    expect(next.state.round?.order).toEqual(['B', 'C', 'A']);
  });

  it('duplicate player id', () => {
    expect(errorCode([...players('A', 'A')])).toBe('DUPLICATE_PLAYER');
  });
});

describe('R7: leaving per round', () => {
  it('leaving mid-round: finish the round, then gone', () => {
    const mid: Action[] = [...players('A', 'B', 'C'), start('A'), leave('B')];
    const during = replay(mid);
    expect(during.state.players.B?.status).toBe('leaving');
    expect(during.state.round?.order).toEqual(['A', 'B', 'C']);

    const next = replay([...mid, ...fullRound([6, 5], [6, 4], [6, 3]), start()]);
    expect(next.state.players.B?.status).toBe('absent');
    expect(next.state.round?.order).toEqual(['C', 'A']);
  });

  it('withdraw leaving', () => {
    const { state } = replay([...players('A', 'B', 'C'), start('A'), leave('B'), rejoin('B')]);
    expect(state.players.B?.status).toBe('active');
  });

  it('left between rounds, back later', () => {
    const { state } = replay([
      ...players('A', 'B', 'C'),
      start('A'),
      ...fullRound([6, 5], [6, 4], [6, 3]),
      leave('B'),
      start(),
      ...fullRound([6, 5], [6, 4]),
      rejoin('B'),
      start(),
    ]);
    expect(state.round?.order).toEqual(['A', 'B', 'C']);
  });

  it('cancel waiting join → gone immediately', () => {
    const { state } = replay([...players('A', 'B'), start('A'), { type: 'addPlayer', id: 'C', name: 'C' }, leave('C')]);
    expect(state.players.C?.status).toBe('absent');
  });

  it('unknown player', () => {
    expect(errorCode([...players('A', 'B'), leave('X')])).toBe('UNKNOWN_PLAYER');
  });
});

describe('R8: last player gone → next one starts', () => {
  it('C was last and leaves → A starts', () => {
    const { state } = replay([...players('A', 'B', 'C'), start('A'), ...fullRound([6, 5], [6, 4], [6, 3]), leave('C'), start()]);
    expect(state.round?.order).toEqual(['A', 'B']);
  });

  it('R8: nextRoundStarter advances clockwise when lastRoundFinalPlayer left', () => {
    const { state } = replay([...players('A', 'B', 'C'), start('A'), ...fullRound([6, 5], [6, 4], [6, 3])]);
    expect(nextRoundStarter(state)).toBe('C');
    const afterLeave = replay([...players('A', 'B', 'C'), start('A'), ...fullRound([6, 5], [6, 4], [6, 3]), leave('C')]).state;
    expect(nextRoundStarter(afterLeave)).toBe('A');
    expect(nextRoundStarter(afterLeave, ['C', 'B', 'A'])).toBe('B');
    const during = replay([...players('A', 'B'), start('A')]).state;
    expect(nextRoundStarter(during)).toBeNull();
  });
});

describe('robustness', () => {
  it('invalid action leaves the state untouched', () => {
    const { state } = replay([...players('A', 'B'), start('A')]);
    const before = JSON.stringify(state);
    expect(() => apply(state, stop)).toThrow();
    expect(JSON.stringify(state)).toBe(before);
  });

  it('apply does not mutate the input', () => {
    const { state } = replay([...players('A', 'B'), start('A')]);
    const before = JSON.stringify(state);
    apply(state, t(4, 1));
    expect(JSON.stringify(state)).toBe(before);
  });

  it('state is serializable and continues after JSON roundtrip', () => {
    const { state } = replay([...players('A', 'B'), start('A'), t(4, 1)]);
    const restored = JSON.parse(JSON.stringify(state));
    const { events } = replay([t(5, 2), stop, ...scoreTurn(6, 5)], restored);
    expect(ofType(events, 'roundEnded')).toHaveLength(1);
  });

  it('starting a new round while one is running', () => {
    expect(errorCode([...players('A', 'B'), start('A'), start('A')])).toBe('ROUND_ACTIVE');
  });
});
