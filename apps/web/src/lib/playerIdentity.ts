import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';
import { isBadgeId, type BadgeId } from '@hexxen/engine';
import type { BadgeMap } from './types.ts';

export interface PlayerIdentity {
  playerId: string;
  recoveryCode: string | null;
  displayName: string;
  badges?: BadgeMap;
  synced: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ClaimError = 'INVALID_CODE' | 'NOT_FOUND' | 'OFFLINE';

export type ClaimResult =
  | { ok: true; identity: PlayerIdentity }
  | { ok: false; error: ClaimError };

const STORAGE_KEY = 'playerIdentity';
const REGISTER_TIMEOUT_MS = 5000;

let cachedIdentity: PlayerIdentity | null = null;
let inflightEnsure: Promise<PlayerIdentity> | null = null;

function sanitizeBadgeMap(raw: unknown): BadgeMap {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: BadgeMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!isBadgeId(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
    out[k] = Math.floor(v);
  }
  return out;
}

function mergeBadgeMap(a?: BadgeMap, b?: BadgeMap): BadgeMap {
  const out: BadgeMap = {};
  for (const src of [a, b]) {
    if (!src) continue;
    for (const [k, v] of Object.entries(src)) {
      if (!isBadgeId(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
      const id = k as BadgeId;
      const ts = Math.floor(v);
      const prev = out[id];
      if (prev === undefined || (ts > 0 && (prev === 0 || ts < prev))) out[id] = ts;
    }
  }
  return out;
}

function makeLocalId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

async function readStored(): Promise<PlayerIdentity | null> {
  if (cachedIdentity) return cachedIdentity;
  try {
    const stored = await idbGet<PlayerIdentity>(STORAGE_KEY);
    if (stored && typeof stored.playerId === 'string' && stored.playerId.length > 0) {
      cachedIdentity = stored;
      return stored;
    }
  } catch {
    return null;
  }
  return null;
}

async function writeStored(identity: PlayerIdentity): Promise<void> {
  cachedIdentity = identity;
  try {
    await idbSet(STORAGE_KEY, identity);
  } catch {
    return;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  if (typeof AbortController === 'undefined') return fetch(url, init);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REGISTER_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function registerRemote(displayName: string, badges?: BadgeMap): Promise<PlayerIdentity | null> {
  if (typeof fetch !== 'function') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const cleanBadges = sanitizeBadgeMap(badges);
    const res = await fetchWithTimeout('/api/players/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        displayName,
        ...(Object.keys(cleanBadges).length > 0 ? { badges: cleanBadges } : {}),
      }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<PlayerIdentity>;
    if (typeof data.playerId !== 'string' || data.playerId.length === 0) return null;
    const now = Date.now();
    const merged = mergeBadgeMap(cleanBadges, sanitizeBadgeMap(data.badges));
    return {
      playerId: data.playerId,
      recoveryCode: typeof data.recoveryCode === 'string' ? data.recoveryCode : null,
      displayName: typeof data.displayName === 'string' ? data.displayName : displayName,
      ...(Object.keys(merged).length > 0 ? { badges: merged } : {}),
      synced: true,
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : now,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : now,
    };
  } catch {
    return null;
  }
}

export function getCachedPlayerId(): string | null {
  return cachedIdentity?.playerId ?? null;
}

export async function getPlayerIdentity(): Promise<PlayerIdentity | null> {
  return readStored();
}

export async function ensurePlayerIdentity(displayName = ''): Promise<PlayerIdentity> {
  const existing = await readStored();
  if (existing?.synced) {
    if (existing.recoveryCode && /^HEX-[2-9A-HJ-NP-Z]{4}$/.test(existing.recoveryCode)) {
      await syncPlayerBadges(existing.badges ?? {});
      return (await readStored()) ?? existing;
    }
    return existing;
  }
  if (inflightEnsure) return inflightEnsure;

  const task = (async (): Promise<PlayerIdentity> => {
    const cleanName = displayName.trim().slice(0, 32);
    const remote = await registerRemote(cleanName, existing?.badges);
    if (remote) {
      await writeStored(remote);
      return remote;
    }
    if (existing) return existing;
    const now = Date.now();
    const local: PlayerIdentity = {
      playerId: makeLocalId(),
      recoveryCode: null,
      displayName: cleanName,
      synced: false,
      createdAt: now,
      updatedAt: now,
    };
    await writeStored(local);
    return local;
  })();

  inflightEnsure = task;
  try {
    return await task;
  } finally {
    if (inflightEnsure === task) inflightEnsure = null;
  }
}

export async function claimPlayerIdentity(code: string): Promise<ClaimResult> {
  const trimmed = code.trim();
  if (!trimmed) return { ok: false, error: 'INVALID_CODE' };
  if (typeof fetch !== 'function') return { ok: false, error: 'OFFLINE' };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, error: 'OFFLINE' };
  try {
    const res = await fetchWithTimeout('/api/players/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: trimmed }),
    });
    if (res.status === 400) return { ok: false, error: 'INVALID_CODE' };
    if (res.status === 404) return { ok: false, error: 'NOT_FOUND' };
    if (!res.ok) return { ok: false, error: 'OFFLINE' };
    const data = (await res.json()) as Partial<PlayerIdentity>;
    if (typeof data.playerId !== 'string' || data.playerId.length === 0) {
      return { ok: false, error: 'OFFLINE' };
    }
    const now = Date.now();
    const badges = sanitizeBadgeMap(data.badges);
    const identity: PlayerIdentity = {
      playerId: data.playerId,
      recoveryCode: typeof data.recoveryCode === 'string' ? data.recoveryCode : trimmed.toUpperCase(),
      displayName: typeof data.displayName === 'string' ? data.displayName : '',
      ...(Object.keys(badges).length > 0 ? { badges } : {}),
      synced: true,
      createdAt: typeof data.createdAt === 'number' ? data.createdAt : now,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : now,
    };
    await writeStored(identity);
    return { ok: true, identity };
  } catch {
    return { ok: false, error: 'OFFLINE' };
  }
}

export async function syncPlayerBadges(badges: BadgeMap): Promise<BadgeMap | null> {
  const existing = await readStored();
  if (!existing) return null;
  const localMerged = mergeBadgeMap(existing.badges, sanitizeBadgeMap(badges));
  const localChanged = JSON.stringify(localMerged) !== JSON.stringify(existing.badges ?? {});
  if (localChanged) {
    await writeStored({
      ...existing,
      ...(Object.keys(localMerged).length > 0 ? { badges: localMerged } : {}),
      updatedAt: Date.now(),
    });
  }
  if (!existing.synced || !existing.recoveryCode) return localMerged;
  if (typeof fetch !== 'function') return localMerged;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return localMerged;
  try {
    const res = await fetchWithTimeout('/api/players/badges', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        playerId: existing.playerId,
        recoveryCode: existing.recoveryCode,
        badges: localMerged,
      }),
    });
    if (!res.ok) return localMerged;
    const data = (await res.json()) as { recoveryCode?: unknown; badges?: unknown; updatedAt?: unknown };
    const remoteMerged = mergeBadgeMap(localMerged, sanitizeBadgeMap(data.badges));
    const nextCode = typeof data.recoveryCode === 'string' && data.recoveryCode.length > 0
      ? data.recoveryCode
      : existing.recoveryCode;
    await writeStored({
      ...existing,
      recoveryCode: nextCode,
      ...(Object.keys(remoteMerged).length > 0 ? { badges: remoteMerged } : {}),
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : Date.now(),
    });
    return remoteMerged;
  } catch {
    return localMerged;
  }
}

export async function clearPlayerIdentity(): Promise<void> {
  cachedIdentity = null;
  inflightEnsure = null;
  try {
    await idbDel(STORAGE_KEY);
  } catch {
    return;
  }
}
