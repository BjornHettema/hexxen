import type { HistoryEntry, Lang } from './types.ts';
import type { PlayerAggregate, StatsRecords } from '../store/stats.ts';

const MAX_NAME_CHARS = 9;
const MAX_LINE_WIDTH = 36;

export function truncateName(name: string, maxChars = MAX_NAME_CHARS): string {
  const clean = name.replace(/\s+/g, ' ').trim();
  const points = Array.from(clean);
  if (points.length <= maxChars) return clean;
  if (maxChars <= 1) return points.slice(0, maxChars).join('');
  return `${points.slice(0, maxChars - 1).join('')}…`;
}

function padRight(text: string, width: number): string {
  const len = Array.from(text).length;
  return len >= width ? text : `${text}${' '.repeat(width - len)}`;
}

function padLeft(text: string, width: number): string {
  const len = Array.from(text).length;
  return len >= width ? text : `${' '.repeat(width - len)}${text}`;
}

function formatInt(value: number, width: number): string {
  const n = Math.max(0, Math.round(value));
  const s = String(n);
  if (s.length <= width) return padLeft(s, width);
  const cap = 10 ** (width - 1) - 1;
  return `${cap}+`;
}

function formatAvg(value: number, width: number): string {
  const n = Math.max(0, value);
  const raw = n >= 100 ? String(Math.round(n)) : n.toFixed(1);
  if (raw.length <= width) return padLeft(raw, width);
  return formatInt(n, width);
}

function formatDate(timestamp: number, lang: Lang): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '-';
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return lang === 'nl' ? `${dd}-${mm}-${yyyy}` : `${yyyy}-${mm}-${dd}`;
}

function clampLine(line: string): string {
  const points = Array.from(line);
  return points.length <= MAX_LINE_WIDTH ? line : points.slice(0, MAX_LINE_WIDTH).join('');
}

export function formatEveningExport(entry: HistoryEntry, lang: Lang): string {
  const dateStr = formatDate(entry.endedAt || entry.startedAt, lang);
  const location = entry.location?.trim();
  const roundsLabel =
    lang === 'nl'
      ? `${entry.rounds} ${entry.rounds === 1 ? 'ronde' : 'rondes'}`
      : `${entry.rounds} ${entry.rounds === 1 ? 'round' : 'rounds'}`;

  const titleParts = [`Hexxen - ${dateStr}`];
  if (location) titleParts.push(location);
  titleParts.push(roundsLabel);

  const header =
    lang === 'nl'
      ? 'Speler     Slk Lgw Hks  21 Laf'
      : 'Player     Sip Low Wit  21 Chk';
  const divider = '-'.repeat(header.length);

  const sorted = [...entry.players].sort((a, b) => b.sips - a.sips || a.name.localeCompare(b.name));
  const rows = sorted.map((p) =>
    clampLine(
      `${padRight(truncateName(p.name), MAX_NAME_CHARS)} ${formatInt(p.sips, 4)} ${formatInt(p.lowest, 3)} ${formatInt(p.witch, 3)} ${formatInt(p.twentyOnes, 3)} ${formatInt(p.cowards, 3)}`,
    ),
  );

  const legend =
    lang === 'nl'
      ? 'Slk=Slokken Lgw=Laagst Hks=Heks 21=21 Laf=Laf'
      : 'Sip=Sips Low=Lowest Wit=Witch 21=21s Chk=Chicken out';

  return [titleParts.join(' | '), '```', header, divider, ...rows, '```', legend].join('\n');
}

export function formatOverallExport(
  totals: readonly PlayerAggregate[],
  records: StatsRecords,
  lang: Lang,
): string {
  const title = lang === 'nl' ? 'Hexxen - Totaaloverzicht' : 'Hexxen - Overall stats';
  const header =
    lang === 'nl'
      ? 'Speler    Spl  Slk  Gem Hks  21'
      : 'Player    Gms  Sip  Avg Wit  21';
  const divider = '-'.repeat(header.length);

  const rows = totals.map((p) =>
    clampLine(
      `${padRight(truncateName(p.name), MAX_NAME_CHARS)} ${formatInt(p.games, 3)} ${formatInt(p.sips, 4)} ${formatAvg(p.avgSips, 4)} ${formatInt(p.witch, 3)} ${formatInt(p.twentyOnes, 3)}`,
    ),
  );

  const recordLines: string[] = [];
  if (records.mostSipsEvening.length > 0) {
    const names = records.mostSipsEvening.map((r) => r.playerName ?? '-').join(', ');
    const val = records.mostSipsEvening[0]!.value;
    recordLines.push(
      lang === 'nl'
        ? `Meeste slokken op 1 avond: ${names} (${val})`
        : `Most sips in one evening: ${names} (${val})`,
    );
  }
  if (records.longestGame.length > 0) {
    const val = records.longestGame[0]!.value;
    recordLines.push(
      lang === 'nl'
        ? `Langste spel: ${val} rondes`
        : `Longest game: ${val} rounds`,
    );
  }
  if (records.mostTwentyOnesGame.length > 0) {
    const names = records.mostTwentyOnesGame.map((r) => r.playerName ?? '-').join(', ');
    const val = records.mostTwentyOnesGame[0]!.value;
    recordLines.push(
      lang === 'nl'
        ? `Meeste 21s in 1 spel: ${names} (${val})`
        : `Most 21s in one game: ${names} (${val})`,
    );
  }

  const legend =
    lang === 'nl'
      ? 'Spl=Spellen Slk=Slokken Gem=Gem/spel Hks=Heks 21=21'
      : 'Gms=Games Sip=Sips Avg=Avg/game Wit=Witch 21=21s';

  return [title, '```', header, divider, ...rows, '```', ...recordLines, legend].join('\n');
}
