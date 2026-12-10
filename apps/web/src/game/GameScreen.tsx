import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { scoreOf, sipsByPlayer, type Action, type DieFace, type GameEvent } from '@hexxen/engine';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useGame } from '../store/game.ts';
import { useT } from '../i18n/index.ts';
import { rollDie } from '../lib/random.ts';
import { chime, unlockAudio } from '../lib/sound.ts';
import { hapticPreset } from '../lib/haptics.ts';
import { DieSvg } from '../components/ui.tsx';
import type { Finger, RollResult, ScenePhase, SeatInfo, ThrowCommand } from '../three/types.ts';
import { Scoreboard } from './Scoreboard.tsx';
import { BigMoment, Toasts, type Big, type Toast } from './Notifications.tsx';
import { GameMenu } from './GameMenu.tsx';
import { RoundScreen } from './RoundScreen.tsx';
import { playerLooks } from './players.ts';
import { useSwipe } from './useSwipe.ts';

const Scene = lazy(() => import('../three/Scene.tsx'));

type Phase = 'pass' | 'hand' | 'rolling' | 'settled' | 'turnDone' | 'roundDone';
type RoundEnded = Extract<GameEvent, { type: 'roundEnded' }>;

let toastSeq = 0;

export function GameScreen() {
  const t = useT();
  const go = useApp((s) => s.go);
  const { record, state, events, seq, lastEvents, dispatch, undo } = useGame();
  const profiles = useData((s) => s.profiles);
  const settings = useData((s) => s.settings);

  const [phase, setPhase] = useState<Phase>(() => (state?.round ? 'pass' : 'roundDone'));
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
  const finger = useRef<Finger>({ active: false, x: 0, y: 0 });
  const throwId = useRef(0);
  const seenSeq = useRef(seq);
  const firstTurn = useRef(true);

  useEffect(() => {
    if (!record || !state) go('home');
  }, [record, state, go]);

  const players = useMemo(() => (state ? playerLooks(state, profiles) : {}), [state, profiles]);
  const sips = useMemo(() => sipsByPlayer(events), [events]);

  const current = state?.round?.turn.playerId ?? null;
  const viewerId =
    (phase === 'turnDone' ? lastTurn?.playerId : phase === 'roundDone' ? state?.lastRoundFinalPlayer : current) ??
    current ??
    state?.lastRoundFinalPlayer ??
    state?.seatOrder[0] ??
    '';
  const viewer = players[viewerId];
  const table = record?.table;

  const seats: SeatInfo[] = useMemo(
    () =>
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
        : [],
    [state, table, players],
  );

  const pushToast = useCallback((toast: Toast) => {
    setToasts((cur) => [...cur.slice(-3), toast]);
    setTimeout(() => setToasts((cur) => cur.filter((x) => x.id !== toast.id)), 3800);
  }, []);

  useEffect(() => {
    if (seq === seenSeq.current) return;
    seenSeq.current = seq;
    const newBigs: Big[] = [];
    let drank = false;
    for (const e of lastEvents) {
      if (e.type === 'witchAppointed') {
        newBigs.push({ id: ++toastSeq, kind: 'witch', ids: [e.playerId] });
      } else if (e.type === 'roundEnded') {
        const low = e.results.find((r) => e.lowest.includes(r.playerId));
        newBigs.push({ id: ++toastSeq, kind: 'lowest', ids: e.lowest, ...(low ? { score: low.score } : {}) });
      } else if (e.type === 'drink') {
        drank = true;
        if (e.reason === 'everyoneElse') {
          newBigs.push({ id: ++toastSeq, kind: 'thirtyOne', ids: e.playerIds, ...(e.causedBy ? { causedBy: e.causedBy } : {}) });
        } else if (e.reason !== 'witchToast' && e.reason !== 'lowest') {
          pushToast({ id: ++toastSeq, kind: 'drink', reason: e.reason, ids: e.playerIds, causedBy: e.causedBy });
        }
      } else if (e.type === 'fairPlayWarning') {
        pushToast({
          id: ++toastSeq,
          kind: 'text',
          text: t('fair.warning', { name: players[e.playerId]?.name ?? '', n: e.roundsAsWitch }),
        });
      }
    }
    if (newBigs.length) {
      setBigs((cur) => [...cur, ...newBigs]);
      if (settings.sound) chime(newBigs[0]!.kind === 'witch' ? 'witch' : 'lowest');
      hapticPreset('big');
    } else if (drank) {
      hapticPreset('drink');
    }
  }, [seq, lastEvents, pushToast, players, settings.sound, t]);

  const afterEvents = (ev: GameEvent[]) => {
    const ended = ev.find((e): e is Extract<GameEvent, { type: 'turnEnded' }> => e.type === 'turnEnded');
    const roundEnd = ev.find((e): e is RoundEnded => e.type === 'roundEnded');
    if (ended) {
      setLastTurn({ playerId: ended.playerId, score: ended.score, coward: ended.coward });
      if (roundEnd) {
        setLastRound(roundEnd);
        resetDice();
        setPhase('roundDone');
      } else {
        setPhase('turnDone');
      }
    } else {
      setSelected([false, false]);
      setPhase('settled');
    }
  };

  const onRolled = (r: RollResult) => {
    setValues(r.values);
    if (r.offTable) {
      hapticPreset('offTable');
      dispatch({ type: 'invalidThrow' });
      pushToast({ id: ++toastSeq, kind: 'text', text: t('game.offTable') });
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
    hapticPreset('throw');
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
    hapticPreset('tap');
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
  };

  const resetDice = () => {
    setInHand([true, true]);
    setSelected([false, false]);
    setValues(null);
  };

  const nextAfterTurn = () => {
    resetDice();
    firstTurn.current = false;
    setPhase('pass');
  };

  const startNextRound = () => {
    const holder = state?.lastRoundFinalPlayer ?? null;
    const ev = dispatch({ type: 'startRound' });
    if (!ev) return;
    firstTurn.current = false;
    setLastRound(null);
    resetDice();
    const next = useGame.getState().state;
    const starter = next?.round?.turn.playerId ?? null;
    if (starter && starter === holder) {
      pushToast({
        id: ++toastSeq,
        kind: 'text',
        text: t('game.youStart', { n: next?.round?.number ?? 1, name: players[starter]?.name ?? '' }),
      });
      setPhase('hand');
    } else {
      setPhase('pass');
    }
  };

  const onUndo = () => {
    undo();
    resetDice();
    setLastRound(null);
    setPhase(useGame.getState().state?.round ? 'hand' : 'roundDone');
  };

  if (!record || !state || !table) return null;

  const scenePhase: ScenePhase =
    phase === 'hand' ? 'hand' : phase === 'rolling' ? 'rolling' : phase === 'settled' ? 'settled' : 'idle';
  const ctx = { table, viewerId, players };
  const look = viewer ?? { diceStyle: 'standard' as const, pipStyle: 'pips' as const, name: '', color: '#999' };
  const turn = state.round?.turn;
  const coward = !!turn && turn.validThrows === 1 && turn.lastScore !== 21;
  const showChips = (phase === 'settled' || (quality === 'off' && phase === 'hand' && values)) && values;
  const nextName = current ? (players[current]?.name ?? '') : '';
  const canUndo = record.actions.length > record.profileIds.length + 2;

  return (
    <div className="game">
      {quality !== 'off' ? (
        <div style={{ position: 'absolute', inset: 0 }} {...swipe}>
          <Suspense fallback={null}>
            <Scene
              table={table}
              seats={seats}
              viewerId={viewerId}
              camMode={camMode}
              phase={scenePhase}
              inHand={inHand}
              selected={selected}
              diceStyle={look.diceStyle}
              pipStyle={look.pipStyle}
              quality={quality}
              throwCmd={throwCmd}
              finger={finger}
              sound={settings.sound}
              onRolled={onRolled}
              onDieTap={toggleDie}
            />
          </Suspense>
        </div>
      ) : null}

      <div className="hud-top">
        <Scoreboard state={state} players={players} sips={sips} sb={settings.scoreboard} showSips={settings.sipCounter} />
        <div className="hud-right">
          <button type="button" className="icon-btn" aria-label={t('game.menu')} onClick={() => setMenuOpen(true)}>
            ☰
          </button>
          {quality !== 'off' && (
            <button
              type="button"
              className="icon-btn"
              aria-label={camMode === 'seat' ? t('game.camTop') : t('game.camSeat')}
              onClick={() => setCamMode((m) => (m === 'seat' ? 'top' : 'seat'))}
            >
              {camMode === 'seat' ? '⤒' : '🪑'}
            </button>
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
            <div className="result" aria-live="polite">
              {scoreOf(values[0], values[1])}
            </div>
            {showChips && <DiceChips values={values} look={look} selected={selected} onToggle={toggleDie} />}
            <p className="hint small">
              {holdUsed ? (keepMode ? t('game.holdUsedKeep') : t('game.holdUsed')) : keepMode ? t('game.selectHintKeep') : t('game.selectHint')}
            </p>
            <div className="action-row">
              <button type="button" className={`btn big ${coward ? 'danger' : ''}`} onClick={stop}>
                {coward ? t('game.stopCoward') : t('game.stop')}
              </button>
              <button type="button" className="btn primary big" disabled={rerollCount === 0} onClick={reroll}>
                {rerollCount === 1 ? t('game.rerollOne') : rerollCount === 2 ? t('game.rerollBoth') : t('game.reroll')}
              </button>
            </div>
          </>
        )}

        {phase === 'turnDone' && lastTurn && (
          <div className="card stack" style={{ textAlign: 'center' }}>
            <div className="muted">{players[lastTurn.playerId]?.name}</div>
            <div className="result">{lastTurn.score}</div>
            <button type="button" className="btn primary big block" onClick={nextAfterTurn}>
              {t('game.passTo', { name: nextName })}
            </button>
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
          onStart={startNextRound}
        />
      )}

      {bigs[0] && <BigMoment key={bigs[0].id} big={bigs[0]} ctx={ctx} onDone={() => setBigs((cur) => cur.slice(1))} />}

      <GameMenu
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        canUndo={canUndo}
        onUndo={onUndo}
        onQuit={() => {
          setMenuOpen(false);
          go('home');
        }}
      />
    </div>
  );
}

function DiceChips({
  values,
  look,
  selected,
  held,
  onToggle,
}: {
  values: [DieFace, DieFace];
  look: { diceStyle: 'standard' | 'casino' | 'stone'; pipStyle: 'pips' | 'numbers' };
  selected: [boolean, boolean];
  held?: [boolean, boolean];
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
          <DieSvg value={values[i]} style={look.diceStyle} pips={look.pipStyle} size={64} />
        </button>
      ))}
    </div>
  );
}
