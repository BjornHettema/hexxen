import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { isBadgeId, type BadgeId } from '@hexxen/engine';
import type { BadgeMap, LastSetup, Profile, Settings, TableConfig } from '../lib/types.ts';
import { WHATS_NEW_VERSION } from '../content/whatsNew.ts';

function browserLang(): Settings['lang'] {
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('nl') ? 'nl' : 'en';
}

export const DEFAULT_SETTINGS: Settings = {
  lang: browserLang(),
  quality: 'high',
  scoreboard: { visible: true, scores: true, witch: true, sips: true, throws: true },
  sipCounter: true,
  sound: true,
  haptics: true,
  wakeLock: true,
  waterEvery: 5,
  selectMode: 'keep',
  pushAlerts: false,
};

export const PLAYER_COLORS = [
  '#d9a441',
  '#c4473a',
  '#4f8fd6',
  '#5bb37a',
  '#8f5bd6',
  '#e07b39',
  '#3fb6b0',
  '#d65b9a',
  '#9cc43c',
  '#e8e1d3',
  '#6d7a8a',
  '#f2dc5d',
];

interface DataState {
  loaded: boolean;
  profiles: Profile[];
  tables: TableConfig[];
  settings: Settings;
  lastSetup: LastSetup | null;
  load: () => Promise<void>;
  saveProfile: (p: Profile) => void;
  deleteProfile: (id: string) => void;
  mergeProfileBadges: (profileId: string, badges: BadgeMap) => BadgeId[];
  saveTable: (t: TableConfig) => void;
  deleteTable: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setLastSetup: (s: LastSetup) => void;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function sanitizeBadgeMap(raw: unknown): BadgeMap | undefined {
  if (!isPlainObject(raw)) return undefined;
  const out: BadgeMap = {};
  let hasAny = false;
  for (const [k, v] of Object.entries(raw)) {
    if (!isBadgeId(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
    out[k] = Math.floor(v);
    hasAny = true;
  }
  return hasAny ? out : undefined;
}

function sanitizeProfile(raw: unknown, idx: number): Profile | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) return null;
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) return null;
  const color =
    typeof raw.color === 'string' && raw.color.length > 0
      ? raw.color
      : PLAYER_COLORS[idx % PLAYER_COLORS.length]!;
  const diceStyle: Profile['diceStyle'] =
    raw.diceStyle === 'standard' || raw.diceStyle === 'casino' || raw.diceStyle === 'stone'
      ? raw.diceStyle
      : 'standard';
  const pipStyle: Profile['pipStyle'] =
    raw.pipStyle === 'pips' || raw.pipStyle === 'numbers' ? raw.pipStyle : 'pips';
  const createdAt =
    typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) ? raw.createdAt : 0;
  const coasterId = typeof raw.coasterId === 'string' && raw.coasterId.length > 0 ? raw.coasterId : undefined;
  const coasterShape =
    raw.coasterShape === 'circle' || raw.coasterShape === 'roundedSquare' ? raw.coasterShape : undefined;
  const coasterPhoto =
    typeof raw.coasterPhoto === 'string' && raw.coasterPhoto.length > 0 ? raw.coasterPhoto : undefined;
  const badges = sanitizeBadgeMap(raw.badges);
  return {
    id: raw.id,
    name: raw.name,
    color,
    diceStyle,
    pipStyle,
    createdAt,
    ...(coasterId !== undefined ? { coasterId } : {}),
    ...(coasterShape !== undefined ? { coasterShape } : {}),
    ...(coasterPhoto !== undefined ? { coasterPhoto } : {}),
    ...(badges !== undefined ? { badges } : {}),
  };
}

function sanitizeProfiles(raw: unknown): Profile[] {
  if (!Array.isArray(raw)) return [];
  const out: Profile[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const profile = sanitizeProfile(raw[i], i);
    if (!profile || seen.has(profile.id)) continue;
    seen.add(profile.id);
    out.push(profile);
  }
  return out;
}

function sanitizeTable(raw: unknown): TableConfig | null {
  if (!isPlainObject(raw)) return null;
  if (typeof raw.id !== 'string' || raw.id.trim().length === 0) return null;
  if (typeof raw.name !== 'string' || raw.name.trim().length === 0) return null;
  const shape: TableConfig['shape'] = raw.shape === 'round' || raw.shape === 'rect' ? raw.shape : 'round';
  const diameter =
    typeof raw.diameter === 'number' && Number.isFinite(raw.diameter) && raw.diameter > 0 ? raw.diameter : 100;
  const length =
    typeof raw.length === 'number' && Number.isFinite(raw.length) && raw.length > 0 ? raw.length : 160;
  const width =
    typeof raw.width === 'number' && Number.isFinite(raw.width) && raw.width > 0 ? raw.width : 90;
  const direction: TableConfig['direction'] = raw.direction === 'cw' || raw.direction === 'ccw' ? raw.direction : 'cw';
  const seats: Record<string, number> = {};
  if (isPlainObject(raw.seats)) {
    for (const [k, v] of Object.entries(raw.seats)) {
      if (k !== '__proto__' && typeof v === 'number' && Number.isFinite(v)) {
        seats[k] = v;
      }
    }
  }
  const updatedAt =
    typeof raw.updatedAt === 'number' && Number.isFinite(raw.updatedAt) ? raw.updatedAt : 0;
  const decalId = typeof raw.decalId === 'string' && raw.decalId.length > 0 ? raw.decalId : undefined;
  const location = typeof raw.location === 'string' && raw.location.length > 0 ? raw.location : undefined;
  return {
    id: raw.id,
    name: raw.name,
    shape,
    diameter,
    length,
    width,
    seats,
    direction,
    updatedAt,
    ...(decalId !== undefined ? { decalId } : {}),
    ...(location !== undefined ? { location } : {}),
  };
}

function sanitizeTables(raw: unknown): TableConfig[] {
  if (!Array.isArray(raw)) return [];
  const out: TableConfig[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const table = sanitizeTable(item);
    if (!table || seen.has(table.id)) continue;
    seen.add(table.id);
    out.push(table);
  }
  return out;
}

function sanitizeSettings(raw: unknown, isFresh: boolean): Settings {
  const obj = isPlainObject(raw) ? raw : {};
  const lang: Settings['lang'] =
    obj.lang === 'nl' || obj.lang === 'en'
      ? obj.lang
      : obj.lang === undefined
        ? DEFAULT_SETTINGS.lang
        : 'nl';
  const quality: Settings['quality'] =
    obj.quality === 'high' || obj.quality === 'low' || obj.quality === 'off'
      ? obj.quality
      : DEFAULT_SETTINGS.quality;
  const rawScoreboard = isPlainObject(obj.scoreboard) ? obj.scoreboard : {};
  const scoreboard: Settings['scoreboard'] = {
    visible: typeof rawScoreboard.visible === 'boolean' ? rawScoreboard.visible : DEFAULT_SETTINGS.scoreboard.visible,
    scores: typeof rawScoreboard.scores === 'boolean' ? rawScoreboard.scores : DEFAULT_SETTINGS.scoreboard.scores,
    witch: typeof rawScoreboard.witch === 'boolean' ? rawScoreboard.witch : DEFAULT_SETTINGS.scoreboard.witch,
    sips: typeof rawScoreboard.sips === 'boolean' ? rawScoreboard.sips : DEFAULT_SETTINGS.scoreboard.sips,
    throws: typeof rawScoreboard.throws === 'boolean' ? rawScoreboard.throws : DEFAULT_SETTINGS.scoreboard.throws,
  };
  const waterEvery: Settings['waterEvery'] =
    obj.waterEvery === 0 || obj.waterEvery === 3 || obj.waterEvery === 5 || obj.waterEvery === 10
      ? obj.waterEvery
      : DEFAULT_SETTINGS.waterEvery;
  const selectMode: Settings['selectMode'] =
    obj.selectMode === 'keep' || obj.selectMode === 'reroll' ? obj.selectMode : DEFAULT_SETTINGS.selectMode;
  const seenWhatsNewVersion = isFresh
    ? WHATS_NEW_VERSION
    : typeof obj.seenWhatsNewVersion === 'string'
      ? obj.seenWhatsNewVersion
      : undefined;
  const hideWhatsNew = typeof obj.hideWhatsNew === 'boolean' ? obj.hideWhatsNew : undefined;
  return {
    lang,
    quality,
    scoreboard,
    sipCounter: typeof obj.sipCounter === 'boolean' ? obj.sipCounter : DEFAULT_SETTINGS.sipCounter,
    waterEvery,
    sound: typeof obj.sound === 'boolean' ? obj.sound : DEFAULT_SETTINGS.sound,
    haptics: typeof obj.haptics === 'boolean' ? obj.haptics : DEFAULT_SETTINGS.haptics,
    wakeLock: typeof obj.wakeLock === 'boolean' ? obj.wakeLock : DEFAULT_SETTINGS.wakeLock,
    selectMode,
    pushAlerts: typeof obj.pushAlerts === 'boolean' ? obj.pushAlerts : DEFAULT_SETTINGS.pushAlerts,
    ...(seenWhatsNewVersion !== undefined ? { seenWhatsNewVersion } : {}),
    ...(hideWhatsNew !== undefined ? { hideWhatsNew } : {}),
  };
}

function sanitizeLastSetup(raw: unknown): LastSetup | null {
  if (!isPlainObject(raw) || !Array.isArray(raw.profileIds)) return null;
  const profileIds = raw.profileIds.filter((id): id is string => typeof id === 'string' && id.length > 0);
  const tableId = typeof raw.tableId === 'string' && raw.tableId.length > 0 ? raw.tableId : null;
  return { profileIds, tableId };
}

export const useData = create<DataState>((set, get) => ({
  loaded: false,
  profiles: [],
  tables: [],
  settings: DEFAULT_SETTINGS,
  lastSetup: null,

  async load() {
    try {
      const [profiles, tables, settings, lastSetup] = await Promise.all([
        idbGet<unknown>('profiles'),
        idbGet<unknown>('tables'),
        idbGet<unknown>('settings'),
        idbGet<unknown>('lastSetup'),
      ]);
      const isFresh =
        profiles === undefined &&
        tables === undefined &&
        settings === undefined &&
        lastSetup === undefined;
      const mergedSettings = sanitizeSettings(settings, isFresh);
      if (isFresh) void idbSet('settings', mergedSettings);
      set({
        loaded: true,
        profiles: sanitizeProfiles(profiles),
        tables: sanitizeTables(tables),
        settings: mergedSettings,
        lastSetup: sanitizeLastSetup(lastSetup),
      });
    } catch {
      set({
        loaded: true,
        profiles: [],
        tables: [],
        settings: DEFAULT_SETTINGS,
        lastSetup: null,
      });
    }
  },

  saveProfile(p) {
    const existing = get().profiles.find((x) => x.id === p.id);
    const mergedProfile: Profile =
      existing?.badges && !p.badges ? { ...p, badges: existing.badges } : p;
    const profiles = [...get().profiles.filter((x) => x.id !== p.id), mergedProfile].sort((a, b) => a.createdAt - b.createdAt);
    set({ profiles });
    void idbSet('profiles', profiles);
  },

  deleteProfile(id) {
    const profiles = get().profiles.filter((x) => x.id !== id);
    set({ profiles });
    void idbSet('profiles', profiles);
  },

  mergeProfileBadges(profileId, badges) {
    const target = get().profiles.find((p) => p.id === profileId);
    if (!target) return [];
    const current: BadgeMap = { ...(target.badges ?? {}) };
    const added: BadgeId[] = [];
    let changed = false;
    for (const [k, v] of Object.entries(badges)) {
      if (!isBadgeId(k) || typeof v !== 'number' || !Number.isFinite(v) || v < 0) continue;
      const ts = Math.floor(v);
      const prev = current[k];
      if (prev === undefined) {
        current[k] = ts;
        added.push(k);
        changed = true;
      } else if (ts > 0 && (prev === 0 || ts < prev)) {
        current[k] = ts;
        changed = true;
      }
    }
    if (!changed) return [];
    const profiles = get().profiles.map((p) => (p.id === profileId ? { ...p, badges: current } : p));
    set({ profiles });
    void idbSet('profiles', profiles);
    return added;
  },

  saveTable(t) {
    const tables = [t, ...get().tables.filter((x) => x.id !== t.id)];
    set({ tables });
    void idbSet('tables', tables);
  },

  deleteTable(id) {
    const tables = get().tables.filter((x) => x.id !== id);
    set({ tables });
    void idbSet('tables', tables);
  },

  updateSettings(patch) {
    const settings = { ...get().settings, ...patch };
    set({ settings });
    void idbSet('settings', settings);
  },

  setLastSetup(s) {
    set({ lastSetup: s });
    void idbSet('lastSetup', s);
  },
}));
