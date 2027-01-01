import { create } from 'zustand';
import { del as idbDel, get as idbGet, set as idbSet, update as idbUpdate } from 'idb-keyval';
import { EngineError, apply, nextRoundStarter, type Action, type GameEvent, type GameState } from '@hexxen/engine';
import {
  ACTION_LIMIT_MESSAGE,
  CODE_PATTERN,
  ROOM_PROTOCOL_VERSION,
  seatOrderOf,
  type ClientMessage,
  type ProfileSpec,
  type RoomErrorCode,
  type RoomSnapshot,
  type ServerMessage,
  type TableLive,
  type TableSpec,
  type ThrowFrame,
} from '@hexxen/room';
import type { Profile } from '../lib/types.ts';
import { getPushSubscription } from '../lib/push.ts';
import { autoRefreshForBuildMismatch } from '../lib/reload.ts';
import { useData } from './data.ts';
import { buildEntry, useHistory } from './history.ts';
import { orderedBadgeIds, reconcileBadgesFromHistory } from './badges.ts';
import {
  applyDelta,
  buildHardSync,
  coasterPhotoOf,
  hostClaimableAt,
  lightRosterEntry,
  missingPhotos,
  pruneSentPhotos,
  reconcileSnapshot,
  reconnectDelayMs,
  rosterPhotos,
  sameValue,
  savedTokens,
  withSavedToken,
  type OutboxEntry,
} from './onlineSync.ts';

export type OnlineStatus = 'idle' | 'connecting' | 'open' | 'reconnecting' | 'closed';

export interface OnlineError {
  code: RoomErrorCode | 'NETWORK' | 'NOT_FOUND';
  message: string;
  takenColors?: string[];
}

export interface PokeState {
  playerId: string;
  until: number;
  seq: number;
  sent: boolean;
}

export interface SeatNotice {
  seatId: string;
  name: string;
  previousName: string;
}

export interface PromoteRoomPayload {
  phase: 'lobby' | 'playing';
  host: { id: string; profile: ProfileSpec };
  guests: Array<{ id: string; profile: ProfileSpec }>;
  table: TableSpec;
  location?: string | undefined;
  actions?: Action[] | undefined;
}

export interface DraftRosterPayload {
  host: { id: string; profile: ProfileSpec } | null;
  guests: Array<{ id: string; profile: ProfileSpec }>;
  table: TableSpec;
  location: string;
}

interface SavedRoom {
  code: string;
  profile: ProfileSpec;
  token?: string;
}

interface OnlineStore {
  clientId: string | null;
  code: string | null;
  profile: ProfileSpec | null;
  status: OnlineStatus;
  joined: boolean;
  isDraft: boolean;
  inviteOpen: boolean;
  snapshot: RoomSnapshot | null;
  actions: Action[];
  pending: Action[];
  outbox: OutboxEntry[];
  state: GameState | null;
  events: GameEvent[];
  lastEvents: GameEvent[];
  missedEvents: GameEvent[];
  seq: number;
  resync: number;
  version: number;
  undos: number;
  quiet: boolean;
  dismissed: string[];
  pokeState: PokeState | null;
  coasterPhotos: Record<string, string>;
  hostClaimAt: number | null;
  seatNotices: SeatNotice[];
  limitHit: boolean;
  error: OnlineError | null;
  init: () => Promise<SavedRoom | null>;
  createRoom: () => Promise<string | null>;
  promoteRoom: (payload: PromoteRoomPayload) => Promise<{ code: string; token: string } | null>;
  openDraftLobby: () => Promise<string | null>;
  syncDraftLobby: (payload: DraftRosterPayload) => void;
  startFromDraftLobby: (payload: DraftRosterPayload, starterId?: string) => Promise<boolean>;
  cancelDraftLobby: () => void;
  setInviteOpen: (open: boolean) => void;
  join: (code: string, profile: ProfileSpec, token?: string, claimSeatId?: string, inviteKey?: string) => void;
  retryColor: (color: string) => void;
  send: (msg: ClientMessage) => void;
  dispatch: (action: Action) => GameEvent[] | null;
  dismiss: (key: string) => void;
  poke: () => void;
  ackEvents: (count: number) => void;
  clearMissed: () => void;
  dismissSeatNotice: (seatId: string) => void;
  undoSeatClaim: (seatId: string) => void;
  claimHost: () => void;
  leave: (sendQuit?: boolean) => void;
  clearError: () => void;
}

const TURN_ACTIONS = new Set<Action['type']>(['throw', 'invalidThrow', 'cockedThrow', 'stop']);

let socket: WebSocket | null = null;
let wanted = false;
let retries = 0;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let connectTimer: ReturnType<typeof setTimeout> | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
let wakeTimer: ReturnType<typeof setTimeout> | null = null;
let lastWakeAt = 0;
let lastSeen = 0;
let visibleAt = 0;
let resyncPending = false;
let seenLoadedFor: string | null = null;
let seenLoad: { code: string; promise: Promise<number | undefined> } | null = null;
let persistedSeenCount = 0;
let sessionToken: string | null = null;
let pendingClaimSeatId: string | null = null;
let pendingInviteKey: string | null = null;
let stashedRoom: SavedRoom | null = null;
let phonePhotos: Record<string, string> = {};
let promotedPhotos: { code: string; photos: Record<string, string> } | null = null;
let sentPhotos = new Map<string, string>();
let draftRoster: DraftRosterPayload | null = null;
let lastDraftRosterJson = '';
let lastDraftTableJson = '';
let lastDraftLocation = '';
let draftReqSeq = 0;
let welcomeWaiters: Array<(ok: boolean) => void> = [];
let playingWaiters: Array<(ok: boolean) => void> = [];
const throwListeners = new Set<(playerId: string, frame: ThrowFrame) => void>();
const tableLiveListeners = new Set<(playerId: string, live: TableLive) => void>();

export function subscribeThrowFrames(cb: (playerId: string, frame: ThrowFrame) => void): () => void {
  throwListeners.add(cb);
  return () => {
    throwListeners.delete(cb);
  };
}

export function sendThrowFrame(frame: ThrowFrame): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'throwFrame', frame }));
}

export function subscribeTableLive(cb: (playerId: string, live: TableLive) => void): () => void {
  tableLiveListeners.add(cb);
  return () => {
    tableLiveListeners.delete(cb);
  };
}

export function sendTableLive(live: TableLive): void {
  if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ t: 'tableLive', live }));
}

const ROOM_EXTRAS: Pick<OnlineStore, 'coasterPhotos' | 'hostClaimAt' | 'seatNotices' | 'limitHit'> = {
  coasterPhotos: {},
  hostClaimAt: null,
  seatNotices: [],
  limitHit: false,
};

const CONNECT_TIMEOUT_MS = 8000;
const PING_EVERY_MS = 15000;
const DEAD_AFTER_MS = 40000;
const WAKE_PROBE_MS = 4000;
const CATCH_UP_MS = 1500;

function catchingUp(): boolean {
  if (typeof document === 'undefined') return false;
  return document.visibilityState !== 'visible' || Date.now() - visibleAt < CATCH_UP_MS;
}

export function profileSpec(p: Profile, profileId?: string): ProfileSpec {
  const cleanId = profileId?.trim();
  const badges = orderedBadgeIds(p.badges);
  return {
    name: p.name,
    color: p.color,
    diceStyle: p.diceStyle,
    pipStyle: p.pipStyle,
    ...(cleanId ? { profileId: cleanId } : {}),
    ...(p.coasterId ? { coasterId: p.coasterId } : {}),
    ...(p.coasterShape ? { coasterShape: p.coasterShape } : {}),
    ...(p.coasterPhoto ? { coasterPhoto: p.coasterPhoto } : {}),
    ...(badges.length > 0 ? { badges } : {}),
  };
}

export function onlineHistoryId(snapshot: RoomSnapshot): string {
  return `online-${snapshot.code}-${snapshot.createdAt}`;
}

function saveFinished(snapshot: RoomSnapshot): void {
  if (snapshot.phase !== 'ended' || snapshot.actions.length === 0) return;
  const id = onlineHistoryId(snapshot);
  if (useHistory.getState().entries.some((e) => e.id === id)) return;
  const players = snapshot.players.map((p) => ({
    id: p.id,
    name: p.name,
    color: p.color,
    ...(p.profileId ? { profileId: p.profileId } : {}),
  }));
  const entry = buildEntry(id, 'online', snapshot.createdAt, players, snapshot.actions, snapshot.location);
  if (entry) {
    useHistory.getState().add(entry);
    void reconcileBadgesFromHistory();
  }
}

export async function recallRoomToken(code: string): Promise<string | undefined> {
  const saved = await idbGet<unknown>('roomTokens').catch(() => undefined);
  return savedTokens(saved).find((x) => x.code === code.toUpperCase())?.token;
}

export function roomLink(code: string, inviteKey?: string | null): string {
  return `${location.origin}/?room=${code}${inviteKey ? `&k=${inviteKey}` : ''}`;
}

function socketUrl(code: string): string {
  return `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/rooms/${code}/ws`;
}

function makeActionId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export const useOnline = create<OnlineStore>((set, get) => {
  const rawSend = (msg: ClientMessage) => {
    if (socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify(msg));
  };

  const requestResync = () => {
    if (resyncPending) return;
    resyncPending = true;
    rawSend({ t: 'resync' });
  };

  const resolveWelcome = (ok: boolean) => {
    const waiters = welcomeWaiters;
    welcomeWaiters = [];
    for (const w of waiters) w(ok);
  };

  const resolvePlaying = (ok: boolean) => {
    const waiters = playingWaiters;
    playingWaiters = [];
    for (const w of waiters) w(ok);
  };

  const sendDraftPayload = (payload: DraftRosterPayload, force = false) => {
    const { clientId } = get();
    if (!clientId || socket?.readyState !== WebSocket.OPEN) return;
    const rosterJson = JSON.stringify({ host: payload.host, guests: payload.guests });
    const tableJson = JSON.stringify(payload.table);
    if (force || rosterJson !== lastDraftRosterJson) {
      lastDraftRosterJson = rosterJson;
      rawSend({
        t: 'syncHostRoster',
        clientId,
        protocol: ROOM_PROTOCOL_VERSION,
        ...(sessionToken ? { token: sessionToken } : {}),
        host: payload.host ? lightRosterEntry(payload.host) : null,
        guests: payload.guests.map(lightRosterEntry),
      });
      phonePhotos = rosterPhotos([...(payload.host ? [payload.host] : []), ...payload.guests]);
      pruneSentPhotos(sentPhotos, phonePhotos);
    }
    if (force || tableJson !== lastDraftTableJson) {
      lastDraftTableJson = tableJson;
      rawSend({ t: 'setTable', table: payload.table });
    }
    if (force || payload.location !== lastDraftLocation) {
      lastDraftLocation = payload.location;
      rawSend({ t: 'setLocation', location: payload.location });
    }
  };

  const uploadMissingPhotos = (snapshot: RoomSnapshot) => {
    pruneSentPhotos(sentPhotos, phonePhotos);
    for (const { playerId, photo, tag } of missingPhotos(snapshot, get().clientId, phonePhotos, sentPhotos)) {
      sentPhotos.set(playerId, tag);
      rawSend({ t: 'setCoasterPhoto', playerId, photo });
    }
  };

  const keepTokenForRejoin = () => {
    const { code } = get();
    const token = sessionToken;
    if (!code || !token) return;
    void idbUpdate('roomTokens', (saved) => withSavedToken(saved, { code, token })).catch(() => undefined);
  };

  const hello = () => {
    const { clientId, profile, isDraft } = get();
    if (!clientId) return;
    if (isDraft || (draftRoster && !profile)) {
      const payload = draftRoster;
      if (payload) {
        sendDraftPayload(payload, true);
      } else {
        lastDraftRosterJson = JSON.stringify({ host: null, guests: [] });
        rawSend({
          t: 'syncHostRoster',
          clientId,
          protocol: ROOM_PROTOCOL_VERSION,
          ...(sessionToken ? { token: sessionToken } : {}),
          host: null,
          guests: [],
        });
      }
      return;
    }
    if (profile) {
      rawSend({
        t: 'hello',
        clientId,
        profile,
        protocol: ROOM_PROTOCOL_VERSION,
        ...(sessionToken ? { token: sessionToken } : {}),
        ...(pendingClaimSeatId ? { claimSeatId: pendingClaimSeatId } : {}),
        ...(pendingInviteKey ? { inviteKey: pendingInviteKey } : {}),
      });
    }
  };

  const hardSync = (snapshot: RoomSnapshot) => {
    const { seq, resync } = get();
    set(buildHardSync(snapshot, seq, resync));
  };

  const reconcile = (snapshot: RoomSnapshot, catchUp = false) => {
    set(reconcileSnapshot(get(), snapshot, catchUp || catchingUp()));
  };

  const persist = (room: SavedRoom | null) => {
    if (room) void idbSet('onlineRoom', room);
    else void idbDel('onlineRoom');
  };

  const clearTimers = () => {
    if (connectTimer) clearTimeout(connectTimer);
    if (heartbeat) clearInterval(heartbeat);
    if (wakeTimer) clearTimeout(wakeTimer);
    connectTimer = null;
    heartbeat = null;
    wakeTimer = null;
  };

  const abandon = (s: WebSocket) => {
    s.onopen = null;
    s.onmessage = null;
    s.onclose = null;
    s.onerror = null;
    try {
      s.close();
    } catch {
      return;
    }
  };

  const stopSocket = (gracefulQuit = false) => {
    wanted = false;
    resyncPending = false;
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = null;
    clearTimers();
    const s = socket;
    socket = null;
    if (!s) return;
    if (gracefulQuit && s.readyState === WebSocket.OPEN) {
      try {
        s.send(JSON.stringify({ t: 'quit' }));
      } catch {
        abandon(s);
        return;
      }
      s.onopen = null;
      s.onmessage = null;
      s.onclose = null;
      s.onerror = null;
      const startedAt = Date.now();
      const closeWhenFlushed = () => {
        if (s.readyState === WebSocket.CLOSED || s.readyState === WebSocket.CLOSING) return;
        if (s.bufferedAmount === 0 || Date.now() - startedAt >= 150) {
          try {
            s.close(1000, 'leave');
          } catch {
            return;
          }
          return;
        }
        setTimeout(closeWhenFlushed, 15);
      };
      setTimeout(closeWhenFlushed, 15);
      return;
    }
    abandon(s);
  };

  const gone = (code: 'NOT_FOUND' | 'ROOM_ENDED') => {
    stopSocket();
    persist(null);
    set({ status: 'closed', error: { code, message: '' } });
  };

  const checkRoom = async () => {
    const code = get().code;
    if (!code) return;
    try {
      const res = await fetch(`/api/rooms/${code}`);
      if (!res.ok && res.status !== 404) return;
      const info = (await res.json()) as { exists: boolean; phase?: string };
      if (get().code !== code || !wanted) return;
      if (!info.exists) gone('NOT_FOUND');
      else if (info.phase === 'ended' && !get().joined) gone('ROOM_ENDED');
    } catch {
      return;
    }
  };

  const scheduleRetry = () => {
    retries += 1;
    set({ status: 'reconnecting' });
    if (!get().joined || retries === 1 || retries % 3 === 0) void checkRoom();
    if (retryTimer) clearTimeout(retryTimer);
    retryTimer = setTimeout(connect, reconnectDelayMs(retries));
  };

  const fail = (s: WebSocket) => {
    if (socket !== s) return;
    socket = null;
    clearTimers();
    abandon(s);
    if (wanted) scheduleRetry();
  };

  const sendVisibility = () => {
    if (typeof document === 'undefined') return;
    rawSend({ t: 'visibility', hidden: document.visibilityState !== 'visible' });
  };

  const syncPushSub = () => {
    const { pushAlerts, lang } = useData.getState().settings;
    if (!pushAlerts) return;
    void getPushSubscription().then((sub) => {
      if (sub) rawSend({ t: 'pushSubscribe', subscription: sub, lang });
    });
  };

  const loadSeenCount = (code: string): Promise<number | undefined> => {
    if (seenLoad?.code === code) return seenLoad.promise;
    const promise = idbGet<number>(`seenEvents:${code}`).then((stored) => {
      if (get().code === code) {
        seenLoadedFor = code;
        if (typeof stored === 'number' && stored > 0) persistedSeenCount = stored;
      }
      return stored;
    });
    seenLoad = { code, promise };
    return promise;
  };

  const checkMissedOnWelcome = (code: string, totalEvents: number, prevCount: number) => {
    const isHidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
    if (get().lastEvents.length > 0) {
      if (isHidden) return;
      if (seenLoadedFor === code) persistedSeenCount = totalEvents;
      void idbSet(`seenEvents:${code}`, totalEvents);
      return;
    }
    if (seenLoadedFor === code && persistedSeenCount > 0 && totalEvents > persistedSeenCount) {
      const missed = get().events.slice(persistedSeenCount);
      if (missed.length > 0) set({ missedEvents: [...get().missedEvents, ...missed] });
      if (!isHidden) {
        persistedSeenCount = totalEvents;
        void idbSet(`seenEvents:${code}`, totalEvents);
      }
      return;
    }
    if (prevCount > 0 && totalEvents > prevCount) {
      const missed = get().events.slice(prevCount);
      if (missed.length > 0) set({ missedEvents: [...get().missedEvents, ...missed] });
      if (!isHidden) void idbSet(`seenEvents:${code}`, totalEvents);
      return;
    }
    if (seenLoadedFor !== code) {
      void loadSeenCount(code).then((stored) => {
        if (get().code !== code) return;
        const latestTotal = get().events.length;
        if (typeof stored === 'number' && stored > 0 && latestTotal > stored) {
          const missed = get().events.slice(stored);
          if (missed.length > 0) set({ missedEvents: [...get().missedEvents, ...missed] });
        }
        if (!isHidden) {
          persistedSeenCount = latestTotal;
          void idbSet(`seenEvents:${code}`, latestTotal);
        }
      });
    }
  };

  const commitDraftIfActive = (snapshot: RoomSnapshot) => {
    const { code, profile, clientId, isDraft } = get();
    if (!code) return;
    const hasRemote = snapshot.players.some((p) => !p.left && p.ownerId !== clientId);
    const shouldCommit = !isDraft || snapshot.phase !== 'lobby' || hasRemote;
    if (!shouldCommit) return;
    if (isDraft) {
      stashedRoom = null;
      set({ isDraft: false });
    }
    const ownPlayer = snapshot.players.find((p) => !p.left && p.ownerId === clientId);
    const ownPhoto = ownPlayer ? coasterPhotoOf(ownPlayer, get().coasterPhotos) : undefined;
    const persistProfile =
      profile ?? (ownPlayer ? { ...ownPlayer, ...(ownPhoto ? { coasterPhoto: ownPhoto } : {}) } : snapshot.players[0]);
    if (persistProfile) {
      persist({ code, profile: persistProfile, ...(sessionToken ? { token: sessionToken } : {}) });
    }
  };

  const flushOutbox = () => {
    const { outbox, snapshot } = get();
    if (outbox.length === 0) return;
    if (snapshot?.phase !== 'playing') {
      set({ pending: [], outbox: [] });
      return;
    }
    if (socket?.readyState !== WebSocket.OPEN) return;
    for (const entry of outbox) {
      rawSend({ t: 'action', action: entry.action, actionId: entry.actionId });
    }
  };

  const onMessage = (msg: ServerMessage) => {
    if (msg.t === 'welcome') {
      resyncPending = false;
      pendingClaimSeatId = null;
      pendingInviteKey = null;
      const { code } = get();
      const prevCount = get().events.length;
      if (msg.token) sessionToken = msg.token;
      set({ joined: true, error: null, snapshot: msg.snapshot, hostClaimAt: hostClaimableAt(msg.snapshot) });
      commitDraftIfActive(msg.snapshot);
      try {
        reconcile(msg.snapshot, true);
      } catch {
        resolveWelcome(false);
        if (autoRefreshForBuildMismatch(code)) return;
        set({ error: { code: 'VERSION_MISMATCH', message: 'App version mismatch' } });
        return;
      }
      flushOutbox();
      if (code) checkMissedOnWelcome(code, get().events.length, prevCount);
      sendVisibility();
      syncPushSub();
      saveFinished(msg.snapshot);
      uploadMissingPhotos(msg.snapshot);
      resolveWelcome(true);
      if (msg.snapshot.phase === 'playing') resolvePlaying(true);
      return;
    }
    if (msg.t === 'snapshot') {
      if (!get().joined) return;
      resyncPending = false;
      set({ snapshot: msg.snapshot, hostClaimAt: hostClaimableAt(msg.snapshot) });
      commitDraftIfActive(msg.snapshot);
      reconcile(msg.snapshot);
      saveFinished(msg.snapshot);
      uploadMissingPhotos(msg.snapshot);
      if (msg.snapshot.phase === 'playing') resolvePlaying(true);
      return;
    }
    if (msg.t === 'delta') {
      if (!get().joined) return;
      const res = applyDelta(get(), msg, catchingUp());
      if (res.kind === 'resync') {
        requestResync();
        return;
      }
      set(res.patch);
      if (res.snapshot) saveFinished(res.snapshot);
      return;
    }
    if (msg.t === 'throwFrame') {
      if (!get().joined) return;
      for (const cb of throwListeners) cb(msg.playerId, msg.frame);
      return;
    }
    if (msg.t === 'tableLive') {
      if (!get().joined) return;
      for (const cb of tableLiveListeners) cb(msg.playerId, msg.live);
      return;
    }
    if (msg.t === 'dismiss') {
      set({ dismissed: [...get().dismissed.slice(-30), msg.key] });
      return;
    }
    if (msg.t === 'presence') {
      const snap = get().snapshot;
      if (get().joined && snap) {
        const { connected, hostOfflineSince, serverNow } = msg;
        set({ snapshot: { ...snap, connected, hostOfflineSince, serverNow }, hostClaimAt: hostClaimableAt(msg) });
      }
      return;
    }
    if (msg.t === 'coasters') {
      set({ coasterPhotos: { ...get().coasterPhotos, ...msg.photos } });
      return;
    }
    if (msg.t === 'seatClaimed') {
      const { seatId, name, previousName } = msg;
      set({ seatNotices: [...get().seatNotices.filter((n) => n.seatId !== seatId), { seatId, name, previousName }] });
      return;
    }
    if (msg.t === 'poked') {
      const prev = get().pokeState;
      set({
        pokeState: {
          playerId: msg.playerId,
          until: msg.cooldownMs > 0 ? Date.now() + msg.cooldownMs : 0,
          seq: (prev?.seq ?? 0) + 1,
          sent: msg.sent,
        },
      });
      return;
    }
    if (msg.t !== 'error') return;
    const error: OnlineError = msg.takenColors
      ? { code: msg.code, message: msg.message, takenColors: msg.takenColors }
      : { code: msg.code, message: msg.message };
    console.warn('[hexxen] server error', msg.code, msg.message);
    if (msg.code === 'VERSION_MISMATCH') {
      if (autoRefreshForBuildMismatch(get().code, pendingInviteKey)) return;
      set({ error });
      stopSocket();
      set({ status: 'closed' });
      return;
    }
    if (msg.code === 'HOST_ACTIVE') return;
    if (msg.code === 'NOT_HOST' && !get().joined) {
      sessionToken = null;
      stopSocket();
      persist(null);
      set({ status: 'closed', error });
      return;
    }
    if (msg.code === 'ENGINE' && msg.message === ACTION_LIMIT_MESSAGE) set({ limitHit: true });
    set({ error });
    if (msg.code === 'KICKED' || msg.code === 'AUTH_FAILED' || (msg.code === 'ROOM_ENDED' && !get().joined)) {
      sessionToken = null;
      stopSocket();
      persist(null);
      set({ status: 'closed' });
      return;
    }
    if (msg.code === 'ENGINE' || msg.code === 'NOT_YOUR_TURN' || msg.code === 'WRONG_PHASE') {
      const snap = get().snapshot;
      if (snap) hardSync(snap);
      if (get().joined) requestResync();
    }
  };

  const connect = () => {
    const code = get().code;
    if (!code || socket) return;
    wanted = true;
    retryTimer = null;
    set({ status: retries > 0 ? 'reconnecting' : 'connecting' });
    const s = new WebSocket(socketUrl(code));
    socket = s;
    sentPhotos = new Map();
    connectTimer = setTimeout(() => {
      if (socket === s && s.readyState !== WebSocket.OPEN) fail(s);
    }, CONNECT_TIMEOUT_MS);
    s.onopen = () => {
      if (socket !== s) return;
      if (connectTimer) clearTimeout(connectTimer);
      connectTimer = null;
      retries = 0;
      lastSeen = Date.now();
      set({ status: 'open' });
      hello();
      heartbeat = setInterval(() => {
        if (socket !== s) return;
        if (Date.now() - lastSeen > DEAD_AFTER_MS) {
          fail(s);
          return;
        }
        try {
          s.send('ping');
        } catch {
          fail(s);
        }
      }, PING_EVERY_MS);
    };
    s.onmessage = (e) => {
      if (socket !== s || typeof e.data !== 'string') return;
      lastSeen = Date.now();
      if (e.data === 'pong') return;
      try {
        onMessage(JSON.parse(e.data) as ServerMessage);
      } catch (err) {
        console.warn('[hexxen] bad server message', err);
      }
    };
    s.onclose = (e) => {
      if (socket !== s) return;
      socket = null;
      resyncPending = false;
      clearTimers();
      if (e.code === 4000) {
        gone('NOT_FOUND');
        return;
      }
      if (e.code === 4001) {
        wanted = false;
        sessionToken = null;
        persist(null);
        set({
          status: 'closed',
          error: get().error ?? { code: 'KICKED', message: 'You were removed from this room' },
        });
        return;
      }
      if (!wanted) {
        set({ status: 'closed' });
        return;
      }
      scheduleRetry();
    };
  };

  if (typeof window !== 'undefined') {
    const wake = () => {
      if (!wanted || document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastWakeAt < 500) return;
      lastWakeAt = now;
      const s = socket;
      if (!s) {
        if (retryTimer) clearTimeout(retryTimer);
        retries = Math.min(retries, 1);
        connect();
        return;
      }
      if (s.readyState === WebSocket.CONNECTING) return;
      if (s.readyState !== WebSocket.OPEN) {
        fail(s);
        return;
      }
      const before = lastSeen;
      try {
        s.send('ping');
      } catch {
        fail(s);
        return;
      }
      if (wakeTimer) clearTimeout(wakeTimer);
      wakeTimer = setTimeout(() => {
        wakeTimer = null;
        if (socket === s && lastSeen === before) fail(s);
      }, WAKE_PROBE_MS);
    };
    visibleAt = document.visibilityState === 'visible' ? 0 : Date.now();
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') visibleAt = Date.now();
      sendVisibility();
      wake();
    });
    window.addEventListener('online', wake);
    window.addEventListener('pageshow', wake);
    window.addEventListener('focus', wake);
  }

  return {
    clientId: null,
    code: null,
    profile: null,
    status: 'idle',
    joined: false,
    isDraft: false,
    inviteOpen: false,
    snapshot: null,
    actions: [],
    pending: [],
    outbox: [],
    state: null,
    events: [],
    lastEvents: [],
    missedEvents: [],
    seq: 0,
    resync: 0,
    version: 0,
    undos: 0,
    quiet: false,
    dismissed: [],
    ...ROOM_EXTRAS,
    pokeState: null,
    error: null,

    async init() {
      let clientId: string | undefined;
      try {
        const storedId = await idbGet<unknown>('clientId');
        if (typeof storedId === 'string' && storedId.length > 0) clientId = storedId;
      } catch {
        clientId = undefined;
      }
      if (!clientId) {
        clientId =
          typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
            ? crypto.randomUUID()
            : `client-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
        try {
          await idbSet('clientId', clientId);
        } catch {
          void 0;
        }
      }
      set({ clientId });
      try {
        const rawSaved = await idbGet<unknown>('onlineRoom');
        if (rawSaved === undefined || rawSaved === null) return null;
        if (
          typeof rawSaved !== 'object' ||
          Array.isArray(rawSaved)
        ) {
          void idbDel('onlineRoom').catch(() => undefined);
          return null;
        }
        const rec = rawSaved as Record<string, unknown>;
        const profile = rec.profile;
        const validCode = typeof rec.code === 'string' && CODE_PATTERN.test(rec.code);
        const validProfile =
          typeof profile === 'object' &&
          profile !== null &&
          !Array.isArray(profile) &&
          typeof (profile as Record<string, unknown>).name === 'string' &&
          ((profile as Record<string, unknown>).name as string).trim().length > 0;
        if (!validCode || !validProfile) {
          void idbDel('onlineRoom').catch(() => undefined);
          return null;
        }
        return rawSaved as SavedRoom;
      } catch {
        return null;
      }
    },

    async createRoom() {
      try {
        const res = await fetch('/api/rooms', { method: 'POST' });
        if (!res.ok) throw new Error(String(res.status));
        const { code } = (await res.json()) as { code: string };
        return code;
      } catch (e) {
        set({ error: { code: 'NETWORK', message: String(e) } });
        return null;
      }
    },

    async promoteRoom(payload) {
      let hostClientId = get().clientId;
      if (!hostClientId) {
        await get().init();
        hostClientId = get().clientId;
      }
      if (!hostClientId) return null;
      try {
        const res = await fetch('/api/rooms/promote', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...payload,
            host: lightRosterEntry(payload.host),
            guests: payload.guests.map(lightRosterEntry),
            hostClientId,
          }),
        });
        if (!res.ok) {
          const errBody = (await res.json().catch(() => ({}))) as { error?: string };
          set({ error: { code: res.status === 400 ? 'BAD_MESSAGE' : 'NETWORK', message: errBody.error ?? String(res.status) } });
          return null;
        }
        const data = (await res.json()) as { code: string; token: string };
        promotedPhotos = { code: data.code, photos: rosterPhotos([payload.host, ...payload.guests]) };
        return data;
      } catch (e) {
        set({ error: { code: 'NETWORK', message: String(e) } });
        return null;
      }
    },

    async openDraftLobby() {
      const mySeq = ++draftReqSeq;
      if (get().isDraft && get().code && get().status !== 'closed') {
        return get().code;
      }
      let hostClientId = get().clientId;
      if (!hostClientId) {
        await get().init();
        hostClientId = get().clientId;
      }
      if (mySeq !== draftReqSeq) return null;
      const cur = get();
      if (!cur.isDraft && cur.code && cur.profile && cur.status !== 'closed') {
        stashedRoom = { code: cur.code, profile: cur.profile, ...(sessionToken ? { token: sessionToken } : {}) };
      } else if (!stashedRoom) {
        const saved = await idbGet<SavedRoom>('onlineRoom').catch(() => undefined);
        if (saved && saved.code && saved.profile) stashedRoom = saved;
      }
      if (mySeq !== draftReqSeq) return null;
      stopSocket(false);
      resolveWelcome(false);
      resolvePlaying(false);
      sessionToken = null;
      pendingClaimSeatId = null;
      pendingInviteKey = null;
      lastDraftRosterJson = '';
      lastDraftTableJson = '';
      lastDraftLocation = '';
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        set({ code: null, isDraft: false, joined: false, snapshot: null, status: 'idle', error: { code: 'NETWORK', message: 'Offline' } });
        return null;
      }
      try {
        const res = await fetch('/api/rooms', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(hostClientId ? { hostClientId } : {}),
        });
        if (!res.ok) throw new Error(String(res.status));
        const { code, token } = (await res.json()) as { code: string; token?: string };
        if (mySeq !== draftReqSeq) return null;
        sessionToken = token ?? null;
        const upper = code.toUpperCase();
        seenLoadedFor = null;
        seenLoad = null;
        persistedSeenCount = 0;
        retries = 0;
        set({
          code: upper,
          profile: draftRoster?.host?.profile ?? null,
          joined: false,
          isDraft: true,
          inviteOpen: false,
          snapshot: null,
          actions: [],
          pending: [],
          outbox: [],
          state: null,
          events: [],
          lastEvents: [],
          missedEvents: [],
          error: null,
          seq: get().seq + 1,
          resync: get().resync + 1,
          version: 0,
          undos: 0,
          quiet: false,
          dismissed: [],
          ...ROOM_EXTRAS,
          pokeState: null,
        });
        connect();
        return upper;
      } catch (e) {
        if (mySeq !== draftReqSeq) return null;
        set({ code: null, isDraft: false, joined: false, snapshot: null, status: 'idle', error: { code: 'NETWORK', message: String(e) } });
        return null;
      }
    },

    syncDraftLobby(payload) {
      draftRoster = payload;
      if (payload.host?.profile) {
        set({ profile: payload.host.profile });
      }
      if (!get().code || socket?.readyState !== WebSocket.OPEN) return;
      sendDraftPayload(payload, false);
    },

    async startFromDraftLobby(payload, starterId) {
      draftRoster = payload;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
      let code = get().code;
      if (!code || (!get().isDraft && get().snapshot?.phase !== 'lobby')) {
        code = await get().openDraftLobby();
      }
      if (!code) return false;
      if (!get().joined || socket?.readyState !== WebSocket.OPEN) {
        const welcomed = await new Promise<boolean>((resolve) => {
          const timer = setTimeout(() => {
            welcomeWaiters = welcomeWaiters.filter((w) => w !== onDone);
            resolve(false);
          }, 2500);
          const onDone = (ok: boolean) => {
            clearTimeout(timer);
            resolve(ok);
          };
          welcomeWaiters.push(onDone);
        });
        if (!welcomed || socket?.readyState !== WebSocket.OPEN) {
          return false;
        }
      }
      const persistProfile = payload.host?.profile ?? get().snapshot?.players.find((p) => !p.left)?.name;
      stashedRoom = null;
      set({ isDraft: false, ...(payload.host?.profile ? { profile: payload.host.profile } : {}) });
      if (persistProfile && typeof persistProfile !== 'string') {
        persist({ code, profile: persistProfile, ...(sessionToken ? { token: sessionToken } : {}) });
      } else {
        const firstPlayer = get().snapshot?.players.find((p) => !p.left);
        if (firstPlayer) {
          persist({ code, profile: firstPlayer, ...(sessionToken ? { token: sessionToken } : {}) });
        }
      }
      sendDraftPayload(payload, true);
      const started = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          playingWaiters = playingWaiters.filter((w) => w !== onDone);
          resolve(false);
        }, 3000);
        const onDone = (ok: boolean) => {
          clearTimeout(timer);
          resolve(ok);
        };
        playingWaiters.push(onDone);
      });
      rawSend({ t: 'start', ...(starterId ? { starterId } : {}) });
      return started;
    },

    cancelDraftLobby() {
      draftReqSeq += 1;
      draftRoster = null;
      lastDraftRosterJson = '';
      lastDraftTableJson = '';
      lastDraftLocation = '';
      const shouldQuit = get().joined && get().isDraft;
      stopSocket(shouldQuit);
      resolveWelcome(false);
      resolvePlaying(false);
      const prev = stashedRoom;
      stashedRoom = null;
      if (prev) {
        get().join(prev.code, prev.profile, prev.token);
        return;
      }
      sessionToken = null;
      pendingClaimSeatId = null;
      pendingInviteKey = null;
      set({
        code: null,
        profile: null,
        joined: false,
        isDraft: false,
        inviteOpen: false,
        snapshot: null,
        actions: [],
        pending: [],
        outbox: [],
        state: null,
        events: [],
        lastEvents: [],
        missedEvents: [],
        status: 'idle',
        error: null,
        seq: get().seq + 1,
        resync: get().resync + 1,
        version: 0,
        undos: 0,
        quiet: false,
        dismissed: [],
        ...ROOM_EXTRAS,
        pokeState: null,
      });
    },

    setInviteOpen(inviteOpen) {
      set({ inviteOpen });
    },

    join(code, profile, token, claimSeatId, inviteKey) {
      draftReqSeq += 1;
      draftRoster = null;
      lastDraftRosterJson = '';
      lastDraftTableJson = '';
      lastDraftLocation = '';
      stashedRoom = null;
      stopSocket();
      resolveWelcome(false);
      resolvePlaying(false);
      retries = 0;
      sessionToken = token ?? null;
      pendingClaimSeatId = claimSeatId ?? null;
      pendingInviteKey = inviteKey ?? null;
      const upper = code.toUpperCase();
      phonePhotos = promotedPhotos?.code === upper ? promotedPhotos.photos : {};
      seenLoadedFor = null;
      seenLoad = null;
      persistedSeenCount = 0;
      void loadSeenCount(upper);
      set({
        code: upper,
        profile,
        joined: false,
        isDraft: false,
        snapshot: null,
        actions: [],
        pending: [],
        outbox: [],
        state: null,
        events: [],
        lastEvents: [],
        missedEvents: [],
        error: null,
        seq: get().seq + 1,
        resync: get().resync + 1,
        version: 0,
        undos: 0,
        quiet: false,
        dismissed: [],
        ...ROOM_EXTRAS,
      });
      connect();
    },

    retryColor(color) {
      const profile = get().profile;
      if (!profile) return;
      set({ profile: { ...profile, color }, error: null });
      hello();
    },

    send(msg) {
      rawSend(msg);
    },

    dispatch(action) {
      const { state, snapshot, clientId, actions, pending, outbox } = get();
      if (!state || !snapshot || !clientId || snapshot.phase !== 'playing') return null;
      if (TURN_ACTIONS.has(action.type)) {
        const current = state.round?.turn.playerId;
        const owner = snapshot.players.find((p) => p.id === current)?.ownerId;
        if (owner !== clientId) return null;
      }
      const batch: Action[] = [];
      if (action.type === 'startRound') {
        const desired = seatOrderOf(snapshot.table, state.seatOrder);
        const isHost = snapshot.hostId === clientId;
        const starter = nextRoundStarter(state, desired);
        const starterOwner = starter ? snapshot.players.find((p) => p.id === starter && !p.left)?.ownerId : undefined;
        if (!isHost && starterOwner !== clientId) return null;
        if (!sameValue(desired, state.seatOrder)) batch.push({ type: 'setSeatOrder', seatOrder: desired });
      }
      batch.push(action);
      let next = state;
      const fresh: GameEvent[] = [];
      try {
        for (const a of batch) {
          const r = apply(next, a);
          next = r.state;
          fresh.push(...r.events);
        }
      } catch (e) {
        if (e instanceof EngineError) {
          console.warn('[hexxen] action rejected', e.code, e.message, action);
          return null;
        }
        throw e;
      }
      const actionId = makeActionId();
      set({
        actions: [...actions, ...batch],
        pending: [...pending, ...batch],
        outbox: [...outbox, { actionId, action, batchLen: batch.length }],
        state: next,
        events: [...get().events, ...fresh],
        lastEvents: fresh,
        seq: get().seq + 1,
        quiet: false,
      });
      rawSend({ t: 'action', action, actionId });
      return fresh;
    },

    dismiss(key) {
      rawSend({ t: 'dismiss', key });
    },

    poke() {
      const st = get().state;
      const snap = get().snapshot;
      const cur =
        st?.round?.turn.playerId ??
        (st && snap ? nextRoundStarter(st, seatOrderOf(snap.table, st.seatOrder)) : null);
      if (!cur) return;
      rawSend({ t: 'poke' });
    },

    ackEvents(count) {
      const code = get().code;
      if (!code || count <= 0) return;
      seenLoadedFor = code;
      persistedSeenCount = count;
      void idbSet(`seenEvents:${code}`, count);
    },

    clearMissed() {
      if (get().missedEvents.length > 0) set({ missedEvents: [] });
    },

    dismissSeatNotice(seatId) {
      set({ seatNotices: get().seatNotices.filter((n) => n.seatId !== seatId) });
    },

    undoSeatClaim(seatId) {
      rawSend({ t: 'unclaimSeat', playerId: seatId });
      get().dismissSeatNotice(seatId);
    },

    claimHost() {
      rawSend({ t: 'claimHost' });
    },

    leave(sendQuit = false) {
      draftReqSeq += 1;
      draftRoster = null;
      lastDraftRosterJson = '';
      lastDraftTableJson = '';
      lastDraftLocation = '';
      stashedRoom = null;
      const shouldQuit = sendQuit && get().joined;
      const code = get().code;
      if (shouldQuit) keepTokenForRejoin();
      if (code) void idbDel(`seenEvents:${code}`);
      seenLoadedFor = null;
      seenLoad = null;
      persistedSeenCount = 0;
      sessionToken = null;
      pendingClaimSeatId = null;
      pendingInviteKey = null;
      stopSocket(shouldQuit);
      resolveWelcome(false);
      resolvePlaying(false);
      persist(null);
      set({
        code: null,
        joined: false,
        isDraft: false,
        inviteOpen: false,
        snapshot: null,
        actions: [],
        pending: [],
        outbox: [],
        state: null,
        events: [],
        lastEvents: [],
        missedEvents: [],
        status: 'idle',
        error: null,
        seq: get().seq + 1,
        resync: get().resync + 1,
        version: 0,
        undos: 0,
        quiet: false,
        dismissed: [],
        ...ROOM_EXTRAS,
        pokeState: null,
      });
    },

    clearError() {
      set({ error: null });
    },
  };
});
