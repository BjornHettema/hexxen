import { BADGE_IDS, type BadgeId } from '@hexxen/engine';
import type { HistoryEntry, Lang } from './types.ts';
import { entryBadges } from '../store/badges.ts';
import { badgeTitleKey } from '../components/BadgeTrophyCase.tsx';
import { translate } from '../i18n/index.ts';

export interface RecapCardRow {
  id: string;
  name: string;
  color: string;
  sips: number;
  lowest: number;
  witch: number;
  twentyOnes: number;
  cowards: number;
  badges: BadgeId[];
}

export interface RecapCardModel {
  title: string;
  subtitle: string;
  dateLabel: string;
  location: string | null;
  roundsLabel: string;
  marathonSeal: '50+' | '100+' | null;
  columns: {
    player: string;
    sips: string;
    lowest: string;
    witch: string;
    twentyOnes: string;
    cowards: string;
  };
  rows: RecapCardRow[];
  extraPlayers: number;
  badgeLegend: Array<{ id: BadgeId; title: string }>;
  footer: string;
  filename: string;
}

const CARD_W = 1080;
const CARD_H = 1350;
const MAX_ROWS = 10;

const BADGE_PALETTE: Record<BadgeId, { center: string; edge: string; accent: string }> = {
  'unlucky-11': { center: '#5c2620', edge: '#2b120e', accent: '#f0b26a' },
  'lucky-32': { center: '#1f533b', edge: '#0f281c', accent: '#f5d27b' },
  'witch-cauldron': { center: '#4c2c6b', edge: '#221332', accent: '#d8b4f8' },
  'centurion-100': { center: '#6b4714', edge: '#2d1c07', accent: '#ffd980' },
  'iron-witch': { center: '#353e4a', edge: '#181c22', accent: '#c9d6e5' },
  'high-roller': { center: '#1a4a44', edge: '#0c2421', accent: '#ffd978' },
  'need-glasses': { center: '#5a3a18', edge: '#261708', accent: '#f3d99b' },
  apprentice: { center: '#24485c', edge: '#10222d', accent: '#f3d078' },
  daredevil: { center: '#7a2f12', edge: '#341106', accent: '#ffc46b' },
};

function clampText(text: string, maxChars: number): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  const points = Array.from(clean);
  if (points.length <= maxChars) return clean;
  return `${points.slice(0, maxChars - 1).join('')}…`;
}

function formatFilenameDate(timestamp: number): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '0000-00-00';
  const yyyy = String(d.getFullYear());
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatDisplayDate(timestamp: number, lang: Lang): string {
  const d = new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString(lang === 'nl' ? 'nl-NL' : 'en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function buildRecapCardModel(entry: HistoryEntry, lang: Lang): RecapCardModel {
  const timestamp = entry.endedAt || entry.startedAt;
  const rawLocation = entry.location?.trim() ?? '';
  const location = rawLocation ? clampText(rawLocation, 34) : null;
  const roundsLabel = translate(lang, entry.rounds === 1 ? 'export.roundOne' : 'export.roundMany', {
    n: entry.rounds,
  });
  const marathonSeal: '50+' | '100+' | null = entry.rounds >= 100 ? '100+' : entry.rounds >= 50 ? '50+' : null;
  const earnedMap = entryBadges(entry);
  const sorted = [...entry.players].sort(
    (a, b) => b.sips - a.sips || b.lowest - a.lowest || a.name.localeCompare(b.name),
  );
  const shown = sorted.slice(0, MAX_ROWS);
  const seenBadges = new Set<BadgeId>();
  const rows: RecapCardRow[] = shown.map((p) => {
    const badges = earnedMap[p.id] ?? [];
    for (const id of badges) seenBadges.add(id);
    return {
      id: p.id,
      name: clampText(p.name, 16),
      color: p.color,
      sips: p.sips,
      lowest: p.lowest,
      witch: p.witch,
      twentyOnes: p.twentyOnes,
      cowards: p.cowards,
      badges,
    };
  });
  const badgeLegend = BADGE_IDS.filter((id) => seenBadges.has(id)).map((id) => ({
    id,
    title: translate(lang, badgeTitleKey(id)),
  }));

  return {
    title: 'HEXXEN',
    subtitle: translate(lang, 'history.cardSubtitle'),
    dateLabel: formatDisplayDate(timestamp, lang),
    location,
    roundsLabel,
    marathonSeal,
    columns: {
      player: translate(lang, 'history.player'),
      sips: translate(lang, 'history.sips'),
      lowest: translate(lang, 'history.lowest'),
      witch: translate(lang, 'history.witch'),
      twentyOnes: translate(lang, 'history.twentyOnes'),
      cowards: translate(lang, 'history.cowards'),
    },
    rows,
    extraPlayers: Math.max(0, sorted.length - shown.length),
    badgeLegend,
    footer: 'hexxen.bjornhettema.workers.dev',
    filename: `hexxen-recap-${formatFilenameDate(timestamp)}.png`,
  };
}

function drawRoundedRect(
  g: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rad, y);
  g.lineTo(x + w - rad, y);
  g.quadraticCurveTo(x + w, y, x + w, y + rad);
  g.lineTo(x + w, y + h - rad);
  g.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  g.lineTo(x + rad, y + h);
  g.quadraticCurveTo(x, y + h, x, y + h - rad);
  g.lineTo(x, y + rad);
  g.quadraticCurveTo(x, y, x + rad, y);
  g.closePath();
}

function drawBadgeMotif(g: CanvasRenderingContext2D, id: BadgeId, cx: number, cy: number, r: number): void {
  const pal = BADGE_PALETTE[id];
  const s = r / 22;

  const rim = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  rim.addColorStop(0, '#f5d27b');
  rim.addColorStop(0.5, '#b8842e');
  rim.addColorStop(1, '#6e4a18');
  g.fillStyle = rim;
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = '#3e2910';
  g.lineWidth = Math.max(1, 1.4 * s);
  g.stroke();

  const innerR = r * 0.78;
  const enamel = g.createRadialGradient(cx - r * 0.18, cy - r * 0.22, innerR * 0.08, cx, cy, innerR);
  enamel.addColorStop(0, pal.center);
  enamel.addColorStop(1, pal.edge);
  g.fillStyle = enamel;
  g.beginPath();
  g.arc(cx, cy, innerR, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(231, 193, 105, 0.7)';
  g.lineWidth = Math.max(0.8, 1 * s);
  g.stroke();

  g.save();
  g.translate(cx, cy);
  g.strokeStyle = pal.accent;
  g.fillStyle = pal.accent;
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(1.2, 2.2 * s);

  switch (id) {
    case 'unlucky-11':
      g.strokeRect(-9 * s, -6 * s, 7 * s, 7 * s);
      g.strokeRect(2 * s, -1 * s, 7 * s, 7 * s);
      g.beginPath();
      g.moveTo(-1 * s, -9 * s);
      g.lineTo(1 * s, -1 * s);
      g.lineTo(-2 * s, 2 * s);
      g.lineTo(1 * s, 9 * s);
      g.stroke();
      break;
    case 'lucky-32':
      g.font = `800 ${Math.round(13 * s)}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('32', 0, 1 * s);
      break;
    case 'witch-cauldron':
      g.beginPath();
      g.arc(0, 2 * s, 8 * s, 0, Math.PI);
      g.stroke();
      g.beginPath();
      g.moveTo(-9.5 * s, 2 * s);
      g.lineTo(9.5 * s, 2 * s);
      g.stroke();
      g.beginPath();
      g.arc(-3.5 * s, -5 * s, 2 * s, 0, Math.PI * 2);
      g.arc(2.5 * s, -7.5 * s, 1.8 * s, 0, Math.PI * 2);
      g.fill();
      break;
    case 'centurion-100':
      g.font = `800 ${Math.round(11 * s)}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('100', 0, 1 * s);
      break;
    case 'iron-witch':
      g.beginPath();
      g.moveTo(0, -10 * s);
      g.lineTo(-7 * s, 5 * s);
      g.lineTo(7 * s, 5 * s);
      g.closePath();
      g.stroke();
      g.beginPath();
      g.moveTo(-10 * s, 6.5 * s);
      g.quadraticCurveTo(0, 10 * s, 10 * s, 6.5 * s);
      g.stroke();
      break;
    case 'high-roller':
      g.font = `800 ${Math.round(13 * s)}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('21', 0, 4 * s);
      g.beginPath();
      g.moveTo(-7 * s, -3 * s);
      g.lineTo(-8 * s, -9 * s);
      g.lineTo(-3 * s, -5.5 * s);
      g.lineTo(0, -10.5 * s);
      g.lineTo(3 * s, -5.5 * s);
      g.lineTo(8 * s, -9 * s);
      g.lineTo(7 * s, -3 * s);
      g.closePath();
      g.stroke();
      break;
    case 'need-glasses':
      g.strokeRect(-9.5 * s, -5 * s, 7.5 * s, 10 * s);
      g.strokeRect(2 * s, -5 * s, 7.5 * s, 10 * s);
      g.beginPath();
      g.moveTo(-2 * s, -1 * s);
      g.lineTo(2 * s, -1 * s);
      g.stroke();
      break;
    case 'daredevil':
      g.beginPath();
      g.moveTo(0, -12 * s);
      g.bezierCurveTo(1.5 * s, -7 * s, 8.5 * s, -4 * s, 8.5 * s, 4 * s);
      g.bezierCurveTo(8.5 * s, 9 * s, 4.8 * s, 12 * s, 0, 12 * s);
      g.bezierCurveTo(-4.8 * s, 12 * s, -8.5 * s, 9 * s, -8.5 * s, 4 * s);
      g.bezierCurveTo(-8.5 * s, 0.6 * s, -6.8 * s, -1.7 * s, -5 * s, -3.6 * s);
      g.bezierCurveTo(-4.7 * s, -1.4 * s, -3.8 * s, -0.2 * s, -2.6 * s, 0.4 * s);
      g.bezierCurveTo(-3.1 * s, -4.4 * s, -2 * s, -9 * s, 0, -12 * s);
      g.stroke();
      g.font = `800 ${Math.round(9 * s)}px Georgia, serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('21', 0, 5.5 * s);
      break;
  }
  g.restore();
}

function drawOakBackground(g: CanvasRenderingContext2D): void {
  const bg = g.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, '#1e140e');
  bg.addColorStop(0.5, '#170f0a');
  bg.addColorStop(1, '#120b07');
  g.fillStyle = bg;
  g.fillRect(0, 0, CARD_W, CARD_H);

  const plankCount = 9;
  const plankH = CARD_H / plankCount;
  for (let p = 0; p < plankCount; p++) {
    const y0 = p * plankH;
    const tone = 20 + ((p * 7) % 10);
    g.fillStyle = `rgba(${tone + 26}, ${tone + 12}, ${tone}, 0.22)`;
    g.fillRect(0, y0, CARD_W, plankH);

    for (let i = 0; i < 18; i++) {
      const gy = y0 + ((i + 0.5) * plankH) / 18;
      g.strokeStyle = i % 2 === 0 ? 'rgba(0, 0, 0, 0.16)' : 'rgba(205, 154, 92, 0.045)';
      g.lineWidth = i % 3 === 0 ? 1.8 : 1;
      g.beginPath();
      g.moveTo(0, gy);
      for (let x = 0; x <= CARD_W; x += 90) {
        const wave = Math.sin(x * 0.008 + p * 1.4 + i * 0.5) * 3.5;
        g.lineTo(x, gy + wave);
      }
      g.stroke();
    }

    if (p > 0) {
      g.fillStyle = 'rgba(0, 0, 0, 0.45)';
      g.fillRect(0, y0 - 1.5, CARD_W, 3);
      g.fillStyle = 'rgba(217, 164, 65, 0.05)';
      g.fillRect(0, y0 + 1.5, CARD_W, 1.5);
    }
  }

  const vignette = g.createRadialGradient(CARD_W / 2, CARD_H * 0.34, 180, CARD_W / 2, CARD_H * 0.5, CARD_H * 0.72);
  vignette.addColorStop(0, 'rgba(233, 168, 76, 0.1)');
  vignette.addColorStop(0.65, 'rgba(0, 0, 0, 0)');
  vignette.addColorStop(1, 'rgba(0, 0, 0, 0.52)');
  g.fillStyle = vignette;
  g.fillRect(0, 0, CARD_W, CARD_H);
}

function drawBrassFrame(g: CanvasRenderingContext2D): void {
  const outer = 34;
  const inner = 48;
  drawRoundedRect(g, outer, outer, CARD_W - outer * 2, CARD_H - outer * 2, 26);
  g.strokeStyle = '#b08d57';
  g.lineWidth = 4;
  g.stroke();

  drawRoundedRect(g, inner, inner, CARD_W - inner * 2, CARD_H - inner * 2, 18);
  g.strokeStyle = 'rgba(233, 168, 76, 0.45)';
  g.lineWidth = 2;
  g.stroke();

  const corners: Array<[number, number]> = [
    [outer + 26, outer + 26],
    [CARD_W - outer - 26, outer + 26],
    [outer + 26, CARD_H - outer - 26],
    [CARD_W - outer - 26, CARD_H - outer - 26],
  ];
  for (const [cx, cy] of corners) {
    const rivet = g.createRadialGradient(cx - 2, cy - 2, 1, cx, cy, 8);
    rivet.addColorStop(0, '#f7d98b');
    rivet.addColorStop(0.6, '#b08d57');
    rivet.addColorStop(1, '#4f3615');
    g.fillStyle = rivet;
    g.beginPath();
    g.arc(cx, cy, 7.5, 0, Math.PI * 2);
    g.fill();
  }
}

export async function renderRecapCardPng(entry: HistoryEntry, lang: Lang): Promise<Blob> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready.catch(() => undefined);
  }
  const model = buildRecapCardModel(entry, lang);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D context unavailable');

  drawOakBackground(g);
  drawBrassFrame(g);

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#e9a84c';
  g.font = '800 94px "Fraunces", Georgia, serif';
  g.fillText(model.title, CARD_W / 2, 146);

  g.fillStyle = '#c8b496';
  g.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  g.fillText(model.subtitle.toUpperCase(), CARD_W / 2, 206);

  g.strokeStyle = 'rgba(233, 168, 76, 0.55)';
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(150, 244);
  g.lineTo(CARD_W / 2 - 22, 244);
  g.moveTo(CARD_W / 2 + 22, 244);
  g.lineTo(CARD_W - 150, 244);
  g.stroke();
  g.fillStyle = '#e9a84c';
  g.beginPath();
  g.moveTo(CARD_W / 2, 234);
  g.lineTo(CARD_W / 2 + 10, 244);
  g.lineTo(CARD_W / 2, 254);
  g.lineTo(CARD_W / 2 - 10, 244);
  g.closePath();
  g.fill();

  const pills: string[] = [model.dateLabel];
  if (model.location) pills.push(model.location);
  pills.push(model.roundsLabel);
  g.font = '600 24px "Plus Jakarta Sans", system-ui, sans-serif';
  const metaText = pills.join('   ·   ');
  g.fillStyle = '#efe3cd';
  g.fillText(metaText, CARD_W / 2, 290);

  if (model.marathonSeal) {
    const sealW = 148;
    const sealH = 38;
    drawRoundedRect(g, (CARD_W - sealW) / 2, 320, sealW, sealH, 19);
    g.fillStyle = 'rgba(233, 168, 76, 0.18)';
    g.fill();
    g.strokeStyle = '#e9a84c';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#ffd980';
    g.font = '700 21px "Plus Jakarta Sans", system-ui, sans-serif';
    g.fillText(model.marathonSeal, CARD_W / 2, 339);
  }

  const panelX = 82;
  const panelY = model.marathonSeal ? 384 : 338;
  const panelW = CARD_W - panelX * 2;
  const headerH = 56;
  const rowH = model.rows.length > 7 ? 64 : 74;
  const extraH = model.extraPlayers > 0 ? 40 : 0;
  const panelH = headerH + model.rows.length * rowH + extraH + 22;

  drawRoundedRect(g, panelX, panelY, panelW, panelH, 20);
  g.fillStyle = 'rgba(13, 9, 6, 0.86)';
  g.fill();
  g.strokeStyle = 'rgba(176, 141, 87, 0.5)';
  g.lineWidth = 2;
  g.stroke();

  const colPlayer = panelX + 54;
  const colSips = panelX + 540;
  const colLowest = panelX + 628;
  const colWitch = panelX + 706;
  const col21 = panelX + 784;
  const colCoward = panelX + 862;

  const hy = panelY + headerH / 2 + 4;
  g.fillStyle = '#bfa682';
  g.font = '700 18px "Plus Jakarta Sans", system-ui, sans-serif';
  g.textAlign = 'left';
  g.fillText(model.columns.player.toUpperCase(), colPlayer, hy);
  g.textAlign = 'center';
  const shortLabel = (s: string) => (Array.from(s).length > 6 ? Array.from(s).slice(0, 4).join('') : s);
  g.fillText(shortLabel(model.columns.sips).toUpperCase(), colSips, hy);
  g.fillText(shortLabel(model.columns.lowest).toUpperCase(), colLowest, hy);
  g.fillText(shortLabel(model.columns.witch).toUpperCase(), colWitch, hy);
  g.fillText(shortLabel(model.columns.twentyOnes).toUpperCase(), col21, hy);
  g.fillText(shortLabel(model.columns.cowards).toUpperCase(), colCoward, hy);

  g.strokeStyle = 'rgba(176, 141, 87, 0.3)';
  g.lineWidth = 1.5;
  g.beginPath();
  g.moveTo(panelX + 22, panelY + headerH);
  g.lineTo(panelX + panelW - 22, panelY + headerH);
  g.stroke();

  model.rows.forEach((row, idx) => {
    const ry = panelY + headerH + idx * rowH;
    const cy = ry + rowH / 2;
    if (idx % 2 === 1) {
      g.fillStyle = 'rgba(255, 232, 198, 0.03)';
      g.fillRect(panelX + 12, ry + 2, panelW - 24, rowH - 4);
    }

    g.fillStyle = row.color;
    g.beginPath();
    g.arc(panelX + 32, cy, 9, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(255, 240, 214, 0.35)';
    g.lineWidth = 1.5;
    g.stroke();

    const hasBadges = row.badges.length > 0;
    const nameY = hasBadges ? cy - 11 : cy;
    g.textAlign = 'left';
    g.fillStyle = '#f3e7d0';
    g.font = '700 28px "Plus Jakarta Sans", system-ui, sans-serif';
    g.fillText(row.name, colPlayer, nameY);

    if (hasBadges) {
      row.badges.slice(0, 7).forEach((badgeId, bIdx) => {
        drawBadgeMotif(g, badgeId, colPlayer + 11 + bIdx * 26, cy + 16, 10.5);
      });
    }

    g.textAlign = 'center';
    g.font = '700 30px "Plus Jakarta Sans", system-ui, sans-serif';
    g.fillStyle = '#f0b35a';
    g.fillText(String(row.sips), colSips, cy);

    g.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
    g.fillStyle = '#e5d4b6';
    g.fillText(String(row.lowest), colLowest, cy);
    g.fillText(String(row.witch), colWitch, cy);
    g.fillText(String(row.twentyOnes), col21, cy);
    g.fillText(String(row.cowards), colCoward, cy);
  });

  if (model.extraPlayers > 0) {
    g.textAlign = 'center';
    g.fillStyle = '#a89476';
    g.font = '600 21px "Plus Jakarta Sans", system-ui, sans-serif';
    g.fillText(`+ ${model.extraPlayers}`, CARD_W / 2, panelY + panelH - 30);
  }

  if (model.badgeLegend.length > 0) {
    const legendY = Math.min(CARD_H - 164, panelY + panelH + 46);
    g.textAlign = 'center';
    g.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
    const itemsPerRow = 3;
    model.badgeLegend.slice(0, 7).forEach((item, idx) => {
      const rIdx = Math.floor(idx / itemsPerRow);
      const cIdx = idx % itemsPerRow;
      const rowCount = Math.min(itemsPerRow, model.badgeLegend.length - rIdx * itemsPerRow);
      const spacing = 290;
      const startX = CARD_W / 2 - ((rowCount - 1) * spacing) / 2;
      const cx = startX + cIdx * spacing;
      const cy = legendY + rIdx * 48;
      drawRoundedRect(g, cx - 130, cy - 20, 260, 40, 20);
      g.fillStyle = 'rgba(34, 24, 15, 0.9)';
      g.fill();
      g.strokeStyle = 'rgba(217, 164, 65, 0.36)';
      g.lineWidth = 1.5;
      g.stroke();
      drawBadgeMotif(g, item.id, cx - 104, cy, 13);
      g.textAlign = 'left';
      g.fillStyle = '#efe3cd';
      g.font = '600 18px "Plus Jakarta Sans", system-ui, sans-serif';
      g.fillText(clampText(item.title, 20), cx - 82, cy + 1);
    });
  }

  g.textAlign = 'center';
  g.fillStyle = 'rgba(200, 180, 150, 0.65)';
  g.font = '600 20px "Plus Jakarta Sans", system-ui, sans-serif';
  g.fillText(model.footer, CARD_W / 2, CARD_H - 86);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('PNG encoding failed'));
    }, 'image/png');
  });
}

export async function shareOrDownloadRecapCard(
  entry: HistoryEntry,
  lang: Lang,
): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const model = buildRecapCardModel(entry, lang);
  const blob = await renderRecapCardPng(entry, lang);
  const file = new File([blob], model.filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({ files: [file], title: 'Hexxen' });
      return 'shared';
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return 'cancelled';
    }
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = model.filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}
