import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../src/lib/types.ts';
import { buildRecapCardModel } from '../src/lib/recapCard.ts';

const EMOJI_RE = /\p{Extended_Pictographic}/u;

const sampleEntry: HistoryEntry = {
  id: 'game-1',
  mode: 'local',
  startedAt: new Date('2026-12-27T20:00:00Z').getTime(),
  endedAt: new Date('2026-12-27T22:15:00Z').getTime(),
  rounds: 52,
  location: 'De Gouden Kroeg aan de Grote Markt Centrum',
  players: [
    {
      id: 'p2',
      name: 'Bram',
      color: '#4f8fd6',
      sips: 8,
      lowest: 2,
      witch: 0,
      twentyOnes: 1,
      cowards: 1,
    },
    {
      id: 'p1',
      name: 'Bartholomeus van der Berg',
      color: '#d9a441',
      sips: 14,
      lowest: 4,
      witch: 1,
      twentyOnes: 3,
      cowards: 0,
    },
  ],
  actions: [
    { type: 'addPlayer', id: 'p1', name: 'Bartholomeus' },
    { type: 'addPlayer', id: 'p2', name: 'Bram' },
    { type: 'startRound', starterId: 'p1' },
    { type: 'throw', dice: [5, 2] },
    { type: 'throw', dice: [1, 1] },
    { type: 'stop' },
    { type: 'throw', dice: [6, 3] },
    { type: 'stop' },
  ],
};

describe('buildRecapCardModel', () => {
  it('builds localized NL and EN recap card models with zero emojis', () => {
    const nl = buildRecapCardModel(sampleEntry, 'nl');
    const en = buildRecapCardModel(sampleEntry, 'en');

    expect(nl.title).toBe('HEXXEN');
    expect(nl.subtitle).toBe('Kroegavond-overzicht');
    expect(en.subtitle).toBe('Tavern night recap');
    expect(nl.roundsLabel).toBe('52 rondes');
    expect(en.roundsLabel).toBe('52 rounds');
    expect(nl.marathonSeal).toBe('50+');
    expect(nl.filename).toMatch(/^hexxen-recap-2026-12-2[78]\.png$/);

    const joined = JSON.stringify({ nl, en });
    expect(EMOJI_RE.test(joined)).toBe(false);
  });

  it('sorts players by sips desc, truncates long names and location, and maps earned badges', () => {
    const model = buildRecapCardModel(sampleEntry, 'nl');

    expect(model.rows.map((r) => r.id)).toEqual(['p1', 'p2']);
    expect(Array.from(model.rows[0]!.name).length).toBeLessThanOrEqual(16);
    expect(model.rows[0]!.name.endsWith('…')).toBe(true);
    expect(model.location).not.toBeNull();
    expect(Array.from(model.location!).length).toBeLessThanOrEqual(34);
    expect(model.rows[0]!.badges).toEqual(['unlucky-11']);
    expect(model.badgeLegend).toEqual([{ id: 'unlucky-11', title: 'Pechvogel' }]);
  });

  it('sets 100+ marathon seal at 100 rounds and null below 50', () => {
    expect(buildRecapCardModel({ ...sampleEntry, rounds: 49 }, 'en').marathonSeal).toBeNull();
    expect(buildRecapCardModel({ ...sampleEntry, rounds: 50 }, 'en').marathonSeal).toBe('50+');
    expect(buildRecapCardModel({ ...sampleEntry, rounds: 100 }, 'en').marathonSeal).toBe('100+');
  });
});
