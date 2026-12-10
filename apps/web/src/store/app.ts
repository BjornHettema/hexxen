import { create } from 'zustand';
import type { TableConfig } from '../lib/types.ts';

export type Screen = 'home' | 'profiles' | 'setupPlayers' | 'setupTable' | 'game' | 'settings' | 'rules' | 'online' | 'lobby' | 'onlineGame' | 'play' | 'history';

interface AppState {
  screen: Screen;

  returnTo: Screen;
  draftPlayers: string[];
  draftTable: TableConfig | null;
  pendingCode: string | null;
  autoJoin: boolean;
  historyId: string | null;
  historyFresh: boolean;
  go: (screen: Screen) => void;
  open: (screen: 'rules' | 'settings' | 'profiles') => void;
  back: () => void;
  setDraftPlayers: (ids: string[]) => void;
  setDraftTable: (t: TableConfig | null) => void;
  setPendingCode: (code: string | null, autoJoin?: boolean) => void;
  setHistoryId: (id: string | null) => void;
  showHistory: (id: string | null, fresh?: boolean) => void;
}

export const useApp = create<AppState>((set, get) => ({
  screen: 'home',
  returnTo: 'home',
  draftPlayers: [],
  draftTable: null,
  pendingCode: null,
  autoJoin: false,
  historyId: null,
  historyFresh: false,
  go: (screen) => set({ screen }),
  open: (screen) => set({ returnTo: get().screen, screen }),
  back: () => set({ screen: get().returnTo, returnTo: 'home' }),
  setDraftPlayers: (draftPlayers) => set({ draftPlayers }),
  setDraftTable: (draftTable) => set({ draftTable }),
  setPendingCode: (pendingCode, autoJoin = false) => set({ pendingCode, autoJoin }),
  setHistoryId: (historyId) => set({ historyId, historyFresh: false }),
  showHistory: (historyId, fresh = false) => set({ historyId, historyFresh: fresh, screen: 'history' }),
}));
