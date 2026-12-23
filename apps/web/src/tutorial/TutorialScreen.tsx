import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { apply, replay, scoreOf, sipsByPlayer, type Action, type DieFace } from '@hexxen/engine';
import type { TableConfig } from '../lib/types.ts';
import { useApp } from '../store/app.ts';
import { useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { DiceChips, ThrowRing } from '../game/HudParts.tsx';
import { Scoreboard } from '../game/Scoreboard.tsx';
import { EdgeGlows } from '../game/Notifications.tsx';
import { CloseIcon } from '../components/BrassIcons.tsx';
import type { PlayerLook } from '../game/players.ts';
import type { Finger, RollResult, SeatInfo, ThrowCommand } from '../three/types.ts';
import { TUTORIAL_OPP, TUTORIAL_STEPS, TUTORIAL_YOU, applyTutorialStep, createTutorialState, type TutorialSession } from './steps.ts';

const Scene = lazy(() => import('../three/Scene.tsx'));

const TUTORIAL_TABLE: TableConfig = {
  id: 'tutorial-table',
  name: 'Tutorial',
  shape: 'round',
  diameter: 100,
  length: 160,
  width: 90,
  seats: { [TUTORIAL_YOU]: 0, [TUTORIAL_OPP]: 0.5 },
  direction: 'cw',
  decalId: 'hexxen-crest',
  updatedAt: 0,
};

function preThrowSession(youName: string, oppName: string, stepIndex: number): TutorialSession {
  const actions: Action[] = [
    { type: 'addPlayer', id: TUTORIAL_YOU, name: youName },
    { type: 'addPlayer', id: TUTORIAL_OPP, name: oppName },
    { type: 'setSeatOrder', seatOrder: [TUTORIAL_YOU, TUTORIAL_OPP] },
    { type: 'startRound', starterId: TUTORIAL_YOU },
  ];
  let state = replay(actions).state;
  const run = (action: Action) => {
    state = apply(state, action).state;
  };
  if (stepIndex === 4) {
    run({ type: 'throw', dice: [1, 1] });
  } else if (stepIndex === 7) {
    run({ type: 'throw', dice: [2, 1] });
    run({ type: 'stop' });
  }
  return { stepIndex, state, events: [] };
}

export function TutorialScreen() {
  const t = useT();
  const back = useApp((s) => s.back);
  const quality = useData((s) => s.settings.quality);
  const youName = t('tutorial.you');
  const oppName = t('tutorial.opponent');

  const [stepIndex, setStepIndex] = useState(0);
  const [session, setSession] = useState<TutorialSession>(() => preThrowSession(youName, oppName, 0));
  const [phase, setPhase] = useState<'hand' | 'rolling' | 'settled'>('hand');
  const [dice, setDice] = useState<[DieFace, DieFace] | null>(null);
  const [selected, setSelected] = useState<[boolean, boolean]>([false, false]);
  const [inHand, setInHand] = useState<[boolean, boolean]>([true, true]);
  const [rerolled, setRerolled] = useState(false);
  const [throwCmd, setThrowCmd] = useState<ThrowCommand | null>(null);
  const [sceneKey, setSceneKey] = useState(0);
  const throwSeq = useRef(0);
  const rollTimer = useRef<number | null>(null);
  const finger = useRef<Finger>({ active: false, x: 0, y: 0 });

  const step = TUTORIAL_STEPS[stepIndex]!;
  const isLast = stepIndex === TUTORIAL_STEPS.length - 1;
  const score = dice ? scoreOf(dice[0], dice[1]) : null;
  const youLook = { diceStyle: 'standard' as const, pipStyle: 'pips' as const };

  const players: Record<string, PlayerLook> = useMemo(
    () => ({
      [TUTORIAL_YOU]: {
        id: TUTORIAL_YOU,
        name: youName,
        color: '#e9a84c',
        diceStyle: 'standard',
        pipStyle: 'pips',
        coasterId: 'classic-brass',
      },
      [TUTORIAL_OPP]: {
        id: TUTORIAL_OPP,
        name: oppName,
        color: '#4f7d8f',
        diceStyle: 'standard',
        pipStyle: 'pips',
        coasterId: 'tavern-hops',
      },
    }),
    [youName, oppName],
  );

  const seats: SeatInfo[] = useMemo(
    () => [
      {
        id: TUTORIAL_YOU,
        name: youName,
        color: '#e9a84c',
        t: 0,
        isWitch: session.state.witch?.playerId === TUTORIAL_YOU,
        coasterId: 'classic-brass',
      },
      {
        id: TUTORIAL_OPP,
        name: oppName,
        color: '#4f7d8f',
        t: 0.5,
        isWitch: session.state.witch?.playerId === TUTORIAL_OPP,
        coasterId: 'tavern-hops',
      },
    ],
    [youName, oppName, session.state.witch?.playerId],
  );

  const settleStep = (rerollSecond: boolean) => {
    if (rerollSecond) {
      setDice([6, 5]);
      setSelected([false, false]);
      setInHand([true, true]);
      setRerolled(true);
      setPhase('settled');
      setSession((cur) => {
        const next = apply(cur.state, { type: 'throw', dice: [6, 5], heldValue: 6 });
        return { ...cur, state: next.state, events: [...cur.events, ...next.events] };
      });
      return;
    }
    const base = createTutorialState(youName, oppName);
    const next = applyTutorialStep(base, stepIndex);
    setSession(next);
    setDice(step.dice);
    setSelected([false, false]);
    setInHand([true, true]);
    setPhase('settled');
  };

  const settleRef = useRef(settleStep);
  settleRef.current = settleStep;

  const scheduleAutoRoll = (targetValues: [DieFace, DieFace], rerollSecond: boolean) => {
    if (rollTimer.current !== null) {
      window.clearTimeout(rollTimer.current);
      rollTimer.current = null;
    }
    if (quality === 'off') {
      settleRef.current(rerollSecond);
      return;
    }
    rollTimer.current = window.setTimeout(() => {
      rollTimer.current = null;
      setThrowCmd({ id: ++throwSeq.current, strength: 0.45, aimX: 0, swipe: null, targetValues });
      setPhase('rolling');
    }, 120);
  };

  useEffect(() => {
    scheduleAutoRoll(TUTORIAL_STEPS[stepIndex]!.dice, false);
    return () => {
      if (rollTimer.current !== null) {
        window.clearTimeout(rollTimer.current);
        rollTimer.current = null;
      }
    };
  }, [stepIndex, quality]);

  const onRolled = (_res: RollResult) => {
    settleStep(stepIndex === 0 && rerolled);
  };

  const goStep = (nextIdx: number) => {
    setStepIndex(nextIdx);
    setSession(preThrowSession(youName, oppName, nextIdx));
    setPhase('hand');
    setDice(null);
    setSelected([false, false]);
    setInHand([true, true]);
    setRerolled(false);
  };

  const toggleDie = (i: 0 | 1) => {
    if (phase !== 'settled' || stepIndex !== 0 || i !== 1) return;
    setSelected((cur) => {
      const next: [boolean, boolean] = [cur[0], cur[1]];
      next[i] = !next[i];
      return next;
    });
  };

  const selectedCount = Number(selected[0]) + Number(selected[1]);
  const sips = useMemo(() => sipsByPlayer(session.events), [session.events]);
  const glowIds = useMemo(
    () => (phase === 'settled' ? [...new Set(session.events.flatMap((e) => (e.type === 'drink' ? e.playerIds : [])))] : []),
    [phase, session.events],
  );
  const throwsCount = Math.max(0, Math.min(3, session.state.round?.turn.countedThrows ?? 0));

  const startHoldReroll = () => {
    if (selectedCount === 0) return;
    setInHand([selected[0], selected[1]]);
    setSelected([false, false]);
    setRerolled(true);
    setPhase('hand');
    scheduleAutoRoll([6, 5], true);
  };

  return (
    <div className="game tutorial-screen">
      {quality !== 'off' ? (
        <div style={{ position: 'absolute', inset: 0 }}>
          <Suspense fallback={null}>
            <Scene
              key={sceneKey}
              table={TUTORIAL_TABLE}
              seats={seats}
              viewerId={TUTORIAL_YOU}
              camMode="seat"
              phase={phase}
              inHand={inHand}
              selected={selected}
              diceStyle="standard"
              pipStyle="pips"
              quality={quality}
              throwCmd={throwCmd}
              watch={null}
              finger={finger}
              sound={false}
              onRolled={onRolled}
              onDieTap={toggleDie}
              onContextRestored={() => setSceneKey((k) => k + 1)}
            />
          </Suspense>
        </div>
      ) : null}

      <div className="hud-top">
        <Scoreboard
          state={session.state}
          players={players}
          sips={sips}
          sb={{ visible: true, scores: true, witch: true, sips: true, throws: true }}
          showSips
        />
        <div className="hud-right">
          <button type="button" className="icon-btn" aria-label={t('tutorial.exit')} onClick={back}>
            <CloseIcon size={18} />
          </button>
          <ThrowRing n={throwsCount} label={t('game.throwRing', { n: throwsCount })} />
        </div>
      </div>

      {glowIds.length > 0 && (
        <EdgeGlows ids={glowIds} ctx={{ table: TUTORIAL_TABLE, viewerId: TUTORIAL_YOU, players }} />
      )}

      <div className="hud-bottom tutorial-coach">
        <div className="well stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kicker">{t('tutorial.step', { n: stepIndex + 1, total: TUTORIAL_STEPS.length })}</span>
            <span className="muted small">{t('tutorial.title')}</span>
          </div>
          <div className="row" style={{ alignItems: 'center', gap: 12 }}>
            {step.plaque && (
              <img
                src={step.plaque}
                alt=""
                width={56}
                height={56}
                style={{ borderRadius: '50%', flex: 'none' }}
              />
            )}
            <div className="stack" style={{ gap: 4 }}>
              <h2 style={{ margin: 0, fontFamily: 'var(--serif)', color: 'var(--enamel-amber-hi)' }}>
                {t(step.titleKey)}
              </h2>
              <p style={{ margin: 0 }} className="small">
                {t(step.bodyKey)}
              </p>
            </div>
          </div>

          {phase === 'settled' && dice && score !== null && (
            <div className="stack" style={{ gap: 8 }}>
              <div className="row" style={{ justifyContent: 'center', alignItems: 'center', gap: 16 }}>
                <DiceChips
                  values={dice}
                  look={youLook}
                  selected={selected}
                  {...(stepIndex === 0 ? { onToggle: toggleDie } : {})}
                  small
                />
                <div className={`result ${score === 21 ? 'mex-result' : ''}`} style={{ fontSize: '2.2rem' }}>
                  {score}
                </div>
              </div>
              {stepIndex === 0 && !rerolled && (
                <div className="action-row">
                  <button
                    type="button"
                    className="btn pass-btn"
                    disabled={selectedCount === 1}
                    onClick={() => goStep(1)}
                  >
                    {t('game.passTurn')}
                  </button>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={selectedCount === 0}
                    onClick={startHoldReroll}
                  >
                    {selectedCount === 1 ? t('game.rerollOne') : t('game.rerollBoth')}
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="row" style={{ gap: 8 }}>
            {stepIndex > 0 && (
              <button type="button" className="btn" onClick={() => goStep(stepIndex - 1)}>
                {t('common.back')}
              </button>
            )}
            {isLast ? (
              <button type="button" className="btn primary grow" disabled={phase !== 'settled'} onClick={back}>
                {t('tutorial.finish')}
              </button>
            ) : (
              <button
                type="button"
                className="btn primary grow"
                disabled={phase !== 'settled'}
                onClick={() => goStep(stepIndex + 1)}
              >
                {t('tutorial.next')}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
