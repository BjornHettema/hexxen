import { describe, expect, it } from 'vitest';
import { replay, sipsByPlayer, sipsByReason } from '../src/index.ts';
import { drinks, invalid, ofType, players, scoreTurn, start, stop, t } from './helpers.ts';

describe('D1: laagste score drinkt', () => {
  it('één laagste', () => {
    const { events } = replay([...players('A', 'B', 'C'), start('A'), ...scoreTurn(6, 2), ...scoreTurn(4, 1), ...scoreTurn(6, 5)]);
    expect(drinks(events, 'lowest')).toMatchObject([{ playerIds: ['B'], sips: 1 }]);
    expect(ofType(events, 'roundEnded')[0]?.lowest).toEqual(['B']);
  });

  it('gelijkspel: alle laagsten', () => {
    const { events } = replay([...players('A', 'B', 'C'), start('A'), ...scoreTurn(6, 2), ...scoreTurn(4, 1), ...scoreTurn(4, 1)]);
    expect(drinks(events, 'lowest')).toMatchObject([{ playerIds: ['B', 'C'] }]);
  });
});

describe('D2: lafheid', () => {
  it('laf maar niet laagste: 1 slok', () => {
    const { events } = replay([...players('A', 'B'), start('A'), t(6, 5), stop, ...scoreTurn(4, 1)]);
    expect(sipsByPlayer(events)).toEqual({ A: 1, B: 1 });
    expect(sipsByReason(events).A).toEqual({ coward: 1 });
  });

  it('laf én laagste: totaal 2, niet 3', () => {
    const { events } = replay([...players('A', 'B'), start('A'), t(4, 1), stop, ...scoreTurn(6, 5)]);
    expect(sipsByReason(events).A).toEqual({ coward: 1, lowest: 1 });
    expect(sipsByPlayer(events).A).toBe(2);
  });
});

describe('D3: 31 → iedereen behalve de werper', () => {
  it('ook als tussenworp (D7)', () => {
    const { events } = replay([...players('A', 'B', 'C'), start('A'), t(3, 1), t(6, 5), stop]);
    expect(drinks(events, 'everyoneElse')).toMatchObject([{ playerIds: ['B', 'C'], sips: 1, causedBy: 'A' }]);
  });

  it('als eindscore', () => {
    const { events } = replay([...players('A', 'B'), start('A'), t(5, 4), t(1, 3), stop]);
    expect(drinks(events, 'everyoneElse')).toMatchObject([{ playerIds: ['B'] }]);
  });
});

describe('D6: ongeldige worp → incapabelheid', () => {
  it('werper 1 slok', () => {
    const { events } = replay([...players('A', 'B'), start('A'), invalid]);
    expect(drinks(events, 'incapable')).toMatchObject([{ playerIds: ['A'], sips: 1 }]);
    expect(ofType(events, 'invalidThrow')).toHaveLength(1);
  });
});
