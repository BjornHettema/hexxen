import { describe, expect, it } from 'vitest';
import { replay, sipsByPlayer } from '../src/index.ts';
import { drinks, fullRound, leave, ofType, players, scoreTurn, start, stop, t } from './helpers.ts';

const ABC = players('A', 'B', 'C');

describe('D4: 11 = Heks', () => {
  it('nieuwe Heks: iedereen toost, Heks drinkt 1 (geen losse dubbel-slok)', () => {
    const { state, events } = replay([...ABC, start('A'), t(1, 1)]);
    expect(state.heks).toEqual({ playerId: 'A', appointedInRound: 1 });
    expect(ofType(events, 'heksAppointed')).toMatchObject([{ playerId: 'A', previous: null }]);
    expect(drinks(events, 'heksToast')).toMatchObject([{ playerIds: ['A', 'B', 'C'], sips: 1 }]);
    expect(drinks(events, 'heksDouble')).toHaveLength(0);
  });

  it('overdracht: oude Heks drinkt alleen de toost', () => {
    const { state, events } = replay([...ABC, start('A'), t(1, 1), t(5, 4), stop, t(1, 1)]);
    expect(state.heks?.playerId).toBe('B');
    expect(ofType(events, 'heksAppointed').at(-1)).toMatchObject({ playerId: 'B', previous: 'A' });
    expect(drinks(events, 'heksDouble')).toHaveLength(0);
    expect(sipsByPlayer(events)).toEqual({ A: 2, B: 2, C: 2 });
  });

  it('Heks gooit zelf weer 11: toost, Heks 1 slok per 11', () => {
    const { state, events } = replay([...ABC, start('A'), t(1, 1), t(5, 4), t(1, 1)]);
    expect(state.heks).toEqual({ playerId: 'A', appointedInRound: 1 });
    expect(drinks(events, 'heksToast')).toHaveLength(2);
    expect(drinks(events, 'heksDouble')).toHaveLength(0);
    expect(sipsByPlayer(events)).toEqual({ A: 2, B: 2, C: 2 });
  });

  it('H3: Heks gooit in een latere ronde weer 11 → oorspronkelijke benoemingsronde blijft', () => {
    const { state } = replay([
      ...ABC,
      start('A'),
      t(1, 1),
      t(5, 4),
      stop,
      ...scoreTurn(6, 5),
      ...scoreTurn(6, 4),
      start(), // ronde 2: C, A, B
      ...scoreTurn(6, 3),
      t(1, 1), // A gooit weer 11
    ]);
    expect(state.heks).toEqual({ playerId: 'A', appointedInRound: 1 });
  });

  it('nieuwe Heks in een latere ronde krijgt die ronde als benoemingsronde', () => {
    const { state } = replay([
      ...ABC,
      start('A'),
      t(1, 1),
      t(5, 4),
      stop,
      ...scoreTurn(6, 5),
      ...scoreTurn(6, 4),
      start(), // ronde 2: C, A, B
      t(1, 1),
    ]);
    expect(state.heks).toEqual({ playerId: 'C', appointedInRound: 2 });
  });
});

describe('D5: Heks drinkt bij elke dubbel', () => {
  const heksA = [...ABC, start('A'), t(1, 1), t(5, 4), stop];

  it('dubbel van een ander', () => {
    const { events } = replay([...heksA, t(4, 4)]);
    expect(drinks(events, 'heksDouble')).toMatchObject([{ playerIds: ['A'], causedBy: 'B' }]);
  });

  it('dubbel van de Heks zelf', () => {
    const { events } = replay([...ABC, start('A'), t(1, 1), t(6, 6)]);
    expect(drinks(events, 'heksDouble')).toMatchObject([{ playerIds: ['A'], causedBy: 'A' }]);
  });

  it('dubbel via vasthouden telt ook', () => {
    const { events } = replay([...heksA, t(4, 1), t(4, 4, 4)]);
    expect(drinks(events, 'heksDouble')).toHaveLength(1);
  });

  it('elke dubbel in een beurt telt (D7)', () => {
    const { events } = replay([...heksA, t(2, 2), t(3, 3), t(5, 5)]);
    expect(drinks(events, 'heksDouble')).toHaveLength(3);
  });

  it('geen Heks → geen dubbel-slok', () => {
    const { events } = replay([...ABC, start('A'), t(4, 4), t(6, 6)]);
    expect(drinks(events, 'heksDouble')).toHaveLength(0);
  });

  it('21 is geen dubbel', () => {
    const { events } = replay([...heksA, t(2, 1)]);
    expect(drinks(events, 'heksDouble')).toHaveLength(0);
  });
});

describe('H1: Heks blijft over rondes heen', () => {
  it('dubbel in ronde 2 → Heks uit ronde 1 drinkt', () => {
    const { events } = replay([
      ...ABC,
      start('A'),
      t(1, 1),
      t(5, 4),
      stop,
      ...fullRound([6, 5], [6, 4]),
      start(), // ronde 2: C, A, B
      t(3, 3),
    ]);
    expect(drinks(events, 'heksDouble').at(-1)).toMatchObject({ round: 2, playerIds: ['A'], causedBy: 'C' });
  });
});

describe('H2: afwezige Heks', () => {
  const round1 = [...ABC, start('A'), t(1, 1), t(5, 4), stop, ...fullRound([6, 5], [6, 4])];

  it('Heks afgemeld → geen dubbel-slokken, titel blijft', () => {
    const { state, events } = replay([...round1, leave('A'), start(), t(5, 5)]);
    expect(state.heks?.playerId).toBe('A');
    expect(drinks(events, 'heksDouble')).toHaveLength(0);
  });

  it('actieve speler gooit 11 → nieuwe Heks, toost alleen met aanwezigen', () => {
    const { state, events } = replay([...round1, leave('A'), start(), t(1, 1)]);
    expect(state.heks).toEqual({ playerId: 'C', appointedInRound: 2 });
    expect(drinks(events, 'heksToast').at(-1)?.playerIds).toEqual(['C', 'B']);
  });

  it('Heks komt terug → drinkt weer mee', () => {
    const { events } = replay([
      ...round1,
      leave('A'),
      start(), // C, B
      ...fullRound([6, 5], [6, 4]),
      { type: 'rejoin', playerId: 'A' },
      start(), // B begint (laatste van ronde 2): B, C, A
      t(2, 2),
    ]);
    expect(drinks(events, 'heksDouble').at(-1)).toMatchObject({ round: 3, playerIds: ['A'] });
  });
});

describe('H3: fair play', () => {
  const appointA = [...ABC, start('A'), t(1, 1), t(5, 4), stop, ...fullRound([6, 5], [6, 4])];

  it('Heks meldt zich af na 1 ronde → waarschuwing', () => {
    const { events } = replay([...appointA, leave('A')]);
    expect(ofType(events, 'fairPlayWarning')).toEqual([{ type: 'fairPlayWarning', playerId: 'A', roundsAsHeks: 1 }]);
  });

  it('afmelden midden in ronde → waarschuwing zodra het ingaat', () => {
    const { events } = replay([...ABC, start('A'), t(1, 1), leave('A'), t(5, 4), stop, ...fullRound([6, 5], [6, 4])]);
    expect(ofType(events, 'fairPlayWarning')).toHaveLength(0);
    const next = replay([...ABC, start('A'), t(1, 1), leave('A'), t(5, 4), stop, ...fullRound([6, 5], [6, 4]), start()]);
    expect(ofType(next.events, 'fairPlayWarning')).toMatchObject([{ playerId: 'A', roundsAsHeks: 1 }]);
  });

  it('na 3 rondes als Heks → geen waarschuwing', () => {
    const { events } = replay([
      ...appointA, // ronde 1: A, B, C
      start(), // ronde 2: C, A, B
      ...fullRound([6, 5], [6, 4], [6, 3]),
      start(), // ronde 3: B, C, A
      ...fullRound([6, 5], [6, 4], [6, 3]),
      leave('A'),
    ]);
    expect(ofType(events, 'fairPlayWarning')).toHaveLength(0);
  });

  it('geen Heks → nooit een waarschuwing', () => {
    const { events } = replay([...ABC, start('A'), ...fullRound([6, 5], [6, 4], [6, 3]), leave('B')]);
    expect(ofType(events, 'fairPlayWarning')).toHaveLength(0);
  });
});
