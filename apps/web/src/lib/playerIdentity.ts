import { del as idbDel, get as idbGet, set as idbSet } from 'idb-keyval';

export interface PlayerIdentity {
  playerId: string;
  recoveryCode: string | null;
  displayName: string;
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

async function registerRemote(displayName: string): Promise<PlayerIdentity | null> {
  if (typeof fetch !== 'function') return null;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const res = await fetchWithTimeout('/api/players/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ displayName }),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as Partial<PlayerIdentity>;
    if (typeof data.playerId !== 'string' || data.playerId.length === 0) return null;
    const now = Date.now();
    return {
      playerId: data.playerId,
      recoveryCode: typeof data.recoveryCode === 'string' ? data.recoveryCode : null,
      displayName: typeof data.displayName === 'string' ? data.displayName : displayName,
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
  if (existing?.synced) return existing;
  if (inflightEnsure) return inflightEnsure;

  const task = (async (): Promise<PlayerIdentity> => {
    const cleanName = displayName.trim().slice(0, 32);
    const remote = await registerRemote(cleanName);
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
    const identity: PlayerIdentity = {
      playerId: data.playerId,
      recoveryCode: typeof data.recoveryCode === 'string' ? data.recoveryCode : trimmed.toUpperCase(),
      displayName: typeof data.displayName === 'string' ? data.displayName : '',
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

export async function clearPlayerIdentity(): Promise<void> {
  cachedIdentity = null;
  inflightEnsure = null;
  try {
    await idbDel(STORAGE_KEY);
  } catch {
    return;
  }
}
