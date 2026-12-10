import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { rankValue, scoreOf, sipsByPlayer, type Action, type DieFace, type GameEvent, type GameState } from '@hexxen/engine';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { rollDie } from '../lib/random.ts';
import { coin, fanfare, slideWhistle, unlockAudio } from '../lib/sound.ts';
import { hapticPreset } from '../lib/haptics.ts';
import { DieSvg } from '../components/ui.tsx';
import type { Finger, RollResult, ScenePhase, SeatInfo, ThrowCommand } from '../three/types.ts';
import { Scoreboard } from './Scoreboard.tsx';
import { BigMoment, EdgeGlows, Toasts, type Big, type Toast } from './Notifications.tsx';
import { GameMenu } from './GameMenu.tsx';
import { RoundScreen } from './RoundScreen.tsx';
import { useSwipe } from './useSwipe.ts';
import type { GameSource } from './source.ts';
import { OnlineHud, OnlineMenuItems } from './OnlineHud.tsx';
import { ConfirmSheet } from '../components/ConfirmSheet.tsx';

const Scene = lazy(() => import('../three/Scene.tsx'));

type Phase = 'pass' | 'hand' | 'rolling' | 'settled' | 'turnDone' | 'roundDone' | 'watch';
type RoundEnded = Extract<GameEvent, { type: 'roundEnded' }>;

const OWN_PHASES = new Set<Phase>(['pass', 'hand', 'rolling', 'settled', 'turnDone']);

let toastSeq = 0;

function turnKey(s: GameState | null): string {
  if (!s) return 'none';
  return s.round ? `${s.round.number}:${s.round.turn.playerId}` : `done:${s.completedRounds}`;
}

function initialPhase(src: GameSource): Phase {
  const s = src.state;
  if (!s?.round) return 'roundDone';
  if (!src.online) return 'pass';
  const cur = s.round.turn.playerId;
  if (!src.controls(cur)) return 'watch';
  return src.isGuest(cur) ? 'pass' : 'hand';
}

export function GameScreen({ src }: { src: GameSource }) {
  const t = useT();
  const go = useApp((s) => s.go);
  const showHistory = useApp((s) => s.showHistory);
  const settings = useData((s) => s.settings);
  const { state, events, seq, lastEvents, dispatch, table, players } = src;

  const [phase, setPhase] = useState<Phase>(() => initialPhase(src));
  const [inHand, setInHand] = useState<[boolean, boolean]>([true, true]);
  const [selected, setSelected] = useState<[boolean, boolean]>([false, false]);
  const [values, setValues] = useState<[DieFace, DieFace] | null>(null);
  const [throwCmd, setThrowCmd] = useState<ThrowCommand | null>(null);
  const [camMode, setCamMode] = useState<'seat' | 'top'>('seat');
  const [lastTurn, setLastTurn] = useState<{ playerId: string; score: number; coward: boolean } | null>(null);
  const [lastRound, setLastRound] = useState<RoundEnded | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [bigs, setBigs] = useState<Big[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [confirm, setConfirm] = useState<'keep' | 'end' | null>(null);
  const finger = useRef<Finger>({ active: false, x: 0, y: 0 });
  const throwId = useRef(0);
  const seenSeq = useRef(seq);
  const seenTurn = useRef(turnKey(state));
  const seenResync = useRef(src.resync);
  const holder = useRef<string | null>(src.me);
  const firstTurn = useRef(true);

  useEffect(() => {
    if (!src.online && !state) go('home');
  }, [src.online, state, go]);

  const sips = sipsByPlayer(events);
  const current = state?.round?.turn.playerId ?? null;
  const ownTurn = !!current && src.controls(current) && OWN_PHASES.has(phase);
  const meSeated = !!src.me && !!state?.players[src.me] && state.players[src.me]!.status !== 'absent';
  const viewerId = src.online
    ? ((phase === 'turnDone' ? lastTurn?.playerId : ownTurn ? current : meSeated ? src.me : current) ?? state?.seatOrder[0] ?? '')
    : ((phase === 'turnDone' ? lastTurn?.playerId : phase === 'roundDone' ? state?.lastRoundFinalPlayer : current) ??
      current ??
      state?.lastRoundFinalPlayer ??
      state?.seatOrder[0] ??
      '');
  const viewer = players[viewerId];

  const seats: SeatInfo[] =
    state && table
      ? state.seatOrder
          .filter((id) => state.players[id]?.status !== 'absent')
          .map((id) => ({
            id,
            name: players[id]?.name ?? id,
            color: players[id]?.color ?? '#999',
            t: table.seats[id] ?? 0,
            isWitch: state.witch?.playerId === id,
          }))
      : [];

  const pushToast = useCallback((toast: Toast) => {
    setToasts((cur) => [...cur.slice(-3), toast]);
    setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== toast.id)), 3800);
  }, []);

  const nameOf = (id: string | null | undefined) => (id ? (players[id]?.name ?? '') : '');

  useEffect(() => {
    if (seq === seenSeq.current) return;
    seenSeq.current = seq;
    const newBigs: Big[] = [];
    const endsRound = lastEvents.some((e) => e.type === 'roundEnded');
    for (const e of lastEvents) {
      if (e.type === 'witchAppointed') {
        newBigs.push({ id: ++toastSeq, kind: 'witch', ids: [e.playerId] });
      } else if (e.type === 'roundEnded') {
        const low = e.results.find((r) => e.lowest.includes(r.playerId));
        const everyone = e.results.length > 1 && e.lowest.length === e.results.length;
        newBigs.push({ id: ++toastSeq, kind: everyone ? 'everyone' : 'lowest', ids: e.lowest, ...(low ? { score: low.score } : {}) });
        if (settings.waterEvery > 0 && e.round % settings.waterEvery === 0) {
          newBigs.push({ id: ++toastSeq, kind: 'water', ids: [], count: e.round });
        }
        setLastRound(e);
      } else if (e.type === 'drink') {
        if (e.reason === 'everyoneElse') {
          newBigs.push({ id: ++toastSeq, kind: 'thirtyOne', ids: e.playerIds, ...(e.causedBy ? { causedBy: e.causedBy } : {}) });
        } else if (e.reason === 'witchDouble' && endsRound) {
          newBigs.push({ id: ++toastSeq, kind: 'witchDouble', ids: e.playerIds, ...(e.causedBy ? { causedBy: e.causedBy } : {}) });
        } else if (e.reason === 'coward' && e.playerIds.length === 1 && src.controls(e.playerIds[0]!)) {
          newBigs.push({ id: ++toastSeq, kind: 'coward', ids: e.playerIds });
        } else if (e.reason === 'incapable' && e.playerIds.length === 1 && src.controls(e.playerIds[0]!)) {
          newBigs.push({ id: ++toastSeq, kind: 'clumsy', ids: e.playerIds });
        } else if (e.reason !== 'witchToast' && e.reason !== 'lowest') {
          pushToast({ id: ++toastSeq, kind: 'drink', reason: e.reason, ids: e.playerIds, causedBy: e.causedBy });
        }
      } else if (e.type === 'freeThrow') {
        if (settings.sound) coin();
        pushToast({ id: ++toastSeq, kind: 'text', text: t('game.freeThrowToast', { name: nameOf(e.playerId) }) });
      } else if (e.type === 'invalidThrow') {
        if (settings.sound) slideWhistle();
      } else if (e.type === 'thrown' && e.score === 21) {
        if (settings.sound) fanfare();
      } else if (e.type === 'fairPlayWarning') {
        pushToast({ id: ++toastSeq, kind: 'text', text: t('fair.warning', { name: nameOf(e.playerId), n: e.roundsAsWitch }) });
      } else if (src.online && e.type === 'turnSkipped') {
        pushToast({ id: ++toastSeq, kind: 'text', text: t('online.skipped', { name: nameOf(e.playerId) }) });
      } else if (src.online && e.type === 'playerQuit') {
        pushToast({ id: ++toastSeq, kind: 'text', text: t('online.left', { name: nameOf(e.playerId) }) });
      } else if (src.online && e.type === 'playerAdded') {
        pushToast({ id: ++toastSeq, kind: 'text', text: t('online.joinedLate', { name: nameOf(e.playerId) }) });
      }
    }
    if (newBigs.length) {
      setBigs((cur) => [...cur, ...newBigs]);
      hapticPreset('big');
    }
  }, [seq, lastEvents, pushToast, players, settings.sound, settings.waterEvery, t]);

  const resetDice = () => {
    setInHand([true, true]);
    setSelected([false, false]);
    setValues(null);
  };

  const enterTurn = (s: GameState | null, notice: 'turn' | 'start' | null) => {
    seenTurn.current = turnKey(s);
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
    resetDice();
    const handover = holder.current !== null && holder.current !== cur && (src.isGuest(cur) || src.isGuest(holder.current));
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
    enterTurn(src.latest(), null);
  }, [src.resync, src.online]);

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
    setValues(r.values);
    if (r.offTable) {
      if (!dispatch({ type: 'invalidThrow' }) && src.online) {
        enterTurn(src.latest(), null);
        return;
      }
      setInHand(r.thrown);
      setPhase('hand');
      return;
    }
    if (r.cocked) {
      pushToast({ id: ++toastSeq, kind: 'text', text: t('game.cocked') });
      setInHand(r.thrown);
      setPhase('hand');
      return;
    }
    const held = r.thrown[0] && r.thrown[1] ? null : r.thrown[0] ? 1 : 0;
    const action: Action =
      held === null ? { type: 'throw', dice: r.values } : { type: 'throw', dice: r.values, heldValue: r.values[held] };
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

  const quality = settings.quality;
  const throwDice = (strength: number, aimX: number, swipe: { vx: number; vy: number } | null) => {
    if (phase !== 'hand') return;
    unlockAudio();
    if (quality === 'off') {
      const prev = values ?? [1, 1];
      onRolled({
        values: [inHand[0] ? rollDie() : prev[0], inHand[1] ? rollDie() : prev[1]],
        thrown: [inHand[0], inHand[1]],
        offTable: false,
        cocked: false,
      });
      return;
    }
    setThrowCmd({ id: ++throwId.current, strength, aimX, mode: settings.swipeMode, swipe });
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

  const reroll = () => {
    if (rerollCount === 0) return;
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

  const startNextRound = () => {
    const holderId = state?.lastRoundFinalPlayer ?? null;
    const ev = dispatch({ type: 'startRound' });
    if (!ev) return;
    firstTurn.current = false;
    setLastRound(null);
    resetDice();
    const next = src.latest();
    if (src.online) {
      enterTurn(next, 'start');
      return;
    }
    seenTurn.current = turnKey(next);
    const starter = next?.round?.turn.playerId ?? null;
    if (starter && starter === holderId) {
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
    return src.online ? <OnlineHud src={src} onMenu={() => setMenuOpen(true)} loading /> : null;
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
  const watchView = watching ? (lastThrown ?? { seatId: current!, values: null, key: -1 }) : null;
  const camLocked = phase === 'hand' || phase === 'rolling' || phase === 'pass';
  const ctx = { table, viewerId, players };
  const fallbackLook = { diceStyle: 'standard' as const, pipStyle: 'pips' as const, name: '', color: '#999' };
  const look = viewer ?? fallbackLook;
  const diceLook = watchView ? (players[watchView.seatId] ?? look) : look;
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
          <Suspense fallback={null}>
            <Scene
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
              watch={watchView}
              finger={finger}
              sound={settings.sound}
              onRolled={onRolled}
              onDieTap={toggleDie}
            />
          </Suspense>
        </div>
      ) : null}

      <div className="hud-top">
        {settings.scoreboard.visible ? (
          <Scoreboard state={state} players={players} sips={sips} sb={settings.scoreboard} showSips={settings.sipCounter} />
        ) : (
          <span style={{ flex: 1 }} />
        )}
        <div className="hud-right">
          <button type="button" className="icon-btn" aria-label={t('game.menu')} onClick={() => setMenuOpen(true)}>
            ☰
          </button>
          {quality !== 'off' && !camLocked && (
            <button
              type="button"
              className="icon-btn"
              aria-label={camMode === 'seat' ? t('game.camTop') : t('game.camSeat')}
              onClick={() => setCamMode((m) => (m === 'seat' ? 'top' : 'seat'))}
            >
              {camMode === 'seat' ? <TopViewIcon /> : '🪑'}
            </button>
          )}
          {settings.scoreboard.throws && turn && phase !== 'pass' && phase !== 'roundDone' && (
            <ThrowRing n={Math.min(3, turn.countedThrows + 1)} label={t('game.throwRing', { n: Math.min(3, turn.countedThrows + 1) })} />
          )}
        </div>
      </div>

      <Toasts toasts={toasts} ctx={ctx} />

      <div className="hud-bottom">
        {phase === 'hand' && (
          <>
            {quality !== 'off' && <p className="hint">{t('game.swipeHint')}</p>}
            {showChips && values && <DiceChips values={values} look={look} selected={[false, false]} held={[!inHand[0], !inHand[1]]} />}
            <button
              type="button"
              className={`btn block ${quality === 'off' ? 'primary big' : ''}`}
              onClick={() => throwDice(0.3 + Math.random() * 0.4, (Math.random() - 0.5) * 0.4, null)}
            >
              🎲 {t('game.throw')}
            </button>
          </>
        )}

        {phase === 'settled' && values && (
          <>
            <div className={`result ${scoreOf(values[0], values[1]) === 21 ? 'mex-result' : ''}`} aria-live="polite">
              {scoreOf(values[0], values[1])}
            </div>
            {showChips && <DiceChips values={values} look={look} selected={selected} onToggle={toggleDie} />}
            {scoreOf(values[0], values[1]) === 32 && (
              <p className="free-badge" role="status">
                🎁 {t('game.freeThrowExplain')}
              </p>
            )}
            <p className="hint small">
              {holdUsed ? (keepMode ? t('game.holdUsedKeep') : t('game.holdUsed')) : keepMode ? t('game.selectHintKeep') : t('game.selectHint')}
            </p>
            <div className="action-row">
              <button type="button" className="btn big pass-btn" onClick={keep}>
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

        {phase === 'turnDone' && lastTurn && (
          <div className="card stack" style={{ textAlign: 'center' }}>
            <div className="muted">{nameOf(lastTurn.playerId)}</div>
            <div className={`result ${lastTurn.score === 21 ? 'mex-result' : ''}`}>{lastTurn.score}</div>
            <button type="button" className="btn primary big block" onClick={nextAfterTurn}>
              {t('game.passTo', { name: nextName })}
            </button>
          </div>
        )}

        {watching && (
          <div className="card watch-card" aria-live="polite" style={{ '--player': players[current!]?.color ?? 'var(--gold)' } as React.CSSProperties}>
            <div className="watch-name">
              <span className="dot" aria-hidden="true" style={{ background: players[current!]?.color }} />
              {t('online.throwing', { name: nextName })}
            </div>
            {turn?.lastDice && (
              <div className="watch-result">
                <DiceChips values={turn.lastDice} look={players[current!] ?? look} selected={[false, false]} small />
                <div className={`result ${(turn.lastScore ?? scoreOf(turn.lastDice[0], turn.lastDice[1])) === 21 ? 'mex-result' : ''}`}>
                  {turn.lastScore ?? scoreOf(turn.lastDice[0], turn.lastDice[1])}
                </div>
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
          onStart={startNextRound}
          onEnd={src.canEnd ? () => setConfirm('end') : undefined}
        />
      )}

      {confirm === 'keep' && myScore !== null && (
        <ConfirmSheet
          icon="⚠️"
          title={t('game.keepLowestTitle')}
          body={t('game.keepLowestBody', { score: myScore })}
          confirmLabel={t('game.keepAnyway')}
          cancelLabel={t('game.back')}
          onConfirm={() => {
            setConfirm(null);
            stop();
          }}
          onCancel={() => setConfirm(null)}
        />
      )}

      {confirm === 'end' && (
        <ConfirmSheet
          icon="🏁"
          title={t('game.endGameTitle')}
          body={src.online ? t('game.endGameBodyOnline') : t('game.endGameBody')}
          confirmLabel={t('game.endGame')}
          cancelLabel={t('common.cancel')}
          onConfirm={() => {
            setConfirm(null);
            const id = src.endGame();
            if (!src.online) showHistory(id, true);
          }}
          onCancel={() => setConfirm(null)}
        />
      )}

      {bigs[0] && <BigMoment key={bigs[0].id} big={bigs[0]} ctx={ctx} onDone={() => setBigs((cur) => cur.slice(1))} />}

      {glowIds.length > 0 && <EdgeGlows ids={glowIds} ctx={ctx} />}

      {src.online && <OnlineHud src={src} onMenu={() => setMenuOpen(true)} />}

      <GameMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        canUndo={src.canUndo}
        showUndo={src.isHost}
        onUndo={onUndo}
        extra={src.online ? <OnlineMenuItems src={src} onDone={() => setMenuOpen(false)} /> : null}
        quit={
          src.online
            ? null
            : {
                label: t('game.quit'),
                confirm: t('game.quitConfirm'),
                run: () => {
                  setMenuOpen(false);
                  go('home');
                },
              }
        }
      />
    </div>
  );
}

function TopViewIcon() {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" strokeWidth="2" />
      <rect x="10" y="1.5" width="4" height="3.2" rx="1" fill="currentColor" />
      <rect x="10" y="19.3" width="4" height="3.2" rx="1" fill="currentColor" />
      <rect x="1.5" y="10" width="3.2" height="4" rx="1" fill="currentColor" />
      <rect x="19.3" y="10" width="3.2" height="4" rx="1" fill="currentColor" />
      <rect x="9.6" y="9.6" width="2.2" height="2.2" rx="0.5" fill="currentColor" />
      <rect x="12.4" y="12.4" width="2.2" height="2.2" rx="0.5" fill="currentColor" />
    </svg>
  );
}

function ThrowRing({ n, label }: { n: number; label: string }) {
  const r = 16;
  const c = 2 * Math.PI * r;
  const seg = c / 3;
  const gap = 4;
  return (
    <div className="throw-ring" role="img" aria-label={label}>
      <svg viewBox="0 0 40 40" width="44" height="44" aria-hidden="true">
        {[0, 1, 2].map((i) => (
          <circle
            key={i}
            cx="20"
            cy="20"
            r={r}
            fill="none"
            strokeWidth="4"
            strokeLinecap="round"
            className={i < n ? 'on' : 'off'}
            strokeDasharray={`${seg - gap} ${c - seg + gap}`}
            strokeDashoffset={-(i * seg) + c / 4 - gap / 2}
          />
        ))}
      </svg>
      <span>
        {n}/3
      </span>
    </div>
  );
}

function DiceChips({
  values,
  look,
  selected,
  held,
  small,
  onToggle,
}: {
  values: [DieFace, DieFace];
  look: { diceStyle: 'standard' | 'casino' | 'stone'; pipStyle: 'pips' | 'numbers' };
  selected: [boolean, boolean];
  held?: [boolean, boolean];
  small?: boolean;
  onToggle?: (i: 0 | 1) => void;
}) {
  const t = useT();
  return (
    <div className="dice-chips" role="group" aria-label={t('game.reroll')}>
      {([0, 1] as const).map((i) => (
        <button
          key={i}
          type="button"
          className={`die-chip ${held?.[i] ? 'held' : ''}`}
          aria-pressed={selected[i]}
          aria-label={String(values[i])}
          disabled={!onToggle}
          onClick={() => onToggle?.(i)}
        >
          <DieSvg value={values[i]} style={look.diceStyle} pips={look.pipStyle} size={small ? 40 : 64} />
        </button>
      ))}
    </div>
  );
}
