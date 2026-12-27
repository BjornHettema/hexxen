import type { Action, BadgeId } from '@hexxen/engine';

export type BadgeMap = Partial<Record<BadgeId, number>>;

export type DiceStyle = 'standard' | 'casino' | 'stone';
export type PipStyle = 'pips' | 'numbers';
export type CoasterShape = 'circle' | 'roundedSquare';
export type Lang = 'nl' | 'en';
export type Quality = 'high' | 'low' | 'off';
export type TableShape = 'round' | 'rect';
export type Direction = 'cw' | 'ccw';

export interface Profile {
  id: string;
  name: string;
  color: string;
  diceStyle: DiceStyle;
  pipStyle: PipStyle;
  coasterId?: string;
  coasterShape?: CoasterShape;
  coasterPhoto?: string;
  badges?: BadgeMap;
  createdAt: number;
}

export interface TableConfig {
  id: string;
  name: string;
  shape: TableShape;
  diameter: number;
  length: number;
  width: number;
  seats: Record<string, number>;
  direction: Direction;
  decalId?: string;
  location?: string;
  updatedAt: number;
}

export interface ScoreboardSettings {
  visible: boolean;
  scores: boolean;
  witch: boolean;
  sips: boolean;
  throws: boolean;
}

export interface Settings {
  lang: Lang;
  quality: Quality;
  scoreboard: ScoreboardSettings;
  sipCounter: boolean;
  waterEvery: 0 | 3 | 5 | 10;
  sound: boolean;
  haptics: boolean;
  wakeLock: boolean;
  selectMode: 'keep' | 'reroll';
  pushAlerts: boolean;
  seenWhatsNewVersion?: string;
  hideWhatsNew?: boolean;
}

export interface HistoryPlayer {
  id: string;
  name: string;
  color: string;
  profileId?: string;
}

export interface PlayerSummary extends HistoryPlayer {
  sips: number;
  lowest: number;
  witch: number;
  twentyOnes: number;
  cowards: number;
}

export interface HistoryEntry {
  id: string;
  startedAt: number;
  endedAt: number;
  mode: 'local' | 'online';
  rounds: number;
  location?: string;
  players: PlayerSummary[];
  actions: Action[];
}

export interface GameRecord {
  id: string;
  startedAt: number;
  updatedAt?: number;
  profileIds: string[];
  table: TableConfig;
  location?: string;
  actions: Action[];
}

export interface LastSetup {
  profileIds: string[];
  tableId: string | null;
}
