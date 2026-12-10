import { describe, expect, it } from 'vitest';
import { replay, type Action } from '../src/index.ts';
import { errorCode, fullRound, ofType, players, scoreTurn, start, t } from './helpers.ts';

const skip: Action = { type: 'skipTurn' };
const quit = (playerId: string): Action => ({ type: 'quit', playerId });
const ABC = [...players('A', 'B', 'C'), start('A')];

describe('R9: host skips a turn', () => {
  it('the skipped player gets no score and is not lowest', () => {
    const { state, events } = replay([...ABC, skip, ...fullRound([6, 5], [4, 1])]);
    expect(ofType(events, 'turnSkipped')).toMatchObject([{ playerId: 'A' }]);
    const end = ofType(events, 'roundEnded')[0];
    expect(end?.results.map((r) => r.playerId)).toEqual(['B', 'C']);
    expect(end?.lowest).toEqual(['C']);
    expect(state.players.A?.status).toBe('active');
  });

  it('skipping the last player ends the round', () => {
    const { state, events } = replay([...ABC, ...fullRound([6, 5], [4, 1]), skip]);
    expect(state.round).toBeNull();
    expect(ofType(events, 'roundEnded')[0]?.lowest).toEqual(['B']);
  });

  it('everyone skipped: nobody is lowest', () => {
    const { events } = replay([...ABC, skip, skip, skip]);
    expect(ofType(events, 'roundEnded')[0]).toMatchObject({ results: [], lowest: [] });
  });

  it('skip needs a running round', () => {
    expect(errorCode([...players('A', 'B'), skip])).toBe('NO_ROUND');
  });
});

describe('R10: a player quits', () => {
  it('quitting during your own turn skips it and removes you from later rounds', () => {
    const { state, events } = replay([...ABC, t(4, 1), quit('A'), ...fullRound([6, 5], [6, 4]), start()]);
    expect(ofType(events, 'turnSkipped')).toMatchObject([{ playerId: 'A' }]);
    expect(state.players.A?.status).toBe('absent');
    expect(state.round?.order).toEqual(['C', 'B']);
  });

  it('quitting before your turn removes you from this round', () => {
    const { events } = replay([...ABC, quit('C'), ...fullRound([6, 5], [4, 1])]);
    expect(ofType(events, 'roundEnded')[0]?.results.map((r) => r.playerId)).toEqual(['A', 'B']);
  });

  it('quitting after your turn keeps your score this round', () => {
    const { events } = replay([...ABC, ...scoreTurn(4, 1), quit('A'), ...fullRound([6, 5], [6, 4])]);
    expect(ofType(events, 'roundEnded')[0]?.lowest).toEqual(['A']);
  });

  it('a quitting witch triggers the fair play warning', () => {
    const { events } = replay([...ABC, t(1, 1), t(5, 4), { type: 'stop' }, quit('A')]);
    expect(ofType(events, 'fairPlayWarning')).toMatchObject([{ playerId: 'A', roundsAsWitch: 0 }]);
  });

  it('cannot quit twice', () => {
    expect(errorCode([...ABC, quit('B'), quit('B')])).toBe('BAD_STATUS');
  });

  it('quitting between rounds', () => {
    const { state } = replay([...ABC, ...fullRound([6, 5], [6, 4], [6, 3]), quit('B'), start()]);
    expect(state.round?.order).toEqual(['C', 'A']);
  });
});
