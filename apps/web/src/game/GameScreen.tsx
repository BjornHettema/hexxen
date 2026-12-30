import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get as idbGet, set as idbSet } from 'idb-keyval';
import { nextRoundStarter, rankValue, scoreOf, sipsByPlayer, type Action, type DieFace, type GameEvent, type GameState } from '@hexxen/engine';
import { useApp } from '../store/app.ts';
import { PLAYER_COLORS, useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { rollDie } from '../lib/random.ts';
import { ensurePlayerIdentity } from '../lib/playerIdentity.ts';
import { badgeChime, clack, coin, fanfare, glassClink, slideWhistle, splash, unlockAudio } from '../lib/sound.ts';
import { catchUpDrinksFor, feedFor, type FeedSound } from './eventFeed.ts';
import { resolveRolledDice } from './rollDice.ts';
import { DiceChips, ThrowRing, TopViewIcon } from './HudParts.tsx';
import { AlertMark, BellIcon, CameraSeatIcon, GamesDice, MenuLinesIcon, TrophyRecord } from '../components/BrassIcons.tsx';
import { hapticPreset } from '../lib/haptics.ts';
import type { TableLive } from '@hexxen/room';
import type { Finger, RollResult, ScenePhase, SeatInfo, ThrowCommand } from '../three/types.ts';
import { StreamPlayer } from '../three/throwStream.ts';
import { Scoreboard } from './Scoreboard.tsx';
import { BigMoment, EdgeGlows, Toasts, type Big, type Toast } from './Notifications.tsx';
import { GameMenu } from './GameMenu.tsx';
import { RoundScreen } from './RoundScreen.tsx';
import { useSwipe } from './useSwipe.ts';
import type { GameSource } from './source.ts';
import { OnlineHud, TableDialog, useOnlineMenu } from './OnlineHud.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';
import { LocalExitSheet } from '../components/PausedGamesSheet.tsx';
import { useGame } from '../store/game.ts';
import { profileSpec, onlineHistoryId, useOnline } from '../store/online.ts';
import { buildEntry, useHistory } from '../store/history.ts';
import { reconcileBadgesFromHistory, recordLiveBadges } from '../store/badges.ts';

const Scene = lazy(() => import('../three/Scene.tsx'));

function SceneFallback() {
  const t = useT();
  return (
    <div className="scene-fallback" aria-busy="true">
      <div className="brass-spinner" aria-hidden="true" />
      <span className="sr-only">{t('common.loading')}</span>
    </div>
  );
}

type Phase = 'pass' | 'hand' | 'rolling' | 'settled' | 'turnDone' | 'roundDone' | 'watch';
type RoundEnded = Extract<GameEvent, { type: 'roundEnded' }>;

const OWN_PHASES = new Set<Phase>(['pass', 'hand', 'rolling', 'settled', 'turnDone']);

let toastSeq = 0;

const SOUNDS: Record<FeedSound, () => void> = { coin, fanfare, slideWhistle, badgeChime };
const WAIT_KINDS = new Set<Big['kind']>(['witch', 'lowest']);
const TURN_DONE_MS = 2000;

function turnKey(s: GameState | null): string {
  if (!s) return 'none';
  return s.round ? `${s.round.number}:${s.round.turn.playerId}` : `done:${s.completedRounds}`;
}

function hasRestingThrow(s: GameState | null): boolean {
  return !!s?.round && s.round.turn.validThrows > 0 && s.round.turn.lastDice !== null;
}

function initialPhase(src: GameSource): Phase {
  const s = src.state;
  if (!s?.round) return 'roundDone';
  if (!src.online) return 'pass';
  const cur = s.round.turn.playerId;
  if (!src.controls(cur)) return 'watch';
  if (!src.isGuest(cur) && hasRestingThrow(s)) return 'settled';
  const controlledCount = s.seatOrder.filter((id) => src.controls(id)).length;
  if (controlledCount > 1 && s.completedRounds === 0 && s.round.results.length === 0 && s.round.turn.throws.length === 0) {
    return 'pass';
  }
  return src.isGuest(cur) ? 'pass' : 'hand';
}

export function GameScreen({ src }: { src: GameSource }) {
  const t = useT();
  const go = useApp((s) => s.go);
  const showHistory = useApp((s) => s.showHistory);
  const settings = useData((s) => s.settings);
  const { state, events, seq, lastEvents, dispatch, table, players } = src;
  const onlineSnapshot = useOnline((s) => (src.online ? s.snapshot : null));
  const onlineClientId = useOnline((s) => (src.online ? s.clientId : null));
  const soloPhoneOnline =
    src.online &&
    !!onlineSnapshot &&
    !!onlineClientId &&
    onlineSnapshot.players.every((p) => p.ownerId === onlineClientId);

  const [initPhase] = useState<Phase>(() => initialPhase(src));
  const [phase, setPhase] = useState<Phase>(initPhase);
  const [inHand, setInHand] = useState<[boolean, boolean]>(() => (initPhase === 'settled' ? [false, false] : [true, true]));
  const [selected, setSelected] = useState<[boolean, boolean]>([false, false]);
  const [values, setValues] = useState<[DieFace, DieFace] | null>(() =>
    initPhase === 'settled' ? (src.state?.round?.turn.lastDice ?? null) : null,
  );
  const [throwCmd, setThrowCmd] = useState<ThrowCommand | null>(null);
  const [camMode, setCamMode] = useState<'seat' | 'top'>('seat');
  const [lastTurn, setLastTurn] = useState<{ playerId: string; score: number; coward: boolean } | null>(null);
  const [lastRound, setLastRound] = useState<RoundEnded | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bigs, setBigs] = useState<Big[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [confirm, setConfirm] = useState<'keep' | 'end' | null>(null);
  const [streamOwner, setStreamOwner] = useState<string | null>(null);
  const [watchSelected, setWatchSelected] = useState<[boolean, boolean]>([false, false]);
  const [bigReady, setBigReady] = useState(true);
  const [glLost, setGlLost] = useState(false);
  const [force2d, setForce2d] = useState(false);
  const [sceneKey, setSceneKey] = useState(0);
  const [invitingPhones, setInvitingPhones] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const prevQualityRef = useRef(settings.quality);
  useEffect(() => {
    if (prevQualityRef.current !== settings.quality) {
      prevQualityRef.current = settings.quality;
      setForce2d(false);
      setGlLost(false);
    }
  }, [settings.quality]);
  const onlineTerminal = useOnline(
    (s) =>
      src.online &&
      (s.error?.code === 'KICKED' ||
        s.error?.code === 'NOT_FOUND' ||
        s.error?.code === 'ROOM_ENDED' ||
        s.snapshot?.phase === 'ended'),
  );
  const onlineMenu = useOnlineMenu(src, () => setMenuOpen(false), () => setTableOpen(true));
  const finger = useRef<Finger>({ active: false, x: 0, y: 0 });
  const pendingHold = useRef<DieFace | null>(null);
  const throwStreamRef = useRef<StreamPlayer | null>(null);
  const watchLiveRef = useRef<{ playerId: string; live: TableLive; at: number } | null>(null);
  const sceneWakeRef = useRef<(() => void) | null>(null);
  const throwId = useRef(0);
  const seenSeq = useRef(seq);
  const seenTurn = useRef(turnKey(state));
  const seenResync = useRef(src.resync);
  const holder = useRef<string | null>(src.me);
  const firstTurn = useRef(true);
  const endedRef = useRef(false);
  const toastTimersRef = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      for (const id of timers.values()) clearTimeout(id);
      timers.clear();
    };
  }, []);

  useEffect(() => {
    if (!src.online && !state && !endedRef.current) go('home');
  }, [src.online, state, go]);

  useEffect(() => {
    if (!src.online || onlineTerminal) {
      setMenuOpen(false);
      setTableOpen(false);
      setConfirm(null);
    }
  }, [src.online, onlineTerminal]);

  const sips = useMemo(() => sipsByPlayer(events), [events]);
  const current = state?.round?.turn.playerId ?? null;
  const currentRef = useRef<string | null>(current);
  currentRef.current = current;
  const ownTurn = !!current && src.controls(current) && OWN_PHASES.has(phase);
  const meSeated = !!src.me && !!state?.players[src.me] && state.players[src.me]!.status !== 'absent';
  const nextStarter = state ? (nextRoundStarter(state) ?? state.lastRoundFinalPlayer) : null;
  const viewerId = src.online && !soloPhoneOnline
    ? ((phase === 'turnDone' ? lastTurn?.playerId : ownTurn ? current : meSeated ? src.me : current) ?? state?.seatOrder[0] ?? '')
    : ((phase === 'turnDone' ? lastTurn?.playerId : phase === 'roundDone' ? nextStarter : current) ??
      current ??
      nextStarter ??
      state?.seatOrder[0] ??
      '');
  const viewer = players[viewerId];

  const seats: SeatInfo[] = useMemo(
    () =>
      state && table
        ? state.seatOrder
            .filter((id) => state.players[id]?.status !== 'absent')
            .map((id) => ({
              id,
              name: players[id]?.name ?? id,
              color: players[id]?.color ?? PLAYER_COLORS[10]!,
              t: table.seats[id] ?? 0,
              isWitch: state.witch?.playerId === id,
              coasterId: players[id]?.coasterId,
              coasterShape: players[id]?.coasterShape,
              coasterPhoto: players[id]?.coasterPhoto,
            }))
        : [],
    [state, table, players],
  );

  const pushToast = useCallback((toast: Toast) => {
    setToasts((cur) => [...cur.slice(-3), toast]);
  }, []);

  const nameOf = (id: string | null | undefined) => (id ? (players[id]?.name ?? '') : '');
  const lastPokeSeq = useRef(0);
  const [pokeNow, setPokeNow] = useState(() => Date.now());
  const pokeState = src.pokeState ?? null;
  const pokeUntil = pokeState && pokeState.playerId === current ? pokeState.until : 0;

  useEffect(() => {
    if (!pokeState || pokeState.seq === 0 || pokeState.seq === lastPokeSeq.current) return;
    lastPokeSeq.current = pokeState.seq;
    const targetName = players[pokeState.playerId]?.name ?? '';
    if (pokeState.sent) {
      pushToast({ id: ++toastSeq, kind: 'text', text: t('online.pokeSent', { name: targetName }) });
    } else if (pokeState.until === 0) {
      pushToast({ id: ++toastSeq, kind: 'text', text: t('online.pokeNoPush', { name: targetName }) });
    }
  }, [pokeState, players, pushToast, t]);

  useEffect(() => {
    if (pokeUntil <= Date.now()) return;
    setPokeNow(Date.now());
    const id = window.setInterval(() => {
      const now = Date.now();
      setPokeNow(now);
      if (now >= pokeUntil) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, [pokeUntil]);

  const pokeLeftSec = pokeUntil > pokeNow ? Math.ceil((pokeUntil - pokeNow) / 1000) : 0;

  const onlineProfileIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!src.online) return;
    void idbGet<string>('onlineProfileId').then((id) => {
      onlineProfileIdRef.current = id ?? null;
    });
  }, [src.online]);

  useEffect(() => {
    if (seq === seenSeq.current) return;
    seenSeq.current = seq;
    const base = Math.max(0, events.length - lastEvents.length);
    const profiles = useData.getState().profiles;
    const resolveLocalProfileId = (playerId: string): string | null => {
      if (!src.online) return profiles.some((p) => p.id === playerId) ? playerId : null;
      if (src.controls(playerId)) {
        if (profiles.some((p) => p.id === playerId)) return playerId;
        if (!src.isGuest(playerId)) {
          const linked = onlineProfileIdRef.current;
          if (linked && profiles.some((p) => p.id === linked)) return linked;
          if (profiles.length === 1) return profiles[0]!.id;
        }
      }
      return null;
    };
    const feed = feedFor(lastEvents, {
      online: src.online,
      waterEvery: settings.waterEvery,
      controls: src.controls,
      base,
      priorEvents: events.slice(0, base),
      hasBadge: (playerId, badgeId) => {
        const localId = resolveLocalProfileId(playerId);
        if (!localId) return false;
        const profile = profiles.find((p) => p.id === localId);
        return profile?.badges?.[badgeId] !== undefined;
      },
    });
    if (feed.lastRound) setLastRound(feed.lastRound);
    if (src.online && typeof document !== 'undefined' && document.visibilityState === 'visible') {
      src.ackEvents?.(events.length);
    }
    if (src.quiet) {
      const missed = catchUpDrinksFor(lastEvents, src.controls);
      if (missed) {
        setBigs((cur) => [...cur, { ...missed, id: ++toastSeq, ...(cur.length > 0 ? { queued: true } : {}) }]);
        hapticPreset('big');
      }
      return;
    }
    if (settings.sound) feed.sounds.forEach((name) => SOUNDS[name]());
    for (const x of feed.toasts) {
      if (x.kind === 'badge') {
        const localId = resolveLocalProfileId(x.playerId);
        if (localId) recordLiveBadges(localId, [x.badgeId]);
        pushToast({ id: ++toastSeq, kind: 'badge', badgeId: x.badgeId, playerId: x.playerId });
        continue;
      }
      pushToast(
        x.kind === 'drink'
          ? { ...x, id: ++toastSeq }
          : { id: ++toastSeq, kind: 'text', text: t(x.key, { name: nameOf(x.playerId), ...(x.n !== undefined ? { n: x.n } : {}) }) },
      );
    }
    if (feed.bigs.length) {
      setBigs((cur) => [
        ...cur,
        ...feed.bigs.map((big, idx) => ({
          ...big,
          id: ++toastSeq,
          ...(cur.length > 0 || idx > 0 ? { queued: true } : {}),
        })),
      ]);
      hapticPreset('big');
    }
  }, [seq, lastEvents, pushToast, players, settings.sound, settings.waterEvery, t]);

  useEffect(() => {
    if (!src.online || !src.missedEvents?.length) return;
    const summary = catchUpDrinksFor(src.missedEvents, src.controls);
    src.clearMissed?.();
    if (summary) {
      setBigs((cur) => [...cur, { ...summary, id: ++toastSeq, ...(cur.length > 0 ? { queued: true } : {}) }]);
      hapticPreset('big');
    }
  }, [src.online, src.missedEvents?.length]);

  const headBigId = bigs[0]?.id ?? null;
  const headBigDelay = bigs[0]?.delayMs ?? 0;
  useEffect(() => {
    if (headBigId === null || headBigDelay <= 0 || settings.quality === 'off') {
      setBigReady(true);
      return;
    }
    setBigReady(false);
    const timer = setTimeout(() => setBigReady(true), headBigDelay);
    return () => clearTimeout(timer);
  }, [headBigId, headBigDelay, settings.quality]);

  const topKey = bigs[0]?.waitFor ? bigs[0].key : undefined;
  useEffect(() => {
    if (topKey && src.dismissed.includes(topKey)) setBigs((cur) => (cur[0]?.key === topKey ? cur.slice(1) : cur));
  }, [topKey, src.dismissed]);

  const closeBig = (big: Big) => {
    if (src.online && big.key && !big.waitFor && WAIT_KINDS.has(big.kind)) src.dismiss(big.key);
    setBigs((cur) => (cur[0]?.id === big.id ? cur.slice(1) : cur));
  };

  const resetDice = () => {
    pendingHold.current = null;
    setInHand([true, true]);
    setSelected([false, false]);
    setValues(null);
  };

  const enterTurn = (s: GameState | null, notice: 'turn' | 'start' | null) => {
    seenTurn.current = turnKey(s);
    pendingHold.current = null;
    setConfirm(null);
    setStreamOwner(null);
    if (!s) return;
    if (!s.round) {
      resetDice();
      setPhase('roundDone');
      return;
    }
    const cur = s.round.turn.playerId;
    if (!src.controls(cur)) {
      setPhase('watch');
      return;
    }
    const handover = holder.current !== null && holder.current !== cur && (src.isGuest(cur) || src.isGuest(holder.current));
    if (src.online && !src.isGuest(cur) && !handover && hasRestingThrow(s)) {
      holder.current = cur;
      setInHand([false, false]);
      setSelected([false, false]);
      setValues(s.round.turn.lastDice);
      setPhase('settled');
      return;
    }
    resetDice();
    if (src.isGuest(cur) || handover) {
      hapticPreset('nextPlayer');
      setPhase('pass');
      return;
    }
    holder.current = cur;
    if (notice) {
      hapticPreset('nextPlayer');
      pushToast({
        id: ++toastSeq,
        kind: 'text',
        text: notice === 'start' ? t('game.youStart', { n: s.round.number, name: nameOf(cur) }) : t('online.yourTurn', { name: nameOf(cur) }),
      });
    }
    setPhase('hand');
  };

  useEffect(() => {
    if (phase === 'hand') setCamMode('seat');
  }, [phase]);

  const lastThrown = useMemo(() => {
    for (let i = events.length - 1; i >= 0; i--) {
      const e = events[i]!;
      if (e.type === 'thrown') return { seatId: e.playerId, values: e.dice, key: i };
    }
    return null;
  }, [events]);

  const liveKey = turnKey(state);
  useEffect(() => {
    if (!src.online || liveKey === seenTurn.current) return;
    enterTurn(src.latest(), 'turn');
  }, [liveKey, src.online]);

  useEffect(() => {
    if (!src.online || src.resync === seenResync.current) return;
    seenResync.current = src.resync;
    setLastRound(null);
    setBigs([]);
    setConfirm(null);
    setStreamOwner(null);
    enterTurn(src.latest(), null);
  }, [src.resync, src.online]);

  const controlsCurrent = !!current && src.controls(current);
  useEffect(() => {
    if (!src.online || !current || phase === 'roundDone') return;
    if (!controlsCurrent && phase !== 'watch') {
      setConfirm(null);
      setPhase('watch');
    } else if (controlsCurrent && phase === 'watch') {
      enterTurn(src.latest(), null);
    }
  }, [src.online, current, controlsCurrent, phase]);

  useEffect(() => {
    throwStreamRef.current?.setPlayer(current);
    watchLiveRef.current = null;
    setWatchSelected([false, false]);
    setStreamOwner(null);
  }, [current]);

  useEffect(() => {
    if (lastThrown && lastThrown.seatId === current) setStreamOwner(null);
    watchLiveRef.current = null;
  }, [lastThrown?.key, lastThrown?.seatId, current]);

  useEffect(() => {
    if (!src.subscribeTableLive) return;
    return src.subscribeTableLive((playerId, live) => {
      const active = currentRef.current;
      if (!active || playerId !== active) return;
      if (live.mode === 'hand') {
        watchLiveRef.current = { playerId, live, at: Date.now() };
        setWatchSelected([false, false]);
        sceneWakeRef.current?.();
      } else if (live.mode === 'settled' && live.selected) {
        setWatchSelected([live.selected[0], live.selected[1]]);
        sceneWakeRef.current?.();
      } else if (live.mode === 'rolling' && live.cue && settings.sound) {
        if (live.cue === 'clack') clack(0.55);
        else if (live.cue === 'glassClink') glassClink(0.6);
        else if (live.cue === 'splash') splash();
        sceneWakeRef.current?.();
      }
    });
  }, [src.subscribeTableLive, settings.sound]);

  useEffect(() => {
    if (!src.subscribeThrowFrames) return;
    const stream = throwStreamRef.current ?? (throwStreamRef.current = new StreamPlayer());
    stream.setPlayer(currentRef.current);
    return src.subscribeThrowFrames((playerId, frame) => {
      const active = currentRef.current;
      if (!active || playerId !== active) return;
      if (stream.push(playerId, frame, active)) {
        watchLiveRef.current = null;
        setStreamOwner((cur) => (cur === active ? cur : active));
        sceneWakeRef.current?.();
      }
    });
  }, [src.subscribeThrowFrames]);

  const afterEvents = (ev: GameEvent[]) => {
    const ended = ev.find((e): e is Extract<GameEvent, { type: 'turnEnded' }> => e.type === 'turnEnded');
    const roundEnd = ev.find((e): e is RoundEnded => e.type === 'roundEnded');
    if (!ended) {
      setSelected([false, false]);
      setPhase('settled');
      return;
    }
    const next = src.latest();
    seenTurn.current = turnKey(next);
    setLastTurn({ playerId: ended.playerId, score: ended.score, coward: ended.coward });
    if (roundEnd) {
      setLastRound(roundEnd);
      resetDice();
      setPhase('roundDone');
      return;
    }
    const nextId = next?.round?.turn.playerId ?? null;
    if (src.online && nextId && !src.controls(nextId)) {
      pushToast({ id: ++toastSeq, kind: 'text', text: t('online.yourScore', { score: ended.score, name: nameOf(nextId) }) });
      setPhase('watch');
      return;
    }
    setPhase('turnDone');
  };

  const onRolled = (r: RollResult) => {
    const heldValue = pendingHold.current;
    const dice = resolveRolledDice(r.values, r.thrown, heldValue);
    setValues(dice);
    const cocked: [boolean, boolean] = Array.isArray(r.cocked) ? r.cocked : [r.cocked, r.cocked];
    if (r.offTable) {
      if (r.inGlass) {
        pushToast({ id: ++toastSeq, kind: 'text', text: t('toast.inGlass', { name: nameOf(current) }) });
      }
      if (!dispatch({ type: 'invalidThrow' }) && src.online) {
        enterTurn(src.latest(), null);
        return;
      }
      setInHand(r.thrown);
      setPhase('hand');
      return;
    }
    if (cocked[0] || cocked[1]) {
      if (!dispatch({ type: 'cockedThrow', cocked }) && src.online) {
        enterTurn(src.latest(), null);
        return;
      }
      setInHand([cocked[0], cocked[1]]);
      setPhase('hand');
      return;
    }
    pendingHold.current = null;
    const action: Action =
      heldValue === null ? { type: 'throw', dice } : { type: 'throw', dice, heldValue };
    const ev = dispatch(action);
    if (!ev) {
      if (src.online) {
        enterTurn(src.latest(), null);
        return;
      }
      setInHand([true, true]);
      setPhase('hand');
      return;
    }
    afterEvents(ev);
  };

  const quality = force2d ? 'off' : settings.quality;
  const throwDice = (strength: number, aimX: number, swipe: { vx: number; vy: number } | null) => {
    if (phase !== 'hand') return;
    unlockAudio();
    if (quality === 'off') {
      const prev = values ?? [1, 1];
      onRolled({
        values: [inHand[0] ? rollDie() : prev[0], inHand[1] ? rollDie() : prev[1]],
        thrown: [inHand[0], inHand[1]],
        offTable: false,
        cocked: [false, false],
      });
      return;
    }
    setThrowCmd({ id: ++throwId.current, strength, aimX, swipe });
    setPhase('rolling');
  };

  const swipe = useSwipe(phase === 'hand' && quality !== 'off', finger, (s) =>
    throwDice(s.strength, s.aimX, { vx: s.vx, vy: s.vy }),
  );

  const holdUsed = state?.round?.turn.holdUsed ?? false;
  const keepMode = settings.selectMode === 'keep';
  const toggleDie = (i: 0 | 1) => {
    if (phase !== 'settled') return;
    if (keepMode && holdUsed) return;
    setSelected((cur) => {
      if (holdUsed) {
        const all = !(cur[0] && cur[1]);
        return [all, all];
      }
      const next: [boolean, boolean] = [cur[0], cur[1]];
      next[i] = !next[i];
      return next;
    });
  };

  const rerollMask: [boolean, boolean] = keepMode ? [!selected[0], !selected[1]] : [selected[0], selected[1]];
  const rerollCount = Number(rerollMask[0]) + Number(rerollMask[1]);
  const keepDisabled = rerollCount === 1 || (!keepMode && rerollCount === 2);

  useEffect(() => {
    if (phase === 'settled' && src.sendTableLive) {
      src.sendTableLive({ mode: 'settled', selected });
    }
  }, [phase, selected[0], selected[1], src.sendTableLive]);

  const reroll = () => {
    if (rerollCount === 0) return;
    if (rerollCount === 1 && values) {
      const heldIdx = rerollMask[0] ? 1 : 0;
      pendingHold.current = values[heldIdx];
    } else {
      pendingHold.current = null;
    }
    setInHand(rerollMask);
    setSelected([false, false]);
    setPhase('hand');
  };

  const stop = () => {
    const ev = dispatch({ type: 'stop' });
    if (ev) afterEvents(ev);
    else if (src.online) enterTurn(src.latest(), null);
  };

  const nextAfterTurn = () => {
    hapticPreset('nextPlayer');
    resetDice();
    firstTurn.current = false;
    setPhase('pass');
  };

  const showingBig = bigs.length > 0;
  useEffect(() => {
    const timers = toastTimersRef.current;
    if (showingBig) {
      for (const id of timers.values()) clearTimeout(id);
      timers.clear();
      return;
    }
    const activeIds = new Set(toasts.map((x) => x.id));
    for (const [toastId, timerId] of timers) {
      if (!activeIds.has(toastId)) {
        clearTimeout(timerId);
        timers.delete(toastId);
      }
    }
    for (const toast of toasts) {
      if (timers.has(toast.id)) continue;
      const timerId = setTimeout(() => {
        timers.delete(toast.id);
        setToasts((cur) => cur.filter((x) => x.id !== toast.id));
      }, 3800);
      timers.set(toast.id, timerId);
    }
  }, [toasts, showingBig]);

  useEffect(() => {
    if (phase !== 'turnDone' || showingBig) return;
    const timer = setTimeout(nextAfterTurn, TURN_DONE_MS);
    return () => clearTimeout(timer);
  }, [phase, showingBig]);

  const startNextRound = () => {
    const holderId = nextStarter;
    const ev = dispatch({ type: 'startRound' });
    if (!ev) return;
    firstTurn.current = false;
    setLastRound(null);
    resetDice();
    const next = src.latest();
    if (src.online && !soloPhoneOnline) {
      enterTurn(next, 'start');
      return;
    }
    seenTurn.current = turnKey(next);
    const starter = next?.round?.turn.playerId ?? null;
    if (starter && starter === holderId) {
      holder.current = starter;
      pushToast({ id: ++toastSeq, kind: 'text', text: t('game.youStart', { n: next?.round?.number ?? 1, name: nameOf(starter) }) });
      setPhase('hand');
    } else {
      setPhase('pass');
    }
  };

  const onUndo = () => {
    src.undo();
    if (src.online) return;
    resetDice();
    setLastRound(null);
    setPhase(src.latest()?.round ? 'hand' : 'roundDone');
  };

  if (!state || !table) {
    return src.online ? (
      <>
        <OnlineHud src={src} onMenu={() => setMenuOpen(true)} onOpenTable={() => setTableOpen(true)} loading />
        <GameMenu
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          canUndo={src.canUndo}
          showUndo={src.isHost}
          onUndo={onUndo}
          feedbackContext={{
            screen: 'game',
            mode: 'online',
            ...(src.roomCode ? { roomCode: src.roomCode } : {}),
          }}
          online={onlineMenu}
          quit={null}
        />
      </>
    ) : null;
  }

  const turn = state.round?.turn;
  const watching = phase === 'watch' && !!current;
  const scenePhase: ScenePhase =
    phase === 'hand'
      ? 'hand'
      : phase === 'rolling'
        ? 'rolling'
        : phase === 'settled' || phase === 'turnDone'
          ? 'settled'
          : watching
            ? 'watch'
            : 'idle';
  const thrownNow = !!turn?.lastDice && lastThrown?.seatId === current;
  const watchView = watching
    ? { seatId: lastThrown?.seatId ?? current!, values: lastThrown?.values ?? null, key: lastThrown?.key ?? -1, focusId: current!, thrown: thrownNow }
    : null;
  const camLocked = phase === 'hand' || phase === 'rolling' || phase === 'pass';
  const ctx = { table, viewerId, players };
  const fallbackLook = { diceStyle: 'standard' as const, pipStyle: 'pips' as const, name: '', color: PLAYER_COLORS[10]! };
  const look = viewer ?? fallbackLook;
  const diceLook = watchView ? (players[streamOwner && streamOwner === current ? current! : watchView.seatId] ?? look) : look;
  const coward = !!turn && turn.validThrows === 1 && turn.lastScore !== 21;
  const round = state.round;
  const myScore = values ? scoreOf(values[0], values[1]) : null;
  const lastToGo = !!round && round.results.length > 0 && round.results.length + round.skipped.length === round.order.length - 1;
  const lowestSoFar = round && round.results.length ? Math.min(...round.results.map((r) => rankValue(r.score))) : null;
  const keepIsLowest = lastToGo && phase === 'settled' && myScore !== null && lowestSoFar !== null && rankValue(myScore) <= lowestSoFar;
  const keep = () => {
    if (keepIsLowest) setConfirm('keep');
    else stop();
  };
  const showChips = (phase === 'settled' || (quality === 'off' && phase === 'hand' && values)) && values;
  const nextName = nameOf(current);
  const glowIds = [...new Set([...(bigs[0]?.ids ?? []), ...toasts.flatMap((x) => (x.kind === 'drink' ? x.ids : []))])];

  return (
    <div className="game">
      {quality !== 'off' ? (
        <div style={{ position: 'absolute', inset: 0 }} {...swipe}>
          <Suspense fallback={<SceneFallback />}>
            <Scene
              key={sceneKey}
              table={table}
              seats={seats}
              viewerId={viewerId}
              camMode={camLocked ? 'seat' : camMode}
              phase={scenePhase}
              inHand={inHand}
              selected={selected}
              diceStyle={diceLook.diceStyle}
              pipStyle={diceLook.pipStyle}
              quality={quality}
              throwCmd={throwCmd}
              round={state.round?.number ?? state.completedRounds}
              watch={watchView}
              finger={finger}
              sound={settings.sound}
              onRolled={onRolled}
              onDieTap={toggleDie}
              {...(src.sendThrowFrame ? { onThrowFrame: src.sendThrowFrame } : {})}
              {...(src.subscribeThrowFrames ? { throwStream: throwStreamRef } : {})}
              {...(src.sendTableLive ? { onTableLive: src.sendTableLive } : {})}
              {...(src.subscribeTableLive ? { watchLive: watchLiveRef, watchSelected } : {})}
              paused={(menuOpen || exitOpen || confirm !== null || phase === 'pass' || phase === 'roundDone') && phase !== 'rolling'}
              wakeRef={sceneWakeRef}
              onContextLost={() => setGlLost(true)}
              onContextRestored={() => {
                setGlLost(false);
                setSceneKey((k) => k + 1);
              }}
            />
          </Suspense>
          {glLost && (
            <div
              className="well stack"
              role="alert"
              style={{
                position: 'fixed',
                left: 16,
                right: 16,
                top: '50%',
                transform: 'translateY(-50%)',
                zIndex: 45,
                maxWidth: 420,
                margin: '0 auto',
                textAlign: 'center',
              }}
            >
              <strong style={{ fontFamily: 'var(--serif)', color: 'var(--enamel-amber-hi)' }}>
                {t('game.glLostTitle')}
              </strong>
              <p className="muted small" style={{ margin: 0 }}>{t('game.glLostBody')}</p>
              <div className="row" style={{ gap: 8 }}>
                <button
                  type="button"
                  className="btn primary grow"
                  onClick={() => {
                    setGlLost(false);
                    setSceneKey((k) => k + 1);
                  }}
                >
                  {t('game.glRetry')}
                </button>
                <button
                  type="button"
                  className="btn grow"
                  onClick={() => {
                    setGlLost(false);
                    setForce2d(true);
                  }}
                >
                  {t('game.glFallback2d')}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : null}

      <div className="hud-top">
        {settings.scoreboard.visible ? (
          <Scoreboard
            state={state}
            players={players}
            sips={sips}
            sb={settings.scoreboard}
            showSips={settings.sipCounter}
            {...(src.presence ? { presence: src.presence } : {})}
          />
        ) : (
          <span style={{ flex: 1 }} />
        )}
        <div className="hud-right">
          <button type="button" className="icon-btn" aria-label={t('game.menu')} onClick={() => setMenuOpen(true)}>
            <MenuLinesIcon size={20} />
          </button>
          {quality !== 'off' && !camLocked && (
            <button
              type="button"
              className="icon-btn"
              aria-label={camMode === 'seat' ? t('game.camTop') : t('game.camSeat')}
              onClick={() => setCamMode((m) => (m === 'seat' ? 'top' : 'seat'))}
            >
              {camMode === 'seat' ? <TopViewIcon /> : <CameraSeatIcon size={20} />}
            </button>
          )}
          {settings.scoreboard.throws && turn && phase !== 'pass' && phase !== 'roundDone' && (
            <ThrowRing
              n={Math.max(0, Math.min(3, turn.countedThrows))}
              label={t('game.throwRing', { n: Math.max(0, Math.min(3, turn.countedThrows)) })}
            />
          )}
        </div>
      </div>

      {!(bigs[0] && bigReady) && <Toasts toasts={toasts} ctx={ctx} />}

      <div className="hud-bottom">
        {phase === 'hand' && (
          <>
            {quality !== 'off' && <p className="hint">{t('game.swipeHint')}</p>}
            {showChips && values && <DiceChips values={values} look={look} selected={[false, false]} held={[!inHand[0], !inHand[1]]} />}
            <button
              type="button"
              className={`btn block ${quality === 'off' ? 'primary big' : 'throw-fallback'}`}
              onClick={() => throwDice(0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4, null)}
            >
              <GamesDice size={18} />
              <span>{t('game.throw')}</span>
            </button>
          </>
        )}

        {phase === 'settled' && values && myScore !== null && (
          <>
            {myScore === 21 && (
              <img
                className="plaque-badge-21"
                src="/art/plaque-07-twentyone.webp"
                alt=""
                width={132}
                height={132}
                aria-hidden="true"
                decoding="async"
              />
            )}
            <div className={`result ${myScore === 21 ? 'mex-result' : ''}`} aria-live="polite">
              {myScore}
            </div>
            {showChips && <DiceChips values={values} look={look} selected={selected} onToggle={toggleDie} />}
            {myScore === 32 && (
              <p className="free-badge" role="status">
                <TrophyRecord size={16} /> {t('game.freeThrowExplain')}
              </p>
            )}
            <p className="hint small">
              {holdUsed ? (keepMode ? t('game.holdUsedKeep') : t('game.holdUsed')) : keepMode ? t('game.selectHintKeep') : t('game.selectHint')}
            </p>
            <div className="action-row">
              <button type="button" className="btn big pass-btn" disabled={keepDisabled} onClick={keep}>
                <span>{t('game.passTurn')}</span>
                {keepIsLowest && <span className="btn-note">{t('game.lowestNote')}</span>}
                {coward && <span className="btn-note">{t('game.cowardNote')}</span>}
              </button>
              <button type="button" className="btn primary big" disabled={rerollCount === 0} onClick={reroll}>
                {rerollCount === 1 ? t('game.rerollOne') : rerollCount === 2 ? t('game.rerollBoth') : t('game.reroll')}
              </button>
            </div>
          </>
        )}

        {phase === 'turnDone' && lastTurn && !showingBig && (
          <button type="button" className="well turn-done-pop" onClick={nextAfterTurn} aria-live="polite">
            {lastTurn.score === 21 && (
              <img
                className="plaque-badge-21"
                src="/art/plaque-07-twentyone.webp"
                alt=""
                width={108}
                height={108}
                aria-hidden="true"
                decoding="async"
              />
            )}
            <span className="muted">{t('game.turnScore', { name: nameOf(lastTurn.playerId) })}</span>
            <span className={`result ${lastTurn.score === 21 ? 'mex-result' : ''}`}>{lastTurn.score}</span>
            <span className="turn-done-bar" aria-hidden="true" style={{ animationDuration: `${TURN_DONE_MS}ms` }} />
          </button>
        )}

        {watching && (
          <div className="well watch-card" aria-live="polite" style={{ '--player': players[current!]?.color ?? 'var(--gold)' } as React.CSSProperties}>
            <div className="watch-name">
              <span className="dot" aria-hidden="true" style={{ background: players[current!]?.color }} />
              {t('online.throwing', { name: nextName })}
              {current && src.presence?.[current] === 'offline' && (
                <span className="presence-tag offline">
                  {' · '}
                  {t('online.offline')}
                </span>
              )}
            </div>
            {turn?.lastDice && (
              <div className="watch-result">
                <DiceChips values={turn.lastDice} look={players[current!] ?? look} selected={[false, false]} small />
                <div className={`result ${(turn.lastScore ?? scoreOf(turn.lastDice[0], turn.lastDice[1])) === 21 ? 'mex-result' : ''}`}>
                  {turn.lastScore ?? scoreOf(turn.lastDice[0], turn.lastDice[1])}
                </div>
              </div>
            )}
            {current && src.presence?.[current] === 'offline' && (
              <div className="watch-actions">
                {src.poke && (
                  <button type="button" className="btn small" disabled={pokeLeftSec > 0} onClick={src.poke}>
                    <BellIcon size={16} />
                    <span>
                      {pokeLeftSec > 0
                        ? t('online.pokeCooldown', { s: pokeLeftSec })
                        : t('online.poke', { name: nextName })}
                    </span>
                  </button>
                )}
                {src.isHost && src.skip && (
                  <button type="button" className="btn small" onClick={src.skip}>
                    {t('online.skip', { name: nextName })}
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {phase === 'pass' && current && (
        <section
          className="pass-screen"
          style={{ '--player': players[current]?.color ?? 'var(--gold)' } as React.CSSProperties}
          aria-labelledby="pass-name"
        >
          <p className="muted">
            {firstTurn.current && state.completedRounds === 0 && !state.round?.results.length
              ? t('setup.starter', { name: nextName })
              : t('game.pass')}
          </p>
          <h1 id="pass-name" className="name">
            {nextName}
          </h1>
          <p className="muted small">{t('game.round', { n: state.round?.number ?? state.completedRounds + 1 })}</p>
          <button
            type="button"
            className="btn primary big block"
            onClick={() => {
              unlockAudio();
              holder.current = current;
              setPhase('hand');
            }}
          >
            {t('game.iAm', { name: nextName })}
          </button>
        </section>
      )}

      {phase === 'roundDone' && (
        <RoundScreen
          state={state}
          lastRound={lastRound}
          players={players}
          events={events}
          showSips={settings.sipCounter && settings.scoreboard.sips}
          online={src.online}
          startRole={src.startRole}
          {...(src.presence ? { presence: src.presence } : {})}
          onStart={startNextRound}
          onEnd={src.canEnd ? () => setConfirm('end') : undefined}
        />
      )}

      <ConfirmSheet
        open={confirm === 'keep' && myScore !== null}
        icon={<AlertMark size={30} />}
        title={t('game.keepLowestTitle')}
        body={t('game.keepLowestBody', { score: myScore ?? 0 })}
        confirmLabel={t('game.keepAnyway')}
        cancelLabel={t('game.back')}
        onConfirm={() => {
          setConfirm(null);
          stop();
        }}
        onCancel={() => setConfirm(null)}
      />

      <ConfirmSheet
        open={confirm === 'end'}
        icon={<TrophyRecord size={30} />}
        title={t('game.endGameTitle')}
        body={src.online && !soloPhoneOnline ? t('game.endGameBodyOnline') : t('game.endGameBody')}
        confirmLabel={t('game.endGame')}
        cancelLabel={t('common.cancel')}
        onConfirm={() => {
          setConfirm(null);
          if (soloPhoneOnline && onlineSnapshot) {
            endedRef.current = true;
            const id = onlineHistoryId(onlineSnapshot);
            if (!useHistory.getState().entries.some((e) => e.id === id)) {
              const histPlayers = onlineSnapshot.players.map((p) => ({
                id: p.id,
                name: p.name,
                color: p.color,
                ...(p.profileId ? { profileId: p.profileId } : {}),
              }));
              const entry = buildEntry(id, 'online', onlineSnapshot.createdAt, histPlayers, onlineSnapshot.actions, onlineSnapshot.location);
              if (entry) {
                useHistory.getState().add(entry);
                void reconcileBadgesFromHistory();
              }
            }
            showHistory(id, true);
            useOnline.getState().leave(true);
            return;
          }
          if (!src.online) endedRef.current = true;
          const id = src.endGame();
          if (!src.online) showHistory(id, true);
        }}
        onCancel={() => setConfirm(null)}
      />

      {bigs[0] && bigReady && <BigMoment key={bigs[0].id} big={bigs[0]} ctx={ctx} onDone={() => closeBig(bigs[0]!)} />}

      {glowIds.length > 0 && !menuOpen && !exitOpen && <EdgeGlows ids={glowIds} ctx={ctx} />}

      {src.online && <OnlineHud src={src} onMenu={() => setMenuOpen(true)} onOpenTable={() => setTableOpen(true)} />}
      {src.online && src.isHost && <TableDialog open={tableOpen} onClose={() => setTableOpen(false)} />}

      <GameMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        canUndo={src.canUndo}
        showUndo={src.isHost}
        onUndo={onUndo}
        feedbackContext={{
          screen: 'game',
          mode: src.online ? 'online' : 'local',
          round: state.round?.number ?? state.completedRounds,
          phase,
          players: state.seatOrder.length,
          ...(src.roomCode ? { roomCode: src.roomCode } : {}),
        }}
        online={onlineMenu}
        localInvite={
          src.online
            ? undefined
            : {
                busy: invitingPhones,
                error: inviteError,
                onTrigger: () => {
                  if (invitingPhones) return;
                  const rec = useGame.getState().record;
                  if (!rec || !state) return;
                  const hostId = state.seatOrder[0] ?? Object.keys(state.players)[0];
                  if (!hostId) return;
                  const allProfiles = useData.getState().profiles;
                  const hostProfileObj = allProfiles.find((p) => p.id === hostId);
                  const hostLook = players[hostId];
                  if (!hostLook) return;
                  const fallbackProfile = {
                    id: hostId,
                    name: hostLook.name,
                    color: hostLook.color,
                    diceStyle: hostLook.diceStyle,
                    pipStyle: hostLook.pipStyle,
                    createdAt: Date.now(),
                    ...(hostLook.coasterId ? { coasterId: hostLook.coasterId } : {}),
                    ...(hostLook.coasterShape ? { coasterShape: hostLook.coasterShape } : {}),
                    ...(hostLook.coasterPhoto ? { coasterPhoto: hostLook.coasterPhoto } : {}),
                  };
                  const resolvedHost = hostProfileObj ?? fallbackProfile;
                  setInvitingPhones(true);
                  setInviteError(null);
                  void (async () => {
                    void idbSet('onlineProfileId', resolvedHost.id);
                    const identity = await ensurePlayerIdentity(resolvedHost.name).catch(() => null);
                    const hostSpec = profileSpec(resolvedHost, identity?.playerId ?? resolvedHost.id);
                    const guests = state.seatOrder
                      .filter((id) => id !== hostId && !!players[id])
                      .map((id) => {
                        const gp = allProfiles.find((p) => p.id === id);
                        const gl = players[id]!;
                        const gObj = gp ?? {
                          id,
                          name: gl.name,
                          color: gl.color,
                          diceStyle: gl.diceStyle,
                          pipStyle: gl.pipStyle,
                          createdAt: Date.now(),
                          ...(gl.coasterId ? { coasterId: gl.coasterId } : {}),
                          ...(gl.coasterShape ? { coasterShape: gl.coasterShape } : {}),
                          ...(gl.coasterPhoto ? { coasterPhoto: gl.coasterPhoto } : {}),
                        };
                        return { id, profile: profileSpec(gObj, id) };
                      });
                    const res = await useOnline.getState().promoteRoom({
                      phase: 'playing',
                      host: { id: hostId, profile: hostSpec },
                      guests,
                      table: {
                        shape: rec.table.shape,
                        diameter: rec.table.diameter,
                        length: rec.table.length,
                        width: rec.table.width,
                        seats: rec.table.seats,
                        direction: rec.table.direction,
                        ...(rec.table.decalId ? { decalId: rec.table.decalId } : {}),
                      },
                      ...(rec.location ? { location: rec.location } : {}),
                      actions: rec.actions,
                    });
                    setInvitingPhones(false);
                    if (!res) {
                      setInviteError(t('online.error.NETWORK'));
                      return;
                    }
                    endedRef.current = true;
                    setMenuOpen(false);
                    useOnline.getState().join(res.code, hostSpec, res.token);
                    useOnline.getState().setInviteOpen(true);
                    useGame.getState().discardGame(rec.id);
                    go('onlineGame');
                  })();
                },
              }
        }
        quit={
          src.online && !soloPhoneOnline
            ? null
            : {
                title: t('game.quitTitle'),
                label: t('game.quit'),
                confirm: t('game.quitConfirm'),
                direct: true,
                run: () => setExitOpen(true),
              }
        }
      />
      {(!src.online || soloPhoneOnline) && (
        <LocalExitSheet
          open={exitOpen}
          hasPlayed={
            soloPhoneOnline
              ? !!onlineSnapshot?.actions.some((a) => a.type === 'throw' || a.type === 'invalidThrow' || a.type === 'stop')
              : !!useGame
                  .getState()
                  .record?.actions.some((a) => a.type === 'throw' || a.type === 'invalidThrow' || a.type === 'stop')
          }
          onSaveAndQuit={() => {
            setExitOpen(false);
            endedRef.current = true;
            if (soloPhoneOnline && onlineSnapshot) {
              useGame.getState().savePausedRecord({
                id: onlineHistoryId(onlineSnapshot),
                startedAt: onlineSnapshot.createdAt,
                updatedAt: Date.now(),
                profileIds: onlineSnapshot.players.filter((p) => !p.left).map((p) => p.id),
                table: {
                  ...onlineSnapshot.table,
                  id: `room-${onlineSnapshot.code}`,
                  name: '',
                  updatedAt: Date.now(),
                },
                ...(onlineSnapshot.location ? { location: onlineSnapshot.location } : {}),
                actions: onlineSnapshot.actions,
              });
              useOnline.getState().leave(true);
              go('home');
              return;
            }
            useGame.getState().pauseCurrent();
            go('home');
          }}
          onEndAndQuit={() => {
            setExitOpen(false);
            endedRef.current = true;
            if (soloPhoneOnline && onlineSnapshot) {
              const played = onlineSnapshot.actions.some(
                (a) => a.type === 'throw' || a.type === 'invalidThrow' || a.type === 'stop',
              );
              if (played) {
                const id = onlineHistoryId(onlineSnapshot);
                if (!useHistory.getState().entries.some((e) => e.id === id)) {
                  const histPlayers = onlineSnapshot.players.map((p) => ({
                    id: p.id,
                    name: p.name,
                    color: p.color,
                    ...(p.profileId ? { profileId: p.profileId } : {}),
                  }));
                  const entry = buildEntry(
                    id,
                    'online',
                    onlineSnapshot.createdAt,
                    histPlayers,
                    onlineSnapshot.actions,
                    onlineSnapshot.location,
                  );
                  if (entry) {
                    useHistory.getState().add(entry);
                    void reconcileBadgesFromHistory();
                  }
                }
                showHistory(id, true);
                useOnline.getState().send({ t: 'end' });
                useOnline.getState().leave();
              } else {
                useOnline.getState().leave(true);
                go('home');
              }
              return;
            }
            const rec = useGame.getState().record;
            const played = !!rec?.actions.some((a) => a.type === 'throw' || a.type === 'invalidThrow' || a.type === 'stop');
            if (played) {
              const id = src.endGame();
              showHistory(id, true);
            } else {
              if (rec?.id) useGame.getState().discardGame(rec.id);
              go('home');
            }
          }}
          onClose={() => setExitOpen(false)}
        />
      )}
    </div>
  );
}
