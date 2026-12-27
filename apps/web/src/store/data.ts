import { create } from 'zustand';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import type { LastSetup, Profile, Settings, TableConfig } from '../lib/types.ts';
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
  saveTable: (t: TableConfig) => void;
  deleteTable: (id: string) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setLastSetup: (s: LastSetup) => void;
}

export const useData = create<DataState>((set, get) => ({
  loaded: false,
  profiles: [],
  tables: [],
  settings: DEFAULT_SETTINGS,
  lastSetup: null,

  async load() {
    const [profiles, tables, settings, lastSetup] = await Promise.all([
      idbGet<Profile[]>('profiles'),
      idbGet<TableConfig[]>('tables'),
      idbGet<Settings>('settings'),
      idbGet<LastSetup>('lastSetup'),
    ]);
    const isFresh =
      profiles === undefined &&
      tables === undefined &&
      settings === undefined &&
      lastSetup === undefined;
    const mergedSettings: Settings = {
      ...DEFAULT_SETTINGS,
      ...settings,
      scoreboard: { ...DEFAULT_SETTINGS.scoreboard, ...settings?.scoreboard },
      ...(isFresh ? { seenWhatsNewVersion: WHATS_NEW_VERSION } : {}),
    };
    if (isFresh) void idbSet('settings', mergedSettings);
    set({
      loaded: true,
      profiles: profiles ?? [],
      tables: tables ?? [],
      settings: mergedSettings,
      lastSetup: lastSetup ?? null,
    });
  },

  saveProfile(p) {
    const profiles = [...get().profiles.filter((x) => x.id !== p.id), p].sort((a, b) => a.createdAt - b.createdAt);
    set({ profiles });
    void idbSet('profiles', profiles);
  },

  deleteProfile(id) {
    const profiles = get().profiles.filter((x) => x.id !== id);
    set({ profiles });
    void idbSet('profiles', profiles);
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
