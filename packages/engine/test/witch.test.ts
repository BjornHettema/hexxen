import { describe, expect, it } from 'vitest';
import { replay, sipsByPlayer } from '../src/index.ts';
import { drinks, fullRound, leave, ofType, players, scoreTurn, start, stop, t } from './helpers.ts';

const ABC = players('A', 'B', 'C');

describe('D4: 11 = Witch', () => {
  it('new Witch: everyone toasts, Witch drinks 1 (no separate double sip)', () => {
    const { state, events } = replay([...ABC, start('A'), t(1, 1)]);
    expect(state.witch).toEqual({ playerId: 'A', appointedInRound: 1 });
    expect(ofType(events, 'witchAppointed')).toMatchObject([{ playerId: 'A', previous: null }]);
    expect(drinks(events, 'witchToast')).toMatchObject([{ playerIds: ['A', 'B', 'C'], sips: 1 }]);
    expect(drinks(events, 'witchDouble')).toHaveLength(0);
  });

  it('handover: old Witch only drinks the toast', () => {
    const { state, events } = replay([...ABC, start('A'), t(1, 1), t(5, 4), stop, t(1, 1)]);
    expect(state.witch?.playerId).toBe('B');
    expect(ofType(events, 'witchAppointed').at(-1)).toMatchObject({ playerId: 'B', previous: 'A' });
    expect(drinks(events, 'witchDouble')).toHaveLength(0);
    expect(sipsByPlayer(events)).toEqual({ A: 2, B: 2, C: 2 });
  });

  it('Witch throws 11 again: toast, Witch 1 sip per 11', () => {
    const { state, events } = replay([...ABC, start('A'), t(1, 1), t(5, 4), t(1, 1)]);
    expect(state.witch).toEqual({ playerId: 'A', appointedInRound: 1 });
    expect(drinks(events, 'witchToast')).toHaveLength(2);
    expect(drinks(events, 'witchDouble')).toHaveLength(0);
    expect(sipsByPlayer(events)).toEqual({ A: 2, B: 2, C: 2 });
  });

  it('H3: Witch throws 11 again in a later round → original appointment round stays', () => {
    const { state } = replay([
      ...ABC,
      start('A'),
      t(1, 1),
      t(5, 4),
      stop,
      ...scoreTurn(6, 5),
      ...scoreTurn(6, 4),
      start(),
      ...scoreTurn(6, 3),
      t(1, 1),
    ]);
    expect(state.witch).toEqual({ playerId: 'A', appointedInRound: 1 });
  });

  it('new Witch in a later round gets that round as appointment round', () => {
    const { state } = replay([
      ...ABC,
      start('A'),
      t(1, 1),
      t(5, 4),
      stop,
      ...scoreTurn(6, 5),
      ...scoreTurn(6, 4),
      start(),
      t(1, 1),
    ]);
    expect(state.witch).toEqual({ playerId: 'C', appointedInRound: 2 });
  });
});

describe('D5: Witch drinks on every double', () => {
  const witchA = [...ABC, start('A'), t(1, 1), t(5, 4), stop];

  it('double from another player', () => {
    const { events } = replay([...witchA, t(4, 4)]);
    expect(drinks(events, 'witchDouble')).toMatchObject([{ playerIds: ['A'], causedBy: 'B' }]);
  });

  it('double from the Witch themselves', () => {
    const { events } = replay([...ABC, start('A'), t(1, 1), t(6, 6)]);
    expect(drinks(events, 'witchDouble')).toMatchObject([{ playerIds: ['A'], causedBy: 'A' }]);
  });

  it('double via holding also counts', () => {
    const { events } = replay([...witchA, t(4, 1), t(4, 4, 4)]);
    expect(drinks(events, 'witchDouble')).toHaveLength(1);
  });

  it('every double in a turn counts (D7)', () => {
    const { events } = replay([...witchA, t(2, 2), t(3, 3), t(5, 5)]);
    expect(drinks(events, 'witchDouble')).toHaveLength(3);
  });

  it('no Witch → no double sip', () => {
    const { events } = replay([...ABC, start('A'), t(4, 4), t(6, 6)]);
    expect(drinks(events, 'witchDouble')).toHaveLength(0);
  });

  it('21 is not a double', () => {
    const { events } = replay([...witchA, t(2, 1)]);
    expect(drinks(events, 'witchDouble')).toHaveLength(0);
  });
});

describe('H1: Witch persists across rounds', () => {
  it('double in round 2 → Witch from round 1 drinks', () => {
    const { events } = replay([
      ...ABC,
      start('A'),
      t(1, 1),
      t(5, 4),
      stop,
      ...fullRound([6, 5], [6, 4]),
      start(),
      t(3, 3),
    ]);
    expect(drinks(events, 'witchDouble').at(-1)).toMatchObject({ round: 2, playerIds: ['A'], causedBy: 'C' });
  });
});

describe('H2: absent Witch', () => {
  const round1 = [...ABC, start('A'), t(1, 1), t(5, 4), stop, ...fullRound([6, 5], [6, 4])];

  it('Witch left → no double sips, title stays', () => {
    const { state, events } = replay([...round1, leave('A'), start(), t(5, 5)]);
    expect(state.witch?.playerId).toBe('A');
    expect(drinks(events, 'witchDouble')).toHaveLength(0);
  });

  it('active player throws 11 → new Witch, toast only with those present', () => {
    const { state, events } = replay([...round1, leave('A'), start(), t(1, 1)]);
    expect(state.witch).toEqual({ playerId: 'C', appointedInRound: 2 });
    expect(drinks(events, 'witchToast').at(-1)?.playerIds).toEqual(['C', 'B']);
  });

  it('Witch returns → drinks along again', () => {
    const { events } = replay([
      ...round1,
      leave('A'),
      start(),
      ...fullRound([6, 5], [6, 4]),
      { type: 'rejoin', playerId: 'A' },
      start(),
      t(2, 2),
    ]);
    expect(drinks(events, 'witchDouble').at(-1)).toMatchObject({ round: 3, playerIds: ['A'] });
  });
});

describe('H3: fair play', () => {
  const appointA = [...ABC, start('A'), t(1, 1), t(5, 4), stop, ...fullRound([6, 5], [6, 4])];

  it('Witch leaves after 1 round → warning', () => {
    const { events } = replay([...appointA, leave('A')]);
    expect(ofType(events, 'fairPlayWarning')).toEqual([{ type: 'fairPlayWarning', playerId: 'A', roundsAsWitch: 1 }]);
  });

  it('leaving mid-round → warning once it takes effect', () => {
    const { events } = replay([...ABC, start('A'), t(1, 1), leave('A'), t(5, 4), stop, ...fullRound([6, 5], [6, 4])]);
    expect(ofType(events, 'fairPlayWarning')).toHaveLength(0);
    const next = replay([...ABC, start('A'), t(1, 1), leave('A'), t(5, 4), stop, ...fullRound([6, 5], [6, 4]), start()]);
    expect(ofType(next.events, 'fairPlayWarning')).toMatchObject([{ playerId: 'A', roundsAsWitch: 1 }]);
  });

  it('after 3 rounds as Witch → no warning', () => {
    const { events } = replay([
      ...appointA,
      start(),
      ...fullRound([6, 5], [6, 4], [6, 3]),
      start(),
      ...fullRound([6, 5], [6, 4], [6, 3]),
      leave('A'),
    ]);
    expect(ofType(events, 'fairPlayWarning')).toHaveLength(0);
  });

  it('no Witch → never a warning', () => {
    const { events } = replay([...ABC, start('A'), ...fullRound([6, 5], [6, 4], [6, 3]), leave('B')]);
    expect(ofType(events, 'fairPlayWarning')).toHaveLength(0);
  });
});
