import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import i18nSource from '../src/i18n/index.ts?raw';
import { translate, type Key } from '../src/i18n/index.ts';
import {
  getHistoryTrail,
  getPendingScreen,
  getSheetDepth,
  inferDirection,
  initNavigation,
  registerSheet,
  resetNavigation,
  screenDepth,
  setBackGuard,
  unregisterSheet,
  useApp,
  type NavHistoryState,
  type Screen,
} from '../src/store/app.ts';
import { useOnline } from '../src/store/online.ts';

interface FakeBrowser {
  entries: unknown[];
  index: number;
  pushCalls: unknown[];
  replaceCalls: unknown[];
  goCalls: number[];
  outOfBoundsBacks: number;
  scrollCalls: Array<[number, number]>;
  popListeners: Set<(event: PopStateEvent) => void>;
}

function installFakeBrowser(): FakeBrowser {
  const state: FakeBrowser = {
    entries: [null],
    index: 0,
    pushCalls: [],
    replaceCalls: [],
    goCalls: [],
    outOfBoundsBacks: 0,
    scrollCalls: [],
    popListeners: new Set(),
  };

  const dispatchPopState = (entry: unknown) => {
    const event = { state: entry } as PopStateEvent;
    for (const listener of [...state.popListeners]) {
      listener(event);
    }
  };

  const fakeHistory = {
    get state() {
      return state.entries[state.index] ?? null;
    },
    get length() {
      return state.entries.length;
    },
    pushState(data: unknown) {
      state.entries.splice(state.index + 1);
      state.entries.push(data);
      state.index = state.entries.length - 1;
      state.pushCalls.push(data);
    },
    replaceState(data: unknown) {
      state.entries[state.index] = data;
      state.replaceCalls.push(data);
    },
    back() {
      this.go(-1);
    },
    go(delta = 0) {
      state.goCalls.push(delta);
      if (delta === 0) return;
      const next = state.index + delta;
      if (next < 0) {
        state.outOfBoundsBacks += 1;
        return;
      }
      if (next >= state.entries.length) return;
      state.index = next;
      dispatchPopState(state.entries[state.index]);
    },
  };

  const fakeWindow = {
    addEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      if (type === 'popstate' && typeof listener === 'function') {
        state.popListeners.add(listener as (event: PopStateEvent) => void);
      }
    },
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject) {
      if (type === 'popstate' && typeof listener === 'function') {
        state.popListeners.delete(listener as (event: PopStateEvent) => void);
      }
    },
    scrollTo(x: number, y: number) {
      state.scrollCalls.push([x, y]);
    },
  };

  vi.stubGlobal('history', fakeHistory);
  vi.stubGlobal('window', fakeWindow);
  vi.stubGlobal('document', {});
  return state;
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => {
    queueMicrotask(() => resolve());
  });
}

function extractDicts(source: string): { nl: Record<string, string>; en: Record<string, string> } {
  const nlStart = source.indexOf('const nl = {');
  const nlEnd = source.indexOf('} as const;', nlStart);
  const enStart = source.indexOf('const en: Record<Key, string> = {');
  const enEnd = source.indexOf('const dicts:', enStart);
  if (nlStart === -1 || nlEnd === -1 || enStart === -1 || enEnd === -1) {
    throw new Error('Could not locate i18n dictionaries');
  }
  const nlBody = source.slice(nlStart + 'const nl = '.length, nlEnd + 1);
  const enRaw = source.slice(enStart + 'const en: Record<Key, string> = '.length, enEnd).trim();
  const enBody = enRaw.endsWith(';') ? enRaw.slice(0, -1) : enRaw;
  const nl = (new Function(`return (${nlBody});`) as () => Record<string, string>)();
  const en = (new Function(`return (${enBody});`) as () => Record<string, string>)();
  return { nl, en };
}

describe('navigation and sheet stack', () => {
  let browser: FakeBrowser;

  beforeEach(() => {
    browser = installFakeBrowser();
    vi.spyOn(useOnline.getState(), 'leave').mockImplementation(() => {});
  });

  afterEach(() => {
    resetNavigation();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('computes screenDepth and infers forward vs backward direction across all screens', () => {
    const depthCases: Array<[Screen, string | null, number]> = [
      ['home', null, 0],
      ['play', null, 1],
      ['profiles', null, 1],
      ['rules', null, 1],
      ['settings', null, 1],
      ['history', null, 1],
      ['tutorial', null, 2],
      ['history', 'g-1', 2],
      ['lobby', null, 3],
      ['game', null, 4],
      ['onlineGame', null, 4],
    ];
    for (const [screen, historyId, expected] of depthCases) {
      expect(screenDepth(screen, historyId)).toBe(expected);
    }

    const directionCases: Array<[Screen, string | null, Screen, string | null, 'forward' | 'backward']> = [
      ['home', null, 'play', null, 'forward'],
      ['play', null, 'tutorial', null, 'forward'],
      ['tutorial', null, 'lobby', null, 'forward'],
      ['lobby', null, 'game', null, 'forward'],
      ['history', null, 'history', 'g-1', 'forward'],
      ['history', 'g-1', 'history', null, 'backward'],
      ['lobby', null, 'tutorial', null, 'backward'],
      ['tutorial', null, 'play', null, 'backward'],
      ['play', null, 'home', null, 'backward'],
      ['onlineGame', null, 'home', null, 'backward'],
      ['play', null, 'profiles', null, 'forward'],
    ];
    for (const [fromScreen, fromId, toScreen, toId, expected] of directionCases) {
      expect(inferDirection(fromScreen, fromId, toScreen, toId)).toBe(expected);
    }
  });

  it('initNavigation seeds base home history entry and registers popstate idempotently', () => {
    initNavigation();
    expect(browser.entries).toEqual([
      { hexxenNav: true, idx: 0, screen: 'home', historyId: null, sheetDepth: 0 },
    ]);
    expect(browser.popListeners.size).toBe(1);
    expect(getHistoryTrail()).toEqual([{ screen: 'home', historyId: null }]);

    useApp.getState().go('play');
    const countAfterGo = browser.entries.length;
    initNavigation();
    expect(browser.popListeners.size).toBe(1);
    expect(browser.entries).toHaveLength(countAfterGo);
    expect(useApp.getState().screen).toBe('play');
  });

  it('keeps home at idx 0 underneath deep-linked play or lobby screens and returns home on Back', () => {
    initNavigation();
    useApp.getState().go('play', 'none');

    expect(useApp.getState().screen).toBe('play');
    expect(browser.entries).toEqual([
      { hexxenNav: true, idx: 0, screen: 'home', historyId: null, sheetDepth: 0 },
      { hexxenNav: true, idx: 1, screen: 'play', historyId: null, sheetDepth: 0 },
    ]);

    history.back();
    expect(useApp.getState().screen).toBe('home');
    expect((history.state as NavHistoryState).idx).toBe(0);
    expect(browser.outOfBoundsBacks).toBe(0);

    resetNavigation();
    browser = installFakeBrowser();
    initNavigation();
    useApp.getState().go('lobby', 'none');
    expect(useApp.getState().screen).toBe('lobby');
    expect(browser.index).toBe(1);

    history.back();
    expect(useApp.getState().screen).toBe('home');
    expect(useOnline.getState().leave).toHaveBeenCalledTimes(1);
  });

  it('rewinds backward to existing ancestors via history.go instead of pushing duplicates', () => {
    initNavigation();
    const app = useApp.getState();
    app.go('play');
    app.go('tutorial');
    app.go('lobby');

    expect(browser.entries).toHaveLength(4);
    expect(browser.index).toBe(3);

    const pushesBeforeBack = browser.pushCalls.length;
    app.go('tutorial');
    expect(useApp.getState().screen).toBe('tutorial');
    expect(browser.index).toBe(2);
    expect(browser.goCalls.at(-1)).toBe(-1);
    expect(browser.pushCalls).toHaveLength(pushesBeforeBack);
    expect(getHistoryTrail()).toEqual([
      { screen: 'home', historyId: null },
      { screen: 'play', historyId: null },
      { screen: 'tutorial', historyId: null },
    ]);

    app.go('play');
    expect(useApp.getState().screen).toBe('play');
    expect(browser.index).toBe(1);
    expect(browser.goCalls.at(-1)).toBe(-1);
    expect(browser.pushCalls).toHaveLength(pushesBeforeBack);
  });

  it('replaces lobby or play entry when entering onlineGame and handles cold backward replace fallback', () => {
    initNavigation();
    const app = useApp.getState();
    app.go('play', 'none');
    app.go('lobby');
    expect(browser.index).toBe(2);

    const pushesBeforeGame = browser.pushCalls.length;
    app.go('onlineGame');
    expect(useApp.getState().screen).toBe('onlineGame');
    expect(browser.pushCalls).toHaveLength(pushesBeforeGame);
    expect(browser.entries[browser.index]).toEqual({
      hexxenNav: true,
      idx: 2,
      screen: 'onlineGame',
      historyId: null,
      sheetDepth: 0,
    });

    resetNavigation();
    browser = installFakeBrowser();
    initNavigation();
    useApp.getState().go('play');
    const playIdx = browser.index;
    const pushesBeforeDirectOnline = browser.pushCalls.length;
    useApp.getState().go('onlineGame');
    expect(useApp.getState().screen).toBe('onlineGame');
    expect(browser.pushCalls).toHaveLength(pushesBeforeDirectOnline);
    expect(browser.entries[browser.index]).toEqual({
      hexxenNav: true,
      idx: playIdx,
      screen: 'onlineGame',
      historyId: null,
      sheetDepth: 0,
    });

    resetNavigation();
    browser = installFakeBrowser();
    initNavigation();
    useApp.getState().go('play');
    useApp.getState().go('game');
    const gameIdx = browser.index;
    const pushesBeforePromote = browser.pushCalls.length;
    useApp.getState().go('onlineGame');
    expect(useApp.getState().screen).toBe('onlineGame');
    expect(browser.pushCalls).toHaveLength(pushesBeforePromote);
    expect(browser.entries[browser.index]).toEqual({
      hexxenNav: true,
      idx: gameIdx,
      screen: 'onlineGame',
      historyId: null,
      sheetDepth: 0,
    });

    resetNavigation();
    browser = installFakeBrowser();
    initNavigation();
    vi.mocked(useOnline.getState().leave).mockClear();
    useApp.getState().go('play');
    useApp.getState().go('lobby');
    history.back();
    expect(useApp.getState().screen).toBe('play');
    expect(useOnline.getState().leave).toHaveBeenCalledTimes(1);

    resetNavigation();
    browser = installFakeBrowser();
    initNavigation();
    useApp.getState().go('lobby', 'none');
    expect(browser.index).toBe(1);
    useApp.getState().go('play', 'backward');
    expect(useApp.getState().screen).toBe('play');
    expect(browser.entries[1]).toEqual({
      hexxenNav: true,
      idx: 1,
      screen: 'play',
      historyId: null,
      sheetDepth: 0,
    });
  });

  it('rewinds stale game, lobby, and sheet entries on quit to home and showHistory', () => {
    initNavigation();
    const app = useApp.getState();
    app.go('play');
    app.go('game');
    registerSheet('game-menu', () => {});
    expect(browser.index).toBe(3);
    expect(getSheetDepth()).toBe(1);

    app.go('home');
    expect(useApp.getState().screen).toBe('home');
    expect(getSheetDepth()).toBe(0);
    expect(browser.index).toBe(0);
    expect((history.state as NavHistoryState).screen).toBe('home');
    expect(getHistoryTrail()).toEqual([{ screen: 'home', historyId: null }]);

    history.back();
    expect(useApp.getState().screen).toBe('home');
    expect(browser.outOfBoundsBacks).toBe(1);

    for (const sourceScreen of ['game', 'onlineGame', 'lobby'] as const) {
      resetNavigation();
      browser = installFakeBrowser();
      initNavigation();
      useApp.getState().go('play', 'none');
      useApp.getState().go(sourceScreen, 'forward');
      registerSheet('end-sheet', () => {});

      useApp.getState().showHistory('game-99', true);
      expect(useApp.getState().screen).toBe('history');
      expect(useApp.getState().historyId).toBe('game-99');
      expect(useApp.getState().historyFresh).toBe(true);
      expect(getSheetDepth()).toBe(0);
      expect(browser.entries).toEqual([
        { hexxenNav: true, idx: 0, screen: 'home', historyId: null, sheetDepth: 0 },
        { hexxenNav: true, idx: 1, screen: 'history', historyId: null, sheetDepth: 0 },
        { hexxenNav: true, idx: 2, screen: 'history', historyId: 'game-99', sheetDepth: 0 },
      ]);

      history.back();
      expect(useApp.getState().screen).toBe('history');
      expect(useApp.getState().historyId).toBeNull();
      expect(useApp.getState().historyFresh).toBe(false);

      history.back();
      expect(useApp.getState().screen).toBe('home');

      history.back();
      expect(useApp.getState().screen).toBe('home');
      expect(browser.outOfBoundsBacks).toBe(1);
    }
  });

  it('orders sheet stack LIFO on popstate, keeps screen unchanged, and guards unregisterSheet after go(home)', async () => {
    initNavigation();
    useApp.getState().go('profiles');
    const closed: string[] = [];

    registerSheet('menu', () => closed.push('menu'));
    registerSheet('feedback', () => closed.push('feedback'));
    expect(getSheetDepth()).toBe(2);
    expect((history.state as NavHistoryState).sheetDepth).toBe(2);

    history.back();
    expect(closed).toEqual(['feedback']);
    expect(getSheetDepth()).toBe(1);
    expect(useApp.getState().screen).toBe('profiles');

    const goCountAfterPop = browser.goCalls.length;
    unregisterSheet('feedback');
    await flushMicrotasks();
    expect(browser.goCalls).toHaveLength(goCountAfterPop);

    history.back();
    expect(closed).toEqual(['feedback', 'menu']);
    expect(getSheetDepth()).toBe(0);
    expect(useApp.getState().screen).toBe('profiles');

    registerSheet('edit-profile', () => {});
    expect(getSheetDepth()).toBe(1);
    expect(browser.index).toBe(2);
    unregisterSheet('edit-profile');
    expect(getSheetDepth()).toBe(0);
    await flushMicrotasks();
    expect(browser.index).toBe(1);
    expect(useApp.getState().screen).toBe('profiles');

    registerSheet('menu-a', () => {});
    registerSheet('confirm-quit', () => {});
    useApp.getState().go('home');
    expect(getSheetDepth()).toBe(0);
    expect(browser.index).toBe(0);
    const goCountAtHome = browser.goCalls.length;

    unregisterSheet('confirm-quit');
    unregisterSheet('menu-a');
    await flushMicrotasks();
    expect(browser.goCalls).toHaveLength(goCountAtHome);
    expect(browser.index).toBe(0);
    expect(useApp.getState().screen).toBe('home');
  });

  it('blocks Back on active game and onlineGame when no sheet is open, restoring the guard entry', () => {
    for (const activeScreen of ['game', 'onlineGame'] as const) {
      resetNavigation();
      browser = installFakeBrowser();
      initNavigation();
      useApp.getState().go('play');
      useApp.getState().go(activeScreen, 'forward');
      const gameIdx = browser.index;

      let sheetClosed = false;
      registerSheet('game-menu', () => {
        sheetClosed = true;
      });
      history.back();
      expect(sheetClosed).toBe(true);
      expect(getSheetDepth()).toBe(0);
      expect(useApp.getState().screen).toBe(activeScreen);

      const pushesBeforeGuard = browser.pushCalls.length;
      history.back();
      expect(useApp.getState().screen).toBe(activeScreen);
      expect(browser.pushCalls).toHaveLength(pushesBeforeGuard + 1);
      expect(browser.index).toBe(gameIdx);
      expect(history.state).toEqual({
        hexxenNav: true,
        idx: gameIdx,
        screen: activeScreen,
        historyId: null,
        sheetDepth: 0,
      });

      history.back();
      expect(useApp.getState().screen).toBe(activeScreen);
      expect(browser.index).toBe(gameIdx);
    }
  });

  it('runs joined Lobby backGuard on popstate and restores lobby entry above confirm sheet', () => {
    initNavigation();
    useApp.getState().go('play');
    useApp.getState().go('lobby');
    const lobbyIdx = browser.index;
    let confirmOpened = 0;
    let confirmClosed = 0;

    setBackGuard(() => {
      confirmOpened += 1;
      return true;
    });

    history.back();
    expect(confirmOpened).toBe(1);
    expect(useApp.getState().screen).toBe('lobby');
    expect(browser.index).toBe(lobbyIdx);
    expect(history.state).toEqual({
      hexxenNav: true,
      idx: lobbyIdx,
      screen: 'lobby',
      historyId: null,
      sheetDepth: 0,
    });
    expect(useOnline.getState().leave).not.toHaveBeenCalled();

    registerSheet('confirm-leave', () => {
      confirmClosed += 1;
    });
    expect((history.state as NavHistoryState).sheetDepth).toBe(1);

    history.back();
    expect(confirmClosed).toBe(1);
    expect(useApp.getState().screen).toBe('lobby');
    expect(getSheetDepth()).toBe(0);

    setBackGuard(null);
    history.back();
    expect(useApp.getState().screen).toBe('play');
    expect(useOnline.getState().leave).toHaveBeenCalledTimes(1);
  });

  it('go(play) rewinds synchronously from lobby and onlineGame even with active backGuard and open sheet', () => {
    initNavigation();
    const app = useApp.getState();
    app.go('play');
    app.go('lobby');
    setBackGuard(() => true);
    registerSheet('leave-confirm', () => undefined);

    app.go('play');
    expect(useApp.getState().screen).toBe('play');
    expect(getHistoryTrail()).toEqual([
      { screen: 'home', historyId: null },
      { screen: 'play', historyId: null },
    ]);

    app.go('lobby');
    app.go('onlineGame');
    app.go('play');
    expect(useApp.getState().screen).toBe('play');
  });

  it('reports pendingTargetScreen=history synchronously while startViewTransition update is deferred', () => {
    initNavigation();
    const win = window as unknown as {
      CSS?: { supports: (query: string) => boolean };
      matchMedia?: (query: string) => { matches: boolean };
    };
    win.CSS = { supports: () => true };
    win.matchMedia = () => ({ matches: false });
    let pendingUpdate: (() => void) | null = null;
    vi.stubGlobal('document', {
      startViewTransition(arg: { update: () => void }) {
        pendingUpdate = arg.update;
        return { ready: Promise.resolve(), finished: Promise.resolve() };
      },
    });

    useApp.getState().go('onlineGame', 'none');
    expect(useApp.getState().screen).toBe('onlineGame');
    expect(getPendingScreen()).toBe('onlineGame');

    useApp.getState().showHistory('online-ABCD-1', true);
    useOnline.getState().leave();
    expect(getPendingScreen()).toBe('history');
    expect(pendingUpdate).not.toBeNull();
    pendingUpdate!();
    expect(useApp.getState().screen).toBe('history');
    expect(useApp.getState().historyId).toBe('online-ABCD-1');
    expect(getPendingScreen()).toBe('history');
  });

  it('keeps nl and en i18n dictionaries in complete key parity with non-empty values', () => {
    const { nl, en } = extractDicts(i18nSource);
    const nlKeys = Object.keys(nl).sort();
    const enKeys = Object.keys(en).sort();

    expect(nlKeys).toEqual(enKeys);
    expect(nlKeys.length).toBeGreaterThan(0);

    for (const key of nlKeys) {
      expect(nl[key]?.trim().length).toBeGreaterThan(0);
      expect(en[key]?.trim().length).toBeGreaterThan(0);
      expect(translate('nl', key as Key).trim().length).toBeGreaterThan(0);
      expect(translate('en', key as Key).trim().length).toBeGreaterThan(0);
    }

    const requiredNewKeys: Key[] = [
      'game.undoShort',
      'game.quitTitle',
      'menu.managePlayers',
      'menu.roomGroup',
      'menu.appGroup',
      'profiles.deleteTitle',
      'online.kickTitle',
      'online.kickAction',
      'online.leaveTitle',
      'online.endTitle',
      'online.invitePhones',
      'online.claimSeat',
      'menu.tableGroup',
      'common.loading',
    ];
    for (const key of requiredNewKeys) {
      expect(nlKeys).toContain(key);
      expect(enKeys).toContain(key);
    }
  });
});
