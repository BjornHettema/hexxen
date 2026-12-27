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

  it('D2: 1st throw 32 and stopping: cowardice', () => {
    const { events } = replay([...AB, t(3, 2), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 32, coward: true });
    expect(drinks(events, 'coward')).toMatchObject([{ playerIds: ['A'], sips: 1 }]);
  });

  it('T5: double 32 and stopping after 2 valid rolls: free', () => {
    const { events } = replay([...AB, t(3, 2), t(3, 2), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 32, coward: false });
    expect(drinks(events, 'coward')).toHaveLength(0);
  });

  it('T5: 32 then 54 and stopping after 2 valid rolls: free', () => {
    const { events } = replay([...AB, t(3, 2), t(5, 4), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 54, coward: false });
    expect(drinks(events, 'coward')).toHaveLength(0);
  });

  it('T5: 32 then 21 and stopping: no penalty', () => {
    const { events } = replay([...AB, t(3, 2), t(2, 1), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 21, coward: false });
    expect(drinks(events, 'coward')).toHaveLength(0);
  });

  it('D2: invalid + 32 and stopping after 1 valid throw: cowardice', () => {
    const { events } = replay([...AB, invalid, t(3, 2), stop]);
    expect(turnEnd(events, 'A')?.coward).toBe(true);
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

describe('T7: crooked die (cockedThrow)', () => {
  const cocked = (a: boolean, b: boolean): Action => ({ type: 'cockedThrow', cocked: [a, b] });

  it('costs 0 sips and leaves throw count, holdUsed, and state unchanged', () => {
    const before = replay(AB);
    const after = replay([...AB, cocked(true, false)]);
    expect(drinks(after.events)).toHaveLength(0);
    expect(ofType(after.events, 'cockedThrow')).toEqual([
      { type: 'cockedThrow', round: 1, playerId: 'A', cocked: [true, false] },
    ]);
    expect(after.state).toEqual(before.state);
    expect(after.state.round?.turn).toMatchObject({
      playerId: 'A',
      countedThrows: 0,
      validThrows: 0,
      holdUsed: false,
      lastDice: null,
      lastScore: null,
    });
    expect(after.state.round?.turn.throws).toHaveLength(0);
  });

  it('accepts second die or both dice cocked', () => {
    const one = replay([...AB, cocked(false, true)]);
    expect(ofType(one.events, 'cockedThrow')).toEqual([
      { type: 'cockedThrow', round: 1, playerId: 'A', cocked: [false, true] },
    ]);
    const both = replay([...AB, cocked(true, true)]);
    expect(ofType(both.events, 'cockedThrow')).toEqual([
      { type: 'cockedThrow', round: 1, playerId: 'A', cocked: [true, true] },
    ]);
  });

  it('rejects [false, false]', () => {
    expect(errorCode([...AB, cocked(false, false)])).toBe('INVALID_DICE');
  });

  it('rejects cockedThrow when no round is active or after round ends', () => {
    expect(errorCode([...players('A', 'B'), cocked(true, false)])).toBe('NO_ROUND');
    expect(errorCode([...AB, t(2, 1), stop, t(2, 1), stop, cocked(true, false)])).toBe('NO_ROUND');
  });

  it('does not count as a valid throw for stopping or consume T4 hold', () => {
    expect(errorCode([...AB, cocked(true, false), stop])).toBe('NO_THROW_YET');

    const { state, events } = replay([...AB, cocked(true, false), t(4, 1), cocked(false, true), t(4, 6, 4)]);
    expect(drinks(events)).toHaveLength(0);
    expect(state.round?.turn).toMatchObject({
      playerId: 'A',
      countedThrows: 2,
      validThrows: 2,
      holdUsed: true,
      lastDice: [4, 6],
      lastScore: 64,
    });
    expect(state.round?.turn.throws).toHaveLength(2);
  });

  it('preserves prior throw state when cocked occurs mid-turn', () => {
    const before = replay([...AB, t(4, 1)]);
    const after = replay([...AB, t(4, 1), cocked(false, true)]);
    expect(after.state).toEqual(before.state);
    expect(drinks(after.events)).toHaveLength(0);
  });
});

describe('input validation', () => {
  it('invalid dice', () => {
    expect(errorCode([...AB, { type: 'throw', dice: [7, 1] } as unknown as Action])).toBe('INVALID_DICE');
  });

  it('throwing without a round', () => {
    expect(errorCode([...players('A', 'B'), t(4, 1)])).toBe('NO_ROUND');
  });

  it('T7: rejects malformed cockedThrow payloads', () => {
    expect(errorCode([...AB, { type: 'cockedThrow', cocked: 'bad' } as unknown as Action])).toBe('INVALID_DICE');
    expect(errorCode([...AB, { type: 'cockedThrow', cocked: [true] } as unknown as Action])).toBe('INVALID_DICE');
    expect(errorCode([...AB, { type: 'cockedThrow', cocked: [1, false] } as unknown as Action])).toBe('INVALID_DICE');
    expect(errorCode([...AB, { type: 'cockedThrow', cocked: [false, false] } as unknown as Action])).toBe('INVALID_DICE');
  });

  it('rejects unknown action type with BAD_STATUS', () => {
    expect(errorCode([...AB, { type: 'unknownAction' } as unknown as Action])).toBe('BAD_STATUS');
  });
});

