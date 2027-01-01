import { create } from 'zustand';
import type { TableConfig } from '../lib/types.ts';
import { runViewTransition } from '../lib/topLayer.ts';
import { useOnline } from './online.ts';

export type Screen =
  | 'home'
  | 'profiles'
  | 'game'
  | 'settings'
  | 'rules'
  | 'lobby'
  | 'onlineGame'
  | 'play'
  | 'history'
  | 'tutorial';

export type NavDirection = 'forward' | 'backward' | 'none';

export interface NavHistoryState {
  hexxenNav: true;
  idx: number;
  screen: Screen;
  historyId: string | null;
  sheetDepth: number;
}

interface TrailEntry {
  screen: Screen;
  historyId: string | null;
}

interface SheetEntry {
  id: string;
  onClose: () => void;
}

export function screenDepth(screen: Screen, historyId: string | null): number {
  switch (screen) {
    case 'home':
      return 0;
    case 'play':
    case 'profiles':
    case 'rules':
    case 'settings':
      return 1;
    case 'history':
      return historyId === null ? 1 : 2;
    case 'tutorial':
      return 2;
    case 'lobby':
      return 3;
    case 'game':
    case 'onlineGame':
      return 4;
  }
}

export function inferDirection(
  fromScreen: Screen,
  fromHistoryId: string | null,
  toScreen: Screen,
  toHistoryId: string | null,
): 'forward' | 'backward' {
  const fromDepth = screenDepth(fromScreen, fromHistoryId);
  const toDepth = screenDepth(toScreen, toHistoryId);
  return toDepth < fromDepth ? 'backward' : 'forward';
}

let historyTrail: TrailEntry[] = [{ screen: 'home', historyId: null }];
let currentIdx = 0;
let sheetStack: SheetEntry[] = [];
const closedByPopstate = new Set<string>();
let pendingSheetBacks = 0;
let sheetBackFlushScheduled = false;
let ignorePopCount = 0;
let pendingNavAfterSheetPop: (() => void) | null = null;
let pendingTargetScreen: Screen | null = null;
let backGuard: (() => boolean) | null = null;
let listenedWindow: Window | null = null;

export function getPendingScreen(): Screen {
  return pendingTargetScreen ?? useApp.getState().screen;
}

function scrollTop(): void {
  if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
    window.scrollTo(0, 0);
  }
}

function makeNavState(idx: number, screen: Screen, historyId: string | null, sheetDepth: number): NavHistoryState {
  return { hexxenNav: true, idx, screen, historyId, sheetDepth };
}

function pushNavState(entry: NavHistoryState): void {
  if (typeof history !== 'undefined') {
    history.pushState(entry, '');
  }
}

function replaceNavState(entry: NavHistoryState): void {
  if (typeof history !== 'undefined') {
    history.replaceState(entry, '');
  }
}

function consumeSheets(): number {
  const total = sheetStack.length + pendingSheetBacks;
  sheetStack = [];
  pendingSheetBacks = 0;
  return total;
}

function onPopState(event: PopStateEvent): void {
  if (pendingNavAfterSheetPop) {
    const fn = pendingNavAfterSheetPop;
    pendingNavAfterSheetPop = null;
    fn();
    return;
  }
  if (ignorePopCount > 0) {
    ignorePopCount -= 1;
    return;
  }
  if (sheetStack.length > 0) {
    const top = sheetStack.pop()!;
    closedByPopstate.add(top.id);
    top.onClose();
    return;
  }
  const cur = useApp.getState();
  if (cur.screen === 'game' || cur.screen === 'onlineGame') {
    pushNavState(makeNavState(currentIdx, cur.screen, null, 0));
    return;
  }
  if (backGuard && backGuard()) {
    pushNavState(makeNavState(currentIdx, cur.screen, null, 0));
    return;
  }
  const raw = event.state as Partial<NavHistoryState> | null;
  const target: { screen: Screen; historyId: string | null; idx: number } =
    raw?.hexxenNav && typeof raw.idx === 'number' && raw.screen
      ? { screen: raw.screen, historyId: raw.historyId ?? null, idx: Math.max(0, raw.idx) }
      : { screen: 'home', historyId: null, idx: 0 };
  currentIdx = target.idx;
  historyTrail = historyTrail.slice(0, target.idx + 1);
  if (historyTrail.length === 0) {
    historyTrail = [{ screen: target.screen, historyId: target.historyId }];
  }
  if (cur.screen === 'lobby' && (target.screen === 'home' || target.screen === 'play')) {
    useOnline.getState().leave();
  }
  pendingTargetScreen = target.screen;
  runViewTransition('backward', () => {
    pendingTargetScreen = null;
    useApp.setState({
      screen: target.screen,
      historyId: target.historyId,
      historyFresh: false,
      ...(target.screen === 'home' ? { returnTo: 'home' as Screen } : {}),
    });
    scrollTop();
  });
}

export function initNavigation(): void {
  if (typeof window === 'undefined') return;
  if (listenedWindow === window) return;
  if (listenedWindow) {
    listenedWindow.removeEventListener('popstate', onPopState);
  }
  historyTrail = [{ screen: 'home', historyId: null }];
  currentIdx = 0;
  sheetStack = [];
  closedByPopstate.clear();
  pendingSheetBacks = 0;
  sheetBackFlushScheduled = false;
  ignorePopCount = 0;
  pendingNavAfterSheetPop = null;
  pendingTargetScreen = null;
  backGuard = null;
  replaceNavState(makeNavState(0, 'home', null, 0));
  window.addEventListener('popstate', onPopState);
  listenedWindow = window;
}

export function resetNavigation(): void {
  if (listenedWindow) {
    listenedWindow.removeEventListener('popstate', onPopState);
    listenedWindow = null;
  }
  historyTrail = [{ screen: 'home', historyId: null }];
  currentIdx = 0;
  sheetStack = [];
  closedByPopstate.clear();
  pendingSheetBacks = 0;
  sheetBackFlushScheduled = false;
  ignorePopCount = 0;
  pendingNavAfterSheetPop = null;
  pendingTargetScreen = null;
  backGuard = null;
  useApp.setState({
    screen: 'home',
    returnTo: 'home',
    draftPlayers: [],
    draftTable: null,
    inviteCode: null,
    inviteKey: null,
    historyId: null,
    historyFresh: false,
  });
}

export function setBackGuard(fn: (() => boolean) | null): void {
  backGuard = fn;
}

export function registerSheet(id: string, onClose: () => void): void {
  closedByPopstate.delete(id);
  const existing = sheetStack.findIndex((s) => s.id === id);
  if (existing !== -1) {
    sheetStack[existing] = { id, onClose };
    return;
  }
  sheetStack.push({ id, onClose });
  const { screen, historyId } = useApp.getState();
  pushNavState(makeNavState(currentIdx, screen, historyId, sheetStack.length));
}

export function unregisterSheet(id: string): void {
  if (closedByPopstate.delete(id)) return;
  const idx = sheetStack.findIndex((s) => s.id === id);
  if (idx === -1) return;
  sheetStack.splice(idx, 1);
  pendingSheetBacks += 1;
  if (!sheetBackFlushScheduled) {
    sheetBackFlushScheduled = true;
    queueMicrotask(() => {
      sheetBackFlushScheduled = false;
      if (pendingSheetBacks <= 0) return;
      const count = pendingSheetBacks;
      pendingSheetBacks = 0;
      if (typeof history !== 'undefined') {
        ignorePopCount += 1;
        history.go(-count);
      }
    });
  }
}

export function getSheetDepth(): number {
  return sheetStack.length;
}

export function getHistoryTrail(): readonly TrailEntry[] {
  return historyTrail;
}

interface AppState {
  screen: Screen;
  returnTo: Screen;
  draftPlayers: string[];
  draftTable: TableConfig | null;
  inviteCode: string | null;
  inviteKey: string | null;
  historyId: string | null;
  historyFresh: boolean;
  go: (screen: Screen, dir?: NavDirection) => void;
  open: (screen: 'rules' | 'settings' | 'profiles' | 'tutorial') => void;
  back: () => void;
  setDraftPlayers: (ids: string[]) => void;
  setDraftTable: (t: TableConfig | null) => void;
  setInviteCode: (code: string | null, key?: string | null) => void;
  setHistoryId: (id: string | null) => void;
  showHistory: (id: string | null, fresh?: boolean) => void;
}

export const useApp = create<AppState>((set, get) => ({
  screen: 'home',
  returnTo: 'home',
  draftPlayers: [],
  draftTable: null,
  inviteCode: null,
  inviteKey: null,
  historyId: null,
  historyFresh: false,

  go: (screen, dir) => {
    const cur = get();
    const direction: NavDirection = dir ?? inferDirection(cur.screen, cur.historyId, screen, null);
    const totalSheets = consumeSheets();

    if (screen === 'home') {
      const rewind = currentIdx + totalSheets;
      historyTrail = [{ screen: 'home', historyId: null }];
      currentIdx = 0;
      if (typeof history !== 'undefined' && rewind > 0) {
        ignorePopCount += 1;
        history.go(-rewind);
      }
      pendingTargetScreen = 'home';
      runViewTransition(direction, () => {
        pendingTargetScreen = null;
        set({ screen: 'home', historyId: null, historyFresh: false, returnTo: 'home' });
        scrollTop();
      });
      return;
    }

    if (direction === 'backward') {
      let targetIdx = -1;
      for (let i = currentIdx - 1; i >= 0; i -= 1) {
        const entry = historyTrail[i];
        if (entry && entry.screen === screen && entry.historyId === null) {
          targetIdx = i;
          break;
        }
      }
      if (targetIdx !== -1) {
        const delta = targetIdx - currentIdx - totalSheets;
        currentIdx = targetIdx;
        historyTrail = historyTrail.slice(0, targetIdx + 1);
        if (typeof history !== 'undefined' && delta !== 0) {
          ignorePopCount += 1;
          history.go(delta);
        }
        pendingTargetScreen = screen;
        runViewTransition('backward', () => {
          pendingTargetScreen = null;
          set({ screen, historyId: null, historyFresh: false });
          scrollTop();
        });
        return;
      }
      historyTrail[currentIdx] = { screen, historyId: null };
      const commitReplace = () => replaceNavState(makeNavState(currentIdx, screen, null, 0));
      if (totalSheets > 0 && typeof history !== 'undefined') {
        pendingNavAfterSheetPop = commitReplace;
        history.go(-totalSheets);
      } else {
        commitReplace();
      }
      pendingTargetScreen = screen;
      runViewTransition('backward', () => {
        pendingTargetScreen = null;
        set({ screen, historyId: null, historyFresh: false });
        scrollTop();
      });
      return;
    }

    const isReplaceToOnlineGame = screen === 'onlineGame' && (cur.screen === 'lobby' || cur.screen === 'game' || cur.screen === 'play');
    if (isReplaceToOnlineGame) {
      historyTrail = [...historyTrail.slice(0, currentIdx), { screen, historyId: null }];
      const commitReplace = () => replaceNavState(makeNavState(currentIdx, screen, null, 0));
      if (totalSheets > 0 && typeof history !== 'undefined') {
        pendingNavAfterSheetPop = commitReplace;
        history.go(-totalSheets);
      } else {
        commitReplace();
      }
      pendingTargetScreen = screen;
      runViewTransition(direction, () => {
        pendingTargetScreen = null;
        set({ screen, historyId: null, historyFresh: false });
        scrollTop();
      });
      return;
    }

    if (cur.screen === screen && cur.historyId === null && totalSheets === 0) {
      return;
    }

    const nextIdx = currentIdx + 1;
    currentIdx = nextIdx;
    historyTrail = [...historyTrail.slice(0, nextIdx), { screen, historyId: null }];
    const commitPush = () => pushNavState(makeNavState(nextIdx, screen, null, 0));
    if (totalSheets > 0 && typeof history !== 'undefined') {
      pendingNavAfterSheetPop = commitPush;
      history.go(-totalSheets);
    } else {
      commitPush();
    }
    pendingTargetScreen = screen;
    runViewTransition(direction, () => {
      pendingTargetScreen = null;
      set({ screen, historyId: null, historyFresh: false });
      scrollTop();
    });
  },

  open: (screen) => {
    const cur = get();
    if (cur.screen === screen) return;
    const totalSheets = consumeSheets();
    const nextIdx = currentIdx + 1;
    currentIdx = nextIdx;
    historyTrail = [...historyTrail.slice(0, nextIdx), { screen, historyId: null }];
    const commitPush = () => pushNavState(makeNavState(nextIdx, screen, null, 0));
    if (totalSheets > 0 && typeof history !== 'undefined') {
      pendingNavAfterSheetPop = commitPush;
      history.go(-totalSheets);
    } else {
      commitPush();
    }
    pendingTargetScreen = screen;
    runViewTransition('forward', () => {
      pendingTargetScreen = null;
      set({ returnTo: cur.screen, screen, historyId: null, historyFresh: false });
      scrollTop();
    });
  },

  back: () => {
    const state = typeof history !== 'undefined' ? (history.state as Partial<NavHistoryState> | null) : null;
    if (state?.hexxenNav && typeof state.idx === 'number' && state.idx > 0) {
      history.back();
      return;
    }
    get().go(get().returnTo, 'backward');
  },

  setDraftPlayers: (draftPlayers) => set({ draftPlayers }),
  setDraftTable: (draftTable) => set({ draftTable }),
  setInviteCode: (inviteCode, inviteKey = null) => set({ inviteCode, inviteKey: inviteCode ? inviteKey : null }),

  setHistoryId: (historyId) => {
    const totalSheets = consumeSheets();
    if (historyId !== null) {
      const nextIdx = currentIdx + 1;
      currentIdx = nextIdx;
      historyTrail = [...historyTrail.slice(0, nextIdx), { screen: 'history', historyId }];
      const commitPush = () => pushNavState(makeNavState(nextIdx, 'history', historyId, 0));
      if (totalSheets > 0 && typeof history !== 'undefined') {
        pendingNavAfterSheetPop = commitPush;
        history.go(-totalSheets);
      } else {
        commitPush();
      }
      pendingTargetScreen = 'history';
      runViewTransition('forward', () => {
        pendingTargetScreen = null;
        set({ historyId, historyFresh: false });
        scrollTop();
      });
      return;
    }

    let targetIdx = -1;
    for (let i = currentIdx - 1; i >= 0; i -= 1) {
      const entry = historyTrail[i];
      if (entry && entry.screen === 'history' && entry.historyId === null) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx !== -1) {
      const delta = targetIdx - currentIdx - totalSheets;
      currentIdx = targetIdx;
      historyTrail = historyTrail.slice(0, targetIdx + 1);
      if (typeof history !== 'undefined' && delta !== 0) {
        ignorePopCount += 1;
        history.go(delta);
      }
      pendingTargetScreen = 'history';
      runViewTransition('backward', () => {
        pendingTargetScreen = null;
        set({ historyId: null, historyFresh: false });
        scrollTop();
      });
      return;
    }
    historyTrail[currentIdx] = { screen: 'history', historyId: null };
    const commitReplace = () => replaceNavState(makeNavState(currentIdx, 'history', null, 0));
    if (totalSheets > 0 && typeof history !== 'undefined') {
      pendingNavAfterSheetPop = commitReplace;
      history.go(-totalSheets);
    } else {
      commitReplace();
    }
    pendingTargetScreen = 'history';
    runViewTransition('backward', () => {
      pendingTargetScreen = null;
      set({ historyId: null, historyFresh: false });
      scrollTop();
    });
  },

  showHistory: (historyId, fresh = false) => {
    const totalRewind = currentIdx + consumeSheets();
    if (historyId !== null) {
      historyTrail = [
        { screen: 'home', historyId: null },
        { screen: 'history', historyId: null },
        { screen: 'history', historyId },
      ];
      currentIdx = 2;
    } else {
      historyTrail = [
        { screen: 'home', historyId: null },
        { screen: 'history', historyId: null },
      ];
      currentIdx = 1;
    }
    const pushEntries = () => {
      pushNavState(makeNavState(1, 'history', null, 0));
      if (historyId !== null) {
        pushNavState(makeNavState(2, 'history', historyId, 0));
      }
    };
    if (typeof history !== 'undefined') {
      if (totalRewind > 0) {
        pendingNavAfterSheetPop = pushEntries;
        history.go(-totalRewind);
      } else {
        pushEntries();
      }
    }
    pendingTargetScreen = 'history';
    runViewTransition('forward', () => {
      pendingTargetScreen = null;
      set({ historyId, historyFresh: fresh, screen: 'history' });
      scrollTop();
    });
  },
}));
