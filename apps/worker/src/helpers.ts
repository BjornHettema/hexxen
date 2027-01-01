import { isBadgeId } from '@hexxen/engine';
import type { RoomData } from '@hexxen/room';

const enc = new TextEncoder();

export function utf8ByteLength(text: string): number {
  return enc.encode(text).byteLength;
}

export function checkUtf8ByteLimit(
  text: string,
  maxBytes: number,
): { ok: true; bytes: number } | { ok: false; bytes: number } {
  if (text.length > maxBytes) {
    return { ok: false, bytes: text.length };
  }
  const bytes = enc.encode(text).byteLength;
  return bytes <= maxBytes ? { ok: true, bytes } : { ok: false, bytes };
}

const PBKDF2_VERIFIER_RE = /^pbkdf2\$(\d{4,6})\$([0-9a-f]{32})\$([0-9a-f]{64})$/i;

function constantTimeEqual(a: Uint8Array, b: Uint8Array): boolean {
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

function hexToBytes(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(new ArrayBuffer(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function derivePbkdf2Verifier(
  secret: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = 100000,
): Promise<string> {
  const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    keyMaterial,
    256,
  );
  return `pbkdf2$${iterations}$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

export async function checkAdminKey(
  request: Request,
  env: { FEEDBACK_ADMIN_KEY?: string | undefined; FEEDBACK_ADMIN_VERIFIER?: string | undefined },
): Promise<boolean> {
  const headerKey = request.headers.get('X-Admin-Key');
  if (!headerKey) return false;
  if (env.FEEDBACK_ADMIN_VERIFIER) {
    const match = PBKDF2_VERIFIER_RE.exec(env.FEEDBACK_ADMIN_VERIFIER);
    if (!match) return false;
    const iterations = Number(match[1]);
    if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 100000) return false;
    const salt = hexToBytes(match[2]!);
    const expected = hexToBytes(match[3]!);
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(headerKey), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
      keyMaterial,
      256,
    );
    return constantTimeEqual(new Uint8Array(bits), expected);
  }
  if (env.FEEDBACK_ADMIN_KEY) {
    const [bufA, bufB] = await Promise.all([
      crypto.subtle.digest('SHA-256', enc.encode(headerKey)),
      crypto.subtle.digest('SHA-256', enc.encode(env.FEEDBACK_ADMIN_KEY)),
    ]);
    if (constantTimeEqual(new Uint8Array(bufA), new Uint8Array(bufB))) return true;
  }
  return false;
}

const CLAIM_PHOTO_PREFIX = 'claim:';

function setOwn<T>(map: Record<string, T>, key: string, value: T): void {
  Object.defineProperty(map, key, { value, writable: true, enumerable: true, configurable: true });
}

export function splitRoomForStorage(data: RoomData): { room: RoomData; coasters: Record<string, string> } {
  const coasters: Record<string, string> = {};
  const players = data.players.map((p) => {
    if (!p.coasterPhoto) return p;
    if (!p.left) setOwn(coasters, p.id, p.coasterPhoto);
    const { coasterPhoto: _photo, ...rest } = p;
    return rest;
  });
  if (!data.seatClaims) return { room: { ...data, players }, coasters };
  const seatClaims: NonNullable<RoomData['seatClaims']> = {};
  for (const [seatId, claim] of Object.entries(data.seatClaims)) {
    const { coasterPhoto, ...previous } = claim.previous;
    if (coasterPhoto) setOwn(coasters, `${CLAIM_PHOTO_PREFIX}${seatId}`, coasterPhoto);
    setOwn(seatClaims, seatId, { ...claim, previous });
  }
  return { room: { ...data, players, seatClaims }, coasters };
}

export function hydrateRoomFromStorage(
  room: RoomData,
  coasters: Record<string, string> | undefined,
): RoomData {
  if (!coasters) return room;
  const photoFor = (key: string): string | undefined => (Object.hasOwn(coasters, key) ? coasters[key] : undefined);
  const players = room.players.map((p) => {
    const photo = p.left ? undefined : photoFor(p.id);
    if (!photo) return p;
    return { ...p, coasterPhoto: photo };
  });
  if (!room.seatClaims) return { ...room, players };
  const seatClaims: NonNullable<RoomData['seatClaims']> = {};
  for (const [seatId, claim] of Object.entries(room.seatClaims)) {
    const photo = photoFor(`${CLAIM_PHOTO_PREFIX}${seatId}`);
    setOwn(seatClaims, seatId, photo ? { ...claim, previous: { ...claim.previous, coasterPhoto: photo } } : claim);
  }
  return { ...room, players, seatClaims };
}

export function changedCoasters(
  before: Record<string, string>,
  after: Record<string, string>,
): Record<string, string> {
  const changed: Record<string, string> = {};
  for (const [id, photo] of Object.entries(after)) {
    if (!Object.hasOwn(before, id) || before[id] !== photo) setOwn(changed, id, photo);
  }
  return changed;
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

export const RECOVERY_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
export const NEW_RECOVERY_PATTERN = /^HEX-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$/;
export const LEGACY_RECOVERY_PATTERN = /^HEX-[2-9A-HJ-NP-Z]{4}$/;

export function makeRecoveryCode(nextByte?: () => number): string {
  return `HEX-${randomCode(RECOVERY_ALPHABET, 4, nextByte)}-${randomCode(RECOVERY_ALPHABET, 4, nextByte)}`;
}

export function normalizeRecoveryCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toUpperCase().replace(/\s+/g, '');
  const withoutPrefix = cleaned.startsWith('HEX-') ? cleaned.slice(4) : cleaned.startsWith('HEX') ? cleaned.slice(3) : cleaned;
  const core = withoutPrefix.replace(/-/g, '');
  if (/^[2-9A-HJ-NP-Z]{8}$/.test(core)) return `HEX-${core.slice(0, 4)}-${core.slice(4, 8)}`;
  if (/^[2-9A-HJ-NP-Z]{4}$/.test(core)) return `HEX-${core}`;
  return null;
}

export async function readBoundedJsonBody(
  request: Request,
  maxBytes = 4096,
  allowEmpty = false,
): Promise<{ ok: true; body: Record<string, unknown> } | { ok: false; status: 400 | 413; error: string }> {
  const lenHeader = Number(request.headers.get('Content-Length') ?? '');
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    return { ok: false, status: 413, error: 'Payload too large' };
  }
  const rawText = await request.text();
  if (enc.encode(rawText).byteLength > maxBytes) {
    return { ok: false, status: 413, error: 'Payload too large' };
  }
  if (!rawText.trim()) {
    return allowEmpty ? { ok: true, body: {} } : { ok: false, status: 400, error: 'Invalid JSON' };
  }
  try {
    const parsed = JSON.parse(rawText);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, status: 400, error: 'Invalid JSON' };
    }
    return { ok: true, body: parsed as Record<string, unknown> };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON' };
  }
}

const MAX_IP_BUCKETS = 2048;
const ipBuckets = new Map<string, RateBucket>();

type IpScope = 'write' | 'claim' | 'roomLookup' | 'roomSocket' | 'admin';

const IP_LIMITS: Record<IpScope, { capacity: number; refillPerSec: number }> = {
  write: { capacity: 40, refillPerSec: 2 },
  claim: { capacity: 10, refillPerSec: 0.25 },
  roomLookup: { capacity: 20, refillPerSec: 0.5 },
  roomSocket: { capacity: 20, refillPerSec: 0.5 },
  admin: { capacity: 5, refillPerSec: 1 / 12 },
};

function ipBucketKey(request: Request, scope: IpScope): string {
  return `${scope}:${request.headers.get('CF-Connecting-IP')?.trim() || 'local'}`;
}

export function allowIpRequest(request: Request, scope: IpScope, now = Date.now()): boolean {
  const key = ipBucketKey(request, scope);
  const { capacity, refillPerSec } = IP_LIMITS[scope];
  let bucket = ipBuckets.get(key);
  if (!bucket) {
    if (ipBuckets.size >= MAX_IP_BUCKETS) {
      const oldest = ipBuckets.keys().next().value;
      if (oldest !== undefined) ipBuckets.delete(oldest);
    }
    bucket = createRateBucket(capacity, now);
    ipBuckets.set(key, bucket);
  }
  return consumeRateToken(bucket, capacity, refillPerSec, now);
}

export function refundIpRequest(request: Request, scope: IpScope): void {
  const bucket = ipBuckets.get(ipBucketKey(request, scope));
  if (bucket) bucket.tokens = Math.min(IP_LIMITS[scope].capacity, bucket.tokens + 1);
}

export function resetWorkerRateLimits(): void {
  ipBuckets.clear();
}

export interface PlayerRecord {
  playerId: string;
  displayName: string;
  recoveryCode: string;
  legacyRecoveryCode?: string;
  badges?: Record<string, number>;
  createdAt: number;
  updatedAt: number;
}

export interface PlayerKvStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<unknown>;
}

export async function allocateRecoveryCode(kv: PlayerKvStore, nextByte?: () => number): Promise<string | null> {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = makeRecoveryCode(nextByte);
    const existing = await kv.get(`code:${candidate}`);
    if (!existing) return candidate;
  }
  return null;
}

export async function upgradeLegacyRecordIfNeeded(
  record: PlayerRecord,
  kv: PlayerKvStore,
  now = Date.now(),
  nextByte?: () => number,
): Promise<PlayerRecord> {
  if (!LEGACY_RECOVERY_PATTERN.test(record.recoveryCode)) return record;
  const newCode = await allocateRecoveryCode(kv, nextByte);
  if (!newCode) return record;
  const upgraded: PlayerRecord = {
    ...record,
    legacyRecoveryCode: record.recoveryCode,
    recoveryCode: newCode,
    updatedAt: now,
  };
  await Promise.all([
    kv.put(`code:${newCode}`, record.playerId),
    kv.put(`player:${record.playerId}`, JSON.stringify(upgraded)),
  ]);
  return upgraded;
}

export type LogMeta = Record<string, string | number | boolean>;

export function logEvent(event: string, data?: LogMeta): void {
  console.log(JSON.stringify({ event, ...(data ?? {}) }));
}



