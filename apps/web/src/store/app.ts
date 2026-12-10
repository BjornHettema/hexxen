import { create } from 'zustand';
import type { TableConfig } from '../lib/types.ts';

export type Screen = 'home' | 'profiles' | 'setupPlayers' | 'setupTable' | 'game' | 'settings' | 'rules' | 'online' | 'lobby' | 'onlineGame' | 'play';

interface AppState {
  screen: Screen;

  returnTo: Screen;
  draftPlayers: string[];
  draftTable: TableConfig | null;
  pendingCode: string | null;
  go: (screen: Screen) => void;
  open: (screen: 'rules' | 'settings' | 'profiles') => void;
  back: () => void;
  setDraftPlayers: (ids: string[]) => void;
  setDraftTable: (t: TableConfig | null) => void;
  setPendingCode: (code: string | null) => void;
}

export const useApp = create<AppState>((set, get) => ({
  screen: 'home',
  returnTo: 'home',
  draftPlayers: [],
  draftTable: null,
  pendingCode: null,
  go: (screen) => set({ screen }),
  open: (screen) => set({ returnTo: get().screen, screen }),
  back: () => set({ screen: get().returnTo, returnTo: 'home' }),
  setDraftPlayers: (draftPlayers) => set({ draftPlayers }),
  setDraftTable: (draftTable) => set({ draftTable }),
  setPendingCode: (pendingCode) => set({ pendingCode }),
}));
