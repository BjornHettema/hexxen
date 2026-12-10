import { describe, expect, it } from 'vitest';
import { replay } from '../src/index.ts';
import { drinks, errorCode, invalid, ofType, players, start, stop, t, turnEnd } from './helpers.ts';

const AB = [...players('A', 'B'), start('A')];
const ABC = [...players('A', 'B', 'C'), start('A')];

describe('S5: laatste worp telt', () => {
  it('66, dan 41, stoppen → 41', () => {
    const { events } = replay([...AB, t(6, 6), t(4, 1), stop]);
    expect(turnEnd(events, 'A')?.score).toBe(41);
  });
});

describe('T1: maximaal 3 getelde worpen', () => {
  it('na 3 worpen is de beurt automatisch voorbij', () => {
    const { state, events } = replay([...AB, t(4, 1), t(5, 2), t(6, 3)]);
    expect(state.round?.turn.playerId).toBe('B');
    expect(turnEnd(events, 'A')).toMatchObject({ score: 63, reason: 'maxThrows', coward: false });
  });

  it('elke speler heeft eigen 3 worpen (eerste speler bepaalt geen maximum)', () => {
    const { state } = replay([...ABC, t(4, 1), t(5, 2), stop, t(4, 1), t(5, 2)]);
    expect(state.round?.turn.playerId).toBe('B');
    expect(state.round?.turn.countedThrows).toBe(2);
  });
});

describe('T2: 32 telt niet mee', () => {
  it('41, 32, 52: nog steeds aan de beurt; 63 erna sluit af', () => {
    const before = replay([...AB, t(4, 1), t(3, 2), t(5, 2)]);
    expect(before.state.round?.turn).toMatchObject({ playerId: 'A', countedThrows: 2, validThrows: 3 });
    const after = replay([...AB, t(4, 1), t(3, 2), t(5, 2), t(6, 3)]);
    expect(turnEnd(after.events, 'A')).toMatchObject({ score: 63, reason: 'maxThrows' });
  });

  it('32 op de derde plek geeft een vierde worp', () => {
    const { state } = replay([...AB, t(4, 1), t(5, 2), t(3, 2)]);
    expect(state.round?.turn.playerId).toBe('A');
  });

  it('geen limiet op 32\'s', () => {
    const { state, events } = replay([...AB, t(3, 2), t(2, 3), t(3, 2), t(3, 2), t(3, 2)]);
    expect(state.round?.turn).toMatchObject({ playerId: 'A', countedThrows: 0, validThrows: 5 });
    expect(ofType(events, 'freeThrow')).toHaveLength(5);
  });

  it('stoppen op 32 mag; score is 32', () => {
    const { events } = replay([...AB, t(4, 1), t(3, 2), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 32, coward: false });
  });
});

describe('T3: ongeldige worp telt niet mee', () => {
  it('ongeldig, 41, 52: nog aan de beurt', () => {
    const { state } = replay([...AB, invalid, t(4, 1), t(5, 2)]);
    expect(state.round?.turn).toMatchObject({ playerId: 'A', countedThrows: 2 });
  });
});

describe('T4: 1× 1 steen vasthouden', () => {
  it('41, 4 vasthouden, 6 gooien → 64, telt als worp', () => {
    const { state, events } = replay([...AB, t(4, 1), t(4, 6, 4)]);
    expect(state.round?.turn).toMatchObject({ countedThrows: 2, holdUsed: true, lastScore: 64 });
    expect(ofType(events, 'thrown').at(-1)).toMatchObject({ score: 64, heldValue: 4 });
  });

  it('maar 1× per beurt', () => {
    expect(errorCode([...AB, t(4, 1), t(4, 6, 4), t(4, 2, 4)])).toBe('HOLD_USED');
  });

  it('niet vóór de eerste worp', () => {
    expect(errorCode([...AB, t(4, 6, 4)])).toBe('HOLD_INVALID');
  });

  it('vastgehouden steen moet uit de vorige worp komen', () => {
    expect(errorCode([...AB, t(4, 1), t(6, 2, 6)])).toBe('HOLD_INVALID');
  });

  it('vastgehouden steen moet in de nieuwe worp zitten', () => {
    expect(errorCode([...AB, t(4, 1), t(5, 2, 4)])).toBe('HOLD_INVALID');
  });

  it('reset niet na een 32', () => {
    expect(errorCode([...AB, t(3, 1), t(3, 2, 3), t(2, 6, 2)])).toBe('HOLD_USED');
  });

  it('ongeldige worp verbruikt het vasthouden niet', () => {
    expect(errorCode([...AB, t(4, 1), invalid, t(4, 6, 4)])).toBeUndefined();
  });
});

describe('T5: stoppen', () => {
  it('niet vóór de eerste worp', () => {
    expect(errorCode([...AB, stop])).toBe('NO_THROW_YET');
  });

  it('na de 1e worp op 21: zonder straf', () => {
    const { events } = replay([...AB, t(2, 1), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 21, coward: false });
    expect(drinks(events, 'coward')).toHaveLength(0);
  });

  it('na de 1e worp op iets anders: lafheid', () => {
    const { events } = replay([...AB, t(5, 4), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 54, coward: true });
    expect(drinks(events, 'coward')).toMatchObject([{ playerIds: ['A'], sips: 1 }]);
  });

  it('na 2 worpen: vrij', () => {
    const { events } = replay([...AB, t(5, 4), t(4, 1), stop]);
    expect(turnEnd(events, 'A')?.coward).toBe(false);
  });

  it('1e worp 32 en stoppen: lafheid', () => {
    const { events } = replay([...AB, t(3, 2), stop]);
    expect(turnEnd(events, 'A')).toMatchObject({ score: 32, coward: true });
  });

  it('ongeldig + 1 geldige worp en stoppen: lafheid', () => {
    const { events } = replay([...AB, invalid, t(6, 5), stop]);
    expect(turnEnd(events, 'A')?.coward).toBe(true);
  });
});

describe('T6: doorgooien na 21 mag', () => {
  it('21, dan 41, stoppen → 41', () => {
    const { events } = replay([...AB, t(2, 1), t(4, 1), stop]);
    expect(turnEnd(events, 'A')?.score).toBe(41);
  });
});

describe('invoer-controle', () => {
  it('ongeldige stenen', () => {
    // @ts-expect-error 7 bestaat niet
    expect(errorCode([...AB, { type: 'throw', dice: [7, 1] }])).toBe('INVALID_DICE');
  });

  it('gooien zonder ronde', () => {
    expect(errorCode([...players('A', 'B'), t(4, 1)])).toBe('NO_ROUND');
  });
});
