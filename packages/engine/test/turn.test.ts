import { describe, expect, it } from 'vitest';
import { replay, type Action } from '../src/index.ts';
import { drinks, errorCode, invalid, ofType, players, start, stop, t, turnEnd } from './helpers.ts';

const AB = [...players('A', 'B'), start('A')];
const ABC = [...players('A', 'B', 'C'), start('A')];

describe('S5: last throw counts', () => {
  it('66, then 41, stop → 41', () => {
    const { events } = replay([...AB, t(6, 6), t(4, 1), stop]);
    expect(turnEnd(events, 'A')?.score).toBe(41);
  });
});

describe('T1: maximum 3 counted throws', () => {
  it('after 3 throws the turn ends automatically', () => {
    const { state, events } = replay([...AB, t(4, 1), t(5, 2), t(6, 3)]);
    expect(state.round?.turn.playerId).toBe('B');
    expect(turnEnd(events, 'A')).toMatchObject({ score: 63, reason: 'maxThrows', coward: false });
  });

  it('each player has their own 3 throws (first player sets no maximum)', () => {
    const { state } = replay([...ABC, t(4, 1), t(5, 2), stop, t(4, 1), t(5, 2)]);
    expect(state.round?.turn.playerId).toBe('B');
    expect(state.round?.turn.countedThrows).toBe(2);
  });
});

describe('T2: 32 does not count', () => {
  it('41, 32, 52: still on turn; 63 afterwards closes it', () => {
    const before = replay([...AB, t(4, 1), t(3, 2), t(5, 2)]);
    expect(before.state.round?.turn).toMatchObject({ playerId: 'A', countedThrows: 2, validThrows: 3 });
    const after = replay([...AB, t(4, 1), t(3, 2), t(5, 2), t(6, 3)]);
    expect(turnEnd(after.events, 'A')).toMatchObject({ score: 63, reason: 'maxThrows' });
  });

  it('32 in third place gives a fourth throw', () => {
    const { state } = replay([...AB, t(4, 1), t(5, 2), t(3, 2)]);
    expect(state.round?.turn.playerId).toBe('A');
  });

  it('no limit on 32s', () => {
    const { state, events } = replay([...AB, t(3, 2), t(2, 3), t(3, 2), t(3, 2), t(3, 2)]);
    expect(state.round?.turn).toMatchObject({ playerId: 'A', countedThrows: 0, validThrows: 5 });
    expect(ofType(events, 'freeThrow')).toHaveLength(5);
  });

  it('stopping on 32 is allowed; score is 32', () => {
    const { events } = replay([...AB, t(4, 1), t(3, 2), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 32, coward: false });
  });
});

describe('T3: invalid throw does not count', () => {
  it('invalid, 41, 52: still on turn', () => {
    const { state } = replay([...AB, invalid, t(4, 1), t(5, 2)]);
    expect(state.round?.turn).toMatchObject({ playerId: 'A', countedThrows: 2 });
  });
});

describe('T4: hold 1 die once', () => {
  it('41, hold 4, throw 6 → 64, counts as a throw', () => {
    const { state, events } = replay([...AB, t(4, 1), t(4, 6, 4)]);
    expect(state.round?.turn).toMatchObject({ countedThrows: 2, holdUsed: true, lastScore: 64 });
    expect(ofType(events, 'thrown').at(-1)).toMatchObject({ score: 64, heldValue: 4 });
  });

  it('only once per turn', () => {
    expect(errorCode([...AB, t(4, 1), t(4, 6, 4), t(4, 2, 4)])).toBe('HOLD_USED');
  });

  it('not before the first throw', () => {
    expect(errorCode([...AB, t(4, 6, 4)])).toBe('HOLD_INVALID');
  });

  it('held die must come from the previous throw', () => {
    expect(errorCode([...AB, t(4, 1), t(6, 2, 6)])).toBe('HOLD_INVALID');
  });

  it('held die must be in the new throw', () => {
    expect(errorCode([...AB, t(4, 1), t(5, 2, 4)])).toBe('HOLD_INVALID');
  });

  it('does not reset after a 32', () => {
    expect(errorCode([...AB, t(3, 1), t(3, 2, 3), t(2, 6, 2)])).toBe('HOLD_USED');
  });

  it('invalid throw does not use up the hold', () => {
    expect(errorCode([...AB, t(4, 1), invalid, t(4, 6, 4)])).toBeUndefined();
  });
});

describe('T5: stopping', () => {
  it('not before the first throw', () => {
    expect(errorCode([...AB, stop])).toBe('NO_THROW_YET');
  });

  it('after the 1st throw on 21: no penalty', () => {
    const { events } = replay([...AB, t(2, 1), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 21, coward: false });
    expect(drinks(events, 'coward')).toHaveLength(0);
  });

  it('after the 1st throw on anything else: cowardice', () => {
    const { events } = replay([...AB, t(5, 4), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 54, coward: true });
    expect(drinks(events, 'coward')).toMatchObject([{ playerIds: ['A'], sips: 1 }]);
  });

  it('after 2 throws: free', () => {
    const { events } = replay([...AB, t(5, 4), t(4, 1), stop]);
    expect(turnEnd(events, 'A')?.coward).toBe(false);
  });

  it('1st throw 32 and stopping: cowardice', () => {
    const { events } = replay([...AB, t(3, 2), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 32, coward: true });
  });

  it('invalid + 1 valid throw and stopping: cowardice', () => {
    const { events } = replay([...AB, invalid, t(6, 5), stop]);
    expect(turnEnd(events, 'A')?.coward).toBe(true);
  });
});

describe('T6: continuing after 21 is allowed', () => {
  it('21, then 41, stop → 41', () => {
    const { events } = replay([...AB, t(2, 1), t(4, 1), stop]);
    expect(turnEnd(events, 'A')?.score).toBe(41);
  });
});

describe('input validation', () => {
  it('invalid dice', () => {
    expect(errorCode([...AB, { type: 'throw', dice: [7, 1] } as unknown as Action])).toBe('INVALID_DICE');
  });

  it('throwing without a round', () => {
    expect(errorCode([...players('A', 'B'), t(4, 1)])).toBe('NO_ROUND');
  });
});
