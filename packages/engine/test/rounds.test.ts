import { describe, expect, it } from 'vitest';
import { apply, replay, type Action } from '../src/index.ts';
import { errorCode, fullRound, leave, ofType, players, rejoin, scoreTurn, start, stop, t } from './helpers.ts';

const ABCD = players('A', 'B', 'C', 'D');

describe('R1: 1 beurt per speler per ronde', () => {
  it('ronde eindigt na de laatste speler', () => {
    const { state, events } = replay([...players('A', 'B'), start('A'), ...fullRound([6, 5], [6, 4])]);
    expect(state.round).toBeNull();
    expect(state.completedRounds).toBe(1);
    expect(ofType(events, 'roundEnded')[0]?.results.map((r) => r.score)).toEqual([65, 64]);
  });
});

describe('R2: ronde 1, willekeurige starter', () => {
  it('starter verplicht (app loot hem)', () => {
    expect(errorCode([...ABCD, start()])).toBe('STARTER_REQUIRED');
  });

  it('volgorde begint bij de starter', () => {
    const { state } = replay([...ABCD, start('C')]);
    expect(state.round?.order).toEqual(['C', 'D', 'A', 'B']);
  });

  it('starter moet meespelen', () => {
    expect(errorCode([...ABCD, start('X')])).toBe('STARTER_NOT_PLAYING');
  });
});

describe('R3: laatste speler begint de volgende ronde', () => {
  it('A-B-C-D → D-A-B-C', () => {
    const { state } = replay([...ABCD, start('A'), ...fullRound([6, 5], [6, 4], [6, 3], [6, 2]), start()]);
    expect(state.round?.order).toEqual(['D', 'A', 'B', 'C']);
  });

  it('handmatige starter mag als correctie', () => {
    const { state } = replay([...ABCD, start('A'), ...fullRound([6, 5], [6, 4], [6, 3], [6, 2]), start('B')]);
    expect(state.round?.order).toEqual(['B', 'C', 'D', 'A']);
  });
});

describe('R4: richting = stoelvolgorde', () => {
  it('andere stoelvolgorde → andere beurtvolgorde', () => {
    const { state } = replay([...players('A', 'B', 'C'), { type: 'setSeatOrder', seatOrder: ['A', 'C', 'B'] }, start('A')]);
    expect(state.round?.order).toEqual(['A', 'C', 'B']);
  });

  it('nieuwe speler op een gekozen stoel', () => {
    const { state } = replay([...players('A', 'B'), { type: 'addPlayer', id: 'C', name: 'C', seatIndex: 1 }]);
    expect(state.seatOrder).toEqual(['A', 'C', 'B']);
  });

  it('stoelen wisselen alleen tussen rondes', () => {
    expect(errorCode([...players('A', 'B'), start('A'), { type: 'setSeatOrder', seatOrder: ['B', 'A'] }])).toBe('ROUND_ACTIVE');
  });

  it('stoelvolgorde moet compleet zijn', () => {
    expect(errorCode([...players('A', 'B', 'C'), { type: 'setSeatOrder', seatOrder: ['A', 'B'] }])).toBe('INVALID_SEAT_ORDER');
    expect(errorCode([...players('A', 'B'), { type: 'setSeatOrder', seatOrder: ['A', 'A'] }])).toBe('INVALID_SEAT_ORDER');
  });
});

describe('R5: minimaal 2 spelers', () => {
  it('1 speler kan niet starten', () => {
    expect(errorCode([...players('A'), start('A')])).toBe('NOT_ENOUGH_PLAYERS');
  });

  it('na afmelden te weinig over', () => {
    expect(errorCode([...players('A', 'B'), start('A'), ...fullRound([6, 5], [6, 4]), leave('A'), start()])).toBe(
      'NOT_ENOUGH_PLAYERS',
    );
  });
});

describe('R6: inloop vanaf de volgende ronde', () => {
  it('aanschuiven midden in ronde', () => {
    const mid: Action[] = [...players('A', 'B'), start('A'), { type: 'addPlayer', id: 'C', name: 'C' }];
    const during = replay(mid);
    expect(during.state.players.C?.status).toBe('joining');
    expect(during.state.round?.order).toEqual(['A', 'B']);

    const next = replay([...mid, ...fullRound([6, 5], [6, 4]), start()]);
    expect(next.state.players.C?.status).toBe('active');
    expect(next.state.round?.order).toEqual(['B', 'C', 'A']);
  });

  it('dubbele speler-id', () => {
    expect(errorCode([...players('A', 'A')])).toBe('DUPLICATE_PLAYER');
  });
});

describe('R7: uitloop per ronde', () => {
  it('afmelden midden in ronde: ronde uitspelen, daarna weg', () => {
    const mid: Action[] = [...players('A', 'B', 'C'), start('A'), leave('B')];
    const during = replay(mid);
    expect(during.state.players.B?.status).toBe('leaving');
    expect(during.state.round?.order).toEqual(['A', 'B', 'C']);

    const next = replay([...mid, ...fullRound([6, 5], [6, 4], [6, 3]), start()]);
    expect(next.state.players.B?.status).toBe('absent');
    expect(next.state.round?.order).toEqual(['C', 'A']);
  });

  it('afmelding intrekken', () => {
    const { state } = replay([...players('A', 'B', 'C'), start('A'), leave('B'), rejoin('B')]);
    expect(state.players.B?.status).toBe('active');
  });

  it('afgemeld tussen rondes, later terug', () => {
    const { state } = replay([
      ...players('A', 'B', 'C'),
      start('A'),
      ...fullRound([6, 5], [6, 4], [6, 3]),
      leave('B'),
      start(), // C, A
      ...fullRound([6, 5], [6, 4]),
      rejoin('B'),
      start(), // A, B, C
    ]);
    expect(state.round?.order).toEqual(['A', 'B', 'C']);
  });

  it('wachtende inloop afmelden → direct weg', () => {
    const { state } = replay([...players('A', 'B'), start('A'), { type: 'addPlayer', id: 'C', name: 'C' }, leave('C')]);
    expect(state.players.C?.status).toBe('absent');
  });

  it('onbekende speler', () => {
    expect(errorCode([...players('A', 'B'), leave('X')])).toBe('UNKNOWN_PLAYER');
  });
});

describe('R8: laatste speler weg → eerstvolgende begint', () => {
  it('C was laatst en meldt af → A begint', () => {
    const { state } = replay([...players('A', 'B', 'C'), start('A'), ...fullRound([6, 5], [6, 4], [6, 3]), leave('C'), start()]);
    expect(state.round?.order).toEqual(['A', 'B']);
  });
});

describe('robuustheid', () => {
  it('ongeldige actie laat de state ongemoeid', () => {
    const { state } = replay([...players('A', 'B'), start('A')]);
    const before = JSON.stringify(state);
    expect(() => apply(state, stop)).toThrow();
    expect(JSON.stringify(state)).toBe(before);
  });

  it('apply muteert de input niet', () => {
    const { state } = replay([...players('A', 'B'), start('A')]);
    const before = JSON.stringify(state);
    apply(state, t(4, 1));
    expect(JSON.stringify(state)).toBe(before);
  });

  it('state is serialiseerbaar en speelt verder na JSON-roundtrip', () => {
    const { state } = replay([...players('A', 'B'), start('A'), t(4, 1)]);
    const restored = JSON.parse(JSON.stringify(state));
    const { events } = replay([t(5, 2), stop, ...scoreTurn(6, 5)], restored);
    expect(ofType(events, 'roundEnded')).toHaveLength(1);
  });

  it('nieuwe ronde starten terwijl er een loopt', () => {
    expect(errorCode([...players('A', 'B'), start('A'), start('A')])).toBe('ROUND_ACTIVE');
  });
});
