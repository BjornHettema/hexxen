import { isBadgeId } from '@hexxen/engine';
import type { RoomData } from '@hexxen/room';

const enc = new TextEncoder();

export async function checkAdminKey(
  request: Request,
  env: { FEEDBACK_ADMIN_KEY?: string | undefined },
): Promise<boolean> {
  if (!env.FEEDBACK_ADMIN_KEY) return false;
  const headerKey = request.headers.get('X-Admin-Key');
  if (!headerKey) return false;
  const [bufA, bufB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(headerKey)),
    crypto.subtle.digest('SHA-256', enc.encode(env.FEEDBACK_ADMIN_KEY)),
  ]);
  const a = new Uint8Array(bufA);
  const b = new Uint8Array(bufB);
  const subtle = crypto.subtle as SubtleCrypto & {
    timingSafeEqual?: (x: Uint8Array, y: Uint8Array) => boolean;
  };
  if (typeof subtle.timingSafeEqual === 'function') {
    return subtle.timingSafeEqual(a, b);
  }
  if (a.byteLength !== b.byteLength) return false;
  let diff = 0;
  for (let i = 0; i < a.byteLength; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}

export function splitRoomForStorage(data: RoomData): { room: RoomData; coasters: Record<string, string> } {
  const coasters: Record<string, string> = {};
  const players = data.players.map((p) => {
    if (!p.coasterPhoto) return p;
    if (!p.left) coasters[p.id] = p.coasterPhoto;
    const { coasterPhoto: _photo, ...rest } = p;
    return rest;
  });
  return { room: { ...data, players }, coasters };
}

export function hydrateRoomFromStorage(
  room: RoomData,
  coasters: Record<string, string> | undefined,
): RoomData {
  if (!coasters) return room;
  const players = room.players.map((p) => {
    const photo = !p.left ? coasters[p.id] : undefined;
    if (!photo) return p;
    return { ...p, coasterPhoto: photo };
  });
  return { ...room, players };
}

export interface RateBucket {
  tokens: number;
  updatedAt: number;
}

export function createRateBucket(capacity: number, now = Date.now()): RateBucket {
  return { tokens: capacity, updatedAt: now };
}

export function consumeRateToken(
  bucket: RateBucket,
  capacity: number,
  refillPerSec: number,
  now = Date.now(),
): boolean {
  const elapsedSec = Math.max(0, (now - bucket.updatedAt) / 1000);
  bucket.tokens = Math.min(capacity, bucket.tokens + elapsedSec * refillPerSec);
  bucket.updatedAt = now;
  if (bucket.tokens < 1) return false;
  bucket.tokens -= 1;
  return true;
}

export function buildPushPayload(
  lang: 'nl' | 'en',
  code: string,
  turnName: string | null,
  drinks: { name: string; reason: string }[],
): { title: string; body: string; tag: string; url: string } | null {
  const drinkLine = (() => {
    if (drinks.length === 0) return null;
    const first = drinks[0]!;
    if (drinks.length === 1) {
      if (first.reason === 'witchDouble') {
        return lang === 'nl' ? `${first.name} drinkt (dubbel gegooid)!` : `${first.name} drinks (double rolled)!`;
      }
      if (first.reason === 'everyoneElse') {
        return lang === 'nl' ? `${first.name} drinkt (31 gegooid)!` : `${first.name} drinks (31 rolled)!`;
      }
      if (first.reason === 'witchToast') {
        return lang === 'nl' ? `Proost op de Heks! ${first.name} drinkt.` : `Toast to the Witch! ${first.name} drinks.`;
      }
      if (first.reason === 'lowest') {
        return lang === 'nl' ? `${first.name} heeft de laagste score!` : `${first.name} has the lowest score!`;
      }
      return lang === 'nl' ? `${first.name} moet drinken!` : `${first.name} needs to drink!`;
    }
    const count = drinks.length;
    const names = [...new Set(drinks.map((d) => d.name))];
    if (names.length === 1) {
      return lang === 'nl' ? `${first.name} moet ${count} slokken drinken!` : `${first.name} needs to drink ${count} sips!`;
    }
    const joined =
      names.length === 2 ? `${names[0]} & ${names[1]}` : `${names.slice(0, -1).join(', ')} & ${names[names.length - 1]}`;
    return lang === 'nl' ? `${joined} moeten drinken (${count}×)!` : `${joined} need to drink (${count}×)!`;
  })();

  if (turnName && drinkLine) {
    return {
      title: lang === 'nl' ? `Hexxen — Jouw beurt, ${turnName}!` : `Hexxen — Your turn, ${turnName}!`,
      body: drinkLine,
      tag: `hexxen-${code}-turn`,
      url: `/?room=${code}`,
    };
  }
  if (turnName) {
    return {
      title: 'Hexxen',
      body: lang === 'nl' ? `Jouw beurt, ${turnName}!` : `Your turn, ${turnName}!`,
      tag: `hexxen-${code}-turn`,
      url: `/?room=${code}`,
    };
  }
  if (drinkLine) {
    return {
      title: lang === 'nl' ? 'Hexxen — Drinken!' : 'Hexxen — Drink up!',
      body: drinkLine,
      tag: `hexxen-${code}-drink`,
      url: `/?room=${code}`,
    };
  }
  return null;
}

export function randomCode(
  alphabet: string,
  length = 4,
  nextByte: () => number = () => {
    const arr = new Uint8Array(1);
    crypto.getRandomValues(arr);
    return arr[0]!;
  },
): string {
  const size = alphabet.length;
  const limit = Math.floor(256 / size) * size;
  let out = '';
  while (out.length < length) {
    const b = nextByte();
    if (b < limit) out += alphabet[b % size];
  }
  return out;
}

export function sanitizeBadges(raw: unknown): Record<string, number> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isBadgeId(k)) continue;
    if (typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
    out[k] = Math.floor(v);
  }
  return out;
}

export function mergeBadges(
  a?: Record<string, number>,
  b?: Record<string, number>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const src of [a, b]) {
    if (!src) continue;
    for (const [k, v] of Object.entries(src)) {
      if (!isBadgeId(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
      const ts = Math.floor(v);
      const prev = out[k];
      if (prev === undefined || (ts > 0 && (prev === 0 || ts < prev))) {
        out[k] = ts;
      }
    }
  }
  return out;
}

