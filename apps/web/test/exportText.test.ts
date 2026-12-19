import { describe, expect, it } from 'vitest';
import type { HistoryEntry } from '../src/lib/types.ts';
import type { PlayerAggregate, StatsRecords } from '../src/store/stats.ts';
import { formatEveningExport, formatOverallExport, truncateName } from '../src/lib/exportText.ts';

const EMOJI_PATTERN = /\p{Extended_Pictographic}/u;

function fencedLines(text: string): string[] {
  const parts = text.split('```');
  expect(parts).toHaveLength(3);
  return parts[1]!.split('\n').filter((line) => line.length > 0);
}

const sampleEntry: HistoryEntry = {
  id: 'g1',
  startedAt: Date.UTC(2026, 11, 10, 20, 0, 0),
  endedAt: Date.UTC(2026, 11, 10, 21, 30, 0),
  mode: 'local',
  rounds: 8,
  location: 'De Oude Kroeg',
  actions: [],
  players: [
    { id: '1', name: 'AlexanderTheGreat', color: '#d4882a', sips: 104, lowest: 3, witch: 2, twentyOnes: 4, cowards: 1 },
    { id: '2', name: 'Bj\u00f6rn\ud801\udc37\ud801\udc37\ud801\udc37\ud801\udc37\ud801\udc37', color: '#c44d3b', sips: 12, lowest: 1, witch: 0, twentyOnes: 1, cowards: 0 },
    { id: '3', name: 'An', color: '#5f9e6e', sips: 5, lowest: 0, witch: 1, twentyOnes: 0, cowards: 2 },
  ],
};

const sampleTotals: PlayerAggregate[] = [
  {
    key: 'profile:1',
    name: 'AlexanderTheGreat',
    color: '#d4882a',
    games: 15,
    sips: 184,
    avgSips: 12.266,
    lowest: 5,
    witch: 4,
    twentyOnes: 7,
    cowards: 2,
    turns: 40,
    cowardRate: 0.05,
    lastPlayedAt: 2000,
    sourceKeys: ['profile:1'],
  },
  {
    key: 'profile:2',
    name: 'Anna',
    color: '#5f9e6e',
    games: 8,
    sips: 33,
    avgSips: 4.125,
    lowest: 1,
    witch: 2,
    twentyOnes: 3,
    cowards: 0,
    turns: 20,
    cowardRate: 0,
    lastPlayedAt: 1000,
    sourceKeys: ['profile:2'],
  },
];

const sampleRecords: StatsRecords = {
  mostSipsEvening: [{ value: 24, entryId: 'g1', date: 2000, playerName: 'AlexanderTheGreat' }],
  longestGame: [{ value: 18, entryId: 'g1', date: 2000, durationMs: 3600000 }],
  mostTwentyOnesGame: [{ value: 4, entryId: 'g1', date: 2000, playerName: 'Anna' }],
  mostTwentyOnesAllTime: [{ playerKey: 'profile:1', playerName: 'AlexanderTheGreat', value: 7 }],
};

describe('truncateName', () => {
  it('truncates long names safely by Unicode code points without splitting surrogate pairs', () => {
    expect(truncateName('Anna', 9)).toBe('Anna');
    expect(truncateName('123456789', 9)).toBe('123456789');
    expect(truncateName('AlexanderTheGreat', 9)).toBe('Alexande…');

    const astral = 'A\ud801\udc37B\ud801\udc37C\ud801\udc37D\ud801\udc37E\ud801\udc37';
    const cut = truncateName(astral, 9);
    expect(Array.from(cut)).toHaveLength(9);
    expect(cut.endsWith('…')).toBe(true);
    expect(() => encodeURIComponent(cut)).not.toThrow();
  });
});

describe('formatEveningExport', () => {
  it('formats NL and EN fenced monospace tables with <= 36 chars per line and zero emojis', () => {
    for (const lang of ['nl', 'en'] as const) {
      const out = formatEveningExport(sampleEntry, lang);
      expect(EMOJI_PATTERN.test(out)).toBe(false);
      expect(out).toContain('De Oude Kroeg');

      const lines = fencedLines(out);
      expect(lines.length).toBe(5);
      for (const line of lines) {
        expect(Array.from(line).length).toBeLessThanOrEqual(36);
      }

      if (lang === 'nl') {
        expect(lines[0]).toContain('Speler');
        expect(lines[0]).toContain('Slk');
        expect(out).toContain('Slk=Slokken');
      } else {
        expect(lines[0]).toContain('Player');
        expect(lines[0]).toContain('Sip');
        expect(lines[0]).toContain('Chk');
        expect(out).toContain('Sip=Sips');
        expect(out).toContain('Chk=Chicken out');
      }
    }
  });
});

describe('formatOverallExport', () => {
  it('formats NL and EN overall tables with <= 36 chars per line, records, and zero emojis', () => {
    for (const lang of ['nl', 'en'] as const) {
      const out = formatOverallExport(sampleTotals, sampleRecords, lang);
      expect(EMOJI_PATTERN.test(out)).toBe(false);

      const lines = fencedLines(out);
      expect(lines.length).toBe(4);
      for (const line of lines) {
        expect(Array.from(line).length).toBeLessThanOrEqual(36);
      }

      if (lang === 'nl') {
        expect(lines[0]).toContain('Speler');
        expect(lines[0]).toContain('Spl');
        expect(out).toContain('Meeste slokken op 1 avond');
        expect(out).toContain('Spl=Spellen');
      } else {
        expect(lines[0]).toContain('Player');
        expect(lines[0]).toContain('Gms');
        expect(out).toContain('Most sips in one evening');
        expect(out).toContain('Gms=Games');
      }
    }
  });
});
