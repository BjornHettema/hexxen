import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Lang } from '../src/lib/types.ts';

const idbMemory = new Map<string, unknown>();
let idbShouldThrow = false;

vi.mock('idb-keyval', () => ({
  get: async (key: string) => {
    if (idbShouldThrow) throw new Error('IDB blocked');
    return idbMemory.get(key);
  },
  set: async (key: string, val: unknown) => {
    if (idbShouldThrow) throw new Error('IDB blocked');
    idbMemory.set(key, val);
  },
  del: async (key: string) => {
    if (idbShouldThrow) throw new Error('IDB blocked');
    idbMemory.delete(key);
  },
}));

import { DEFAULT_SETTINGS, PLAYER_COLORS, useData } from '../src/store/data.ts';
import { translate } from '../src/i18n/index.ts';

describe('useData.load validation', () => {
  beforeEach(() => {
    idbMemory.clear();
    idbShouldThrow = false;
    useData.setState({
      loaded: false,
      profiles: [],
      tables: [],
      settings: DEFAULT_SETTINGS,
      lastSetup: null,
    });
  });

  it('recovers from corrupt non-array profiles and tables', async () => {
    idbMemory.set('profiles', 'not-an-array');
    idbMemory.set('tables', { broken: true });
    idbMemory.set('settings', { lang: 'nl', quality: 'off', hideWhatsNew: true });

    await useData.getState().load();

    const state = useData.getState();
    expect(state.loaded).toBe(true);
    expect(state.profiles).toEqual([]);
    expect(state.tables).toEqual([]);
    expect(state.settings.lang).toBe('nl');
    expect(state.settings.quality).toBe('off');
    expect(state.settings.hideWhatsNew).toBe(true);
  });

  it('drops malformed profile and table elements while defaulting missing fields', async () => {
    idbMemory.set('profiles', [
      null,
      'str',
      { id: '', name: 'EmptyId' },
      { id: 'no-name' },
      { id: 'p1', name: 'Anna', badges: { 'unlucky-11': 1700000000000, fake: 123, 'lucky-32': -1 } },
      { id: 'p1', name: 'DuplicateAnna' },
    ]);
    idbMemory.set('tables', [
      null,
      123,
      { id: 'missing-name' },
      { id: 't1', name: 'Oak', shape: 'invalid', diameter: -5, seats: { p1: 0.25, bad: 'x' }, direction: 'weird' },
    ]);

    await useData.getState().load();

    const state = useData.getState();
    expect(state.loaded).toBe(true);
    expect(state.profiles).toHaveLength(1);
    expect(state.profiles[0]).toEqual({
      id: 'p1',
      name: 'Anna',
      color: PLAYER_COLORS[4 % PLAYER_COLORS.length],
      diceStyle: 'standard',
      pipStyle: 'pips',
      createdAt: 0,
      badges: { 'unlucky-11': 1700000000000 },
    });
    expect(state.tables).toHaveLength(1);
    expect(state.tables[0]).toEqual({
      id: 't1',
      name: 'Oak',
      shape: 'round',
      diameter: 100,
      length: 160,
      width: 90,
      seats: { p1: 0.25 },
      direction: 'cw',
      updatedAt: 0,
    });
  });

  it('coerces defined invalid settings.lang to nl and guards corrupt scoreboard', async () => {
    idbMemory.set('settings', {
      lang: 'xx-invalid',
      quality: 'ultra',
      scoreboard: 'bad-scoreboard',
      waterEvery: 99,
      selectMode: 'invalid',
      sound: 'yes',
      hideWhatsNew: true,
    });

    await useData.getState().load();

    const { settings } = useData.getState();
    expect(settings.lang).toBe('nl');
    expect(settings.quality).toBe(DEFAULT_SETTINGS.quality);
    expect(settings.scoreboard).toEqual(DEFAULT_SETTINGS.scoreboard);
    expect('0' in settings.scoreboard).toBe(false);
    expect(settings.waterEvery).toBe(DEFAULT_SETTINGS.waterEvery);
    expect(settings.selectMode).toBe(DEFAULT_SETTINGS.selectMode);
    expect(settings.sound).toBe(DEFAULT_SETTINGS.sound);
    expect(settings.hideWhatsNew).toBe(true);
  });

  it('preserves DEFAULT_SETTINGS.lang on fresh load when settings is undefined', async () => {
    await useData.getState().load();

    const state = useData.getState();
    expect(state.loaded).toBe(true);
    expect(state.settings.lang).toBe(DEFAULT_SETTINGS.lang);
    expect(state.settings.seenWhatsNewVersion).toBeTruthy();
  });

  it('preserves DEFAULT_SETTINGS.lang when settings object omits lang', async () => {
    idbMemory.set('settings', { quality: 'low' });

    await useData.getState().load();

    const { settings } = useData.getState();
    expect(settings.lang).toBe(DEFAULT_SETTINGS.lang);
    expect(settings.quality).toBe('low');
  });

  it('sanitizes corrupt lastSetup and non-object settings', async () => {
    idbMemory.set('settings', 'broken-settings');
    idbMemory.set('lastSetup', { profileIds: ['p1', 42, '', null, 'p2'], tableId: 123 });

    await useData.getState().load();

    const state = useData.getState();
    expect(state.loaded).toBe(true);
    expect(state.settings.lang).toBe(DEFAULT_SETTINGS.lang);
    expect(state.lastSetup).toEqual({ profileIds: ['p1', 'p2'], tableId: null });

    idbMemory.set('lastSetup', ['not', 'an', 'object']);
    await useData.getState().load();
    expect(useData.getState().lastSetup).toBeNull();
  });

  it('resolves with loaded true and safe defaults when idbGet rejects', async () => {
    idbShouldThrow = true;

    await useData.getState().load();

    const state = useData.getState();
    expect(state.loaded).toBe(true);
    expect(state.profiles).toEqual([]);
    expect(state.tables).toEqual([]);
    expect(state.settings).toEqual(DEFAULT_SETTINGS);
    expect(state.lastSetup).toBeNull();
  });
});

describe('translate safe language fallback', () => {
  it('falls back to nl for unknown or prototype language keys without throwing', () => {
    const nlPlay = translate('nl', 'home.play');
    expect(translate('xx-invalid' as Lang, 'home.play')).toBe(nlPlay);
    expect(translate('toString' as Lang, 'home.play')).toBe(nlPlay);
    expect(translate('constructor' as Lang, 'home.play')).toBe(nlPlay);
    expect(translate('en', 'home.play')).toBe('Play');
  });
});
