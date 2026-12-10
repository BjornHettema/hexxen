import { describe, expect, it } from 'vitest';
import { replay, sipsByPlayer, sipsByReason } from '../src/index.ts';
import { drinks, invalid, ofType, players, scoreTurn, start, stop, t } from './helpers.ts';

describe('D1: lowest score drinks', () => {
  it('single lowest', () => {
    const { events } = replay([...players('A', 'B', 'C'), start('A'), ...scoreTurn(6, 2), ...scoreTurn(4, 1), ...scoreTurn(6, 5)]);
    expect(drinks(events, 'lowest')).toMatchObject([{ playerIds: ['B'], sips: 1 }]);
    expect(ofType(events, 'roundEnded')[0]?.lowest).toEqual(['B']);
  });

  it('tie: all lowest', () => {
    const { events } = replay([...players('A', 'B', 'C'), start('A'), ...scoreTurn(6, 2), ...scoreTurn(4, 1), ...scoreTurn(4, 1)]);
    expect(drinks(events, 'lowest')).toMatchObject([{ playerIds: ['B', 'C'] }]);
  });
});

describe('D2: cowardice', () => {
  it('coward but not lowest: 1 sip', () => {
    const { events } = replay([...players('A', 'B'), start('A'), t(6, 5), stop, ...scoreTurn(4, 1)]);
    expect(sipsByPlayer(events)).toEqual({ A: 1, B: 1 });
    expect(sipsByReason(events).A).toEqual({ coward: 1 });
  });

  it('coward and lowest: total 2, not 3', () => {
    const { events } = replay([...players('A', 'B'), start('A'), t(4, 1), stop, ...scoreTurn(6, 5)]);
    expect(sipsByReason(events).A).toEqual({ coward: 1, lowest: 1 });
    expect(sipsByPlayer(events).A).toBe(2);
  });
});

describe('D3: 31 → everyone except the thrower', () => {
  it('also as intermediate throw (D7)', () => {
    const { events } = replay([...players('A', 'B', 'C'), start('A'), t(3, 1), t(6, 5), stop]);
    expect(drinks(events, 'everyoneElse')).toMatchObject([{ playerIds: ['B', 'C'], sips: 1, causedBy: 'A' }]);
  });

  it('as final score', () => {
    const { events } = replay([...players('A', 'B'), start('A'), t(5, 4), t(1, 3), stop]);
    expect(drinks(events, 'everyoneElse')).toMatchObject([{ playerIds: ['B'] }]);
  });
});

describe('D6: invalid throw → incapacity', () => {
  it('thrower 1 sip', () => {
    const { events } = replay([...players('A', 'B'), start('A'), invalid]);
    expect(drinks(events, 'incapable')).toMatchObject([{ playerIds: ['A'], sips: 1 }]);
    expect(ofType(events, 'invalidThrow')).toHaveLength(1);
  });
});
