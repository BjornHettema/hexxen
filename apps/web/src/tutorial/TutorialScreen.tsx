import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { get as idbGet } from 'idb-keyval';
import { apply, replay, scoreOf, sipsByPlayer, type Action, type DieFace } from '@hexxen/engine';
import type { Profile, TableConfig } from '../lib/types.ts';
import { badgeChime } from '../lib/sound.ts';
import { useApp } from '../store/app.ts';
import { recordLiveBadges } from '../store/badges.ts';
import { PLAYER_COLORS, useData } from '../store/data.ts';
import { useT } from '../i18n/index.ts';
import { DiceChips, ThrowRing } from '../game/HudParts.tsx';
import { Scoreboard } from '../game/Scoreboard.tsx';
import { EdgeGlows } from '../game/Notifications.tsx';
import { CheckIcon, CloseIcon, EditIcon, PlusIcon } from '../components/BrassIcons.tsx';
import { BadgeMedallion } from '../components/BadgeIcons.tsx';
import { ProfileDialog } from '../components/ProfileDialog.tsx';
import { QrCode } from '../components/QrCode.tsx';
import { TableEditor } from '../components/TableEditor.tsx';
import { DieSvg, TopBar } from '../components/ui.tsx';
import type { PlayerLook } from '../game/players.ts';
import type { Finger, RollResult, SeatInfo, ThrowCommand } from '../three/types.ts';
import { TUTORIAL_OPP, TUTORIAL_STEPS, TUTORIAL_YOU, applyTutorialStep, createTutorialState, type TutorialSession } from './steps.ts';

const Scene = lazy(() => import('../three/Scene.tsx'));

const INTRO_STEPS = 2;
const TOTAL_STEPS = INTRO_STEPS + TUTORIAL_STEPS.length;
const DEMO_QR_URL = 'https://hexxen.bjornhettema.workers.dev/?room=DEMO';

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
  const profiles = useData((s) => s.profiles);
  const quality = useData((s) => s.settings.quality);
  const soundEnabled = useData((s) => s.settings.sound);

  const [flowStep, setFlowStep] = useState(0);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(() => profiles[0]?.id ?? null);
  const [profileDialog, setProfileDialog] = useState<{ open: boolean; profile: Profile | null }>({ open: false, profile: null });
  const [tutorialTable, setTutorialTable] = useState<TableConfig>(TUTORIAL_TABLE);
  const [completedBadge, setCompletedBadge] = useState(false);

  const [session, setSession] = useState<TutorialSession>(() => preThrowSession(t('tutorial.you'), t('tutorial.opponent'), 0));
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

  useEffect(() => {
    let active = true;
    void idbGet<string>('onlineProfileId')
      .then((onlineId) => {
        if (!active || !onlineId) return;
        if (useData.getState().profiles.some((p) => p.id === onlineId)) {
          setSelectedProfileId(onlineId);
        }
      })
      .catch(() => null);
    return () => {
      active = false;
    };
  }, []);

  const selectedProfile =
    (selectedProfileId ? profiles.find((p) => p.id === selectedProfileId) : undefined) ??
    profiles[0] ??
    null;

  const youName = selectedProfile?.name ?? t('tutorial.you');
  const oppName = youName.trim().toLowerCase() === 'bram' ? 'Lotte' : t('tutorial.opponent');
  const youColor = selectedProfile?.color ?? '#e9a84c';
  const oppColor = PLAYER_COLORS.find((c) => c !== youColor) ?? '#4f7d8f';
  const youDiceStyle = selectedProfile?.diceStyle ?? 'standard';
  const youPipStyle = selectedProfile?.pipStyle ?? 'pips';

  const editorPlayers: Profile[] = useMemo(
    () => [
      {
        id: TUTORIAL_YOU,
        name: youName,
        color: youColor,
        diceStyle: youDiceStyle,
        pipStyle: youPipStyle,
        createdAt: 0,
      },
      {
        id: TUTORIAL_OPP,
        name: oppName,
        color: oppColor,
        diceStyle: 'standard',
        pipStyle: 'pips',
        createdAt: 1,
      },
    ],
    [youName, youColor, youDiceStyle, youPipStyle, oppName, oppColor],
  );

  const diceStep = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, flowStep - INTRO_STEPS));
  const step = TUTORIAL_STEPS[diceStep]!;
  const isLast = flowStep === TOTAL_STEPS - 1;
  const score = dice ? scoreOf(dice[0], dice[1]) : null;
  const youLook = { diceStyle: youDiceStyle, pipStyle: youPipStyle };

  const players: Record<string, PlayerLook> = useMemo(
    () => ({
      [TUTORIAL_YOU]: {
        id: TUTORIAL_YOU,
        name: youName,
        color: youColor,
        diceStyle: youDiceStyle,
        pipStyle: youPipStyle,
        coasterId: selectedProfile?.coasterId ?? 'classic-brass',
        ...(selectedProfile?.coasterShape ? { coasterShape: selectedProfile.coasterShape } : {}),
        ...(selectedProfile?.coasterPhoto ? { coasterPhoto: selectedProfile.coasterPhoto } : {}),
      },
      [TUTORIAL_OPP]: {
        id: TUTORIAL_OPP,
        name: oppName,
        color: oppColor,
        diceStyle: 'standard',
        pipStyle: 'pips',
        coasterId: 'tavern-hops',
      },
    }),
    [youName, youColor, youDiceStyle, youPipStyle, selectedProfile?.coasterId, selectedProfile?.coasterShape, selectedProfile?.coasterPhoto, oppName, oppColor],
  );

  const seats: SeatInfo[] = useMemo(
    () => [
      {
        id: TUTORIAL_YOU,
        name: youName,
        color: youColor,
        t: tutorialTable.seats[TUTORIAL_YOU] ?? 0,
        isWitch: session.state.witch?.playerId === TUTORIAL_YOU,
        coasterId: selectedProfile?.coasterId ?? 'classic-brass',
        ...(selectedProfile?.coasterShape ? { coasterShape: selectedProfile.coasterShape } : {}),
        ...(selectedProfile?.coasterPhoto ? { coasterPhoto: selectedProfile.coasterPhoto } : {}),
      },
      {
        id: TUTORIAL_OPP,
        name: oppName,
        color: oppColor,
        t: tutorialTable.seats[TUTORIAL_OPP] ?? 0.5,
        isWitch: session.state.witch?.playerId === TUTORIAL_OPP,
        coasterId: 'tavern-hops',
      },
    ],
    [
      youName,
      youColor,
      tutorialTable.seats,
      session.state.witch?.playerId,
      selectedProfile?.coasterId,
      selectedProfile?.coasterShape,
      selectedProfile?.coasterPhoto,
      oppName,
      oppColor,
    ],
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
    const next = applyTutorialStep(base, diceStep);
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
    if (flowStep < INTRO_STEPS) return;
    const idx = flowStep - INTRO_STEPS;
    scheduleAutoRoll(TUTORIAL_STEPS[idx]!.dice, false);
    return () => {
      if (rollTimer.current !== null) {
        window.clearTimeout(rollTimer.current);
        rollTimer.current = null;
      }
    };
  }, [flowStep, quality]);

  const onRolled = (_res: RollResult) => {
    settleStep(diceStep === 0 && rerolled);
  };

  const goDiceStep = (nextDiceIdx: number) => {
    setFlowStep(INTRO_STEPS + nextDiceIdx);
    setSession(preThrowSession(youName, oppName, nextDiceIdx));
    setPhase('hand');
    setDice(null);
    setSelected([false, false]);
    setInHand([true, true]);
    setRerolled(false);
  };

  const handleBackStep = () => {
    if (flowStep === INTRO_STEPS) {
      setFlowStep(1);
      return;
    }
    if (flowStep > INTRO_STEPS) {
      goDiceStep(diceStep - 1);
    }
  };

  const handleFinish = () => {
    const added = selectedProfile ? recordLiveBadges(selectedProfile.id, ['apprentice']) : [];
    if (added.includes('apprentice')) {
      if (soundEnabled) badgeChime();
      setCompletedBadge(true);
      return;
    }
    back();
  };

  const toggleDie = (i: 0 | 1) => {
    if (phase !== 'settled' || diceStep !== 0 || i !== 1) return;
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

  if (flowStep === 0) {
    return (
      <main className="screen tutorial-setup-screen">
        <TopBar title={t('tutorial.title')} onBack={back} />
        <section className="oak-section">
          <span className="kicker">{t('tutorial.step', { n: 1, total: TOTAL_STEPS })}</span>
          <h2 style={{ margin: 0, fontFamily: 'var(--serif)', color: 'var(--enamel-amber-hi)' }}>
            {t('tutorial.p1.title')}
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            {t('tutorial.p1.body')}
          </p>
        </section>

        <section className="oak-section">
          {profiles.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              {t('tutorial.p1.empty')}
            </p>
          ) : (
            <ul className="list" role="radiogroup" aria-label={t('tutorial.p1.title')}>
              {profiles.map((p) => {
                const on = selectedProfile?.id === p.id;
                return (
                  <li key={p.id} className="row" style={{ gap: 8, alignItems: 'center' }}>
                    <button
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className="player-row selectable grow"
                      style={{ width: 'auto' }}
                      onClick={() => setSelectedProfileId(p.id)}
                    >
                      <span className="dot" style={{ background: p.color }} aria-hidden="true" />
                      <span className="grow" style={{ textAlign: 'left', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {p.name}
                      </span>
                      <DieSvg value={5} style={p.diceStyle} pips={p.pipStyle} size={28} />
                      <span aria-hidden="true" style={{ width: 22, display: 'grid', placeItems: 'center', color: 'var(--enamel-amber-hi)' }}>
                        {on ? <CheckIcon size={18} /> : null}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={t('profiles.editNamed', { name: p.name })}
                      onClick={() => setProfileDialog({ open: true, profile: p })}
                    >
                      <EditIcon size={18} />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <button
            type="button"
            className="btn block"
            onClick={() => setProfileDialog({ open: true, profile: null })}
          >
            <PlusIcon size={18} />
            {t('profiles.new')}
          </button>
        </section>

        <div className="grow" />
        <div className="bottom-actions">
          <button
            type="button"
            className="btn primary big block"
            disabled={!selectedProfile}
            onClick={() => setFlowStep(1)}
          >
            {t('tutorial.next')}
          </button>
        </div>

        <ProfileDialog
          open={profileDialog.open}
          profile={profileDialog.profile}
          onClose={(saved) => {
            setProfileDialog({ open: false, profile: null });
            if (saved) setSelectedProfileId(saved.id);
          }}
        />
      </main>
    );
  }

  if (flowStep === 1) {
    return (
      <main className="screen tutorial-setup-screen">
        <TopBar title={t('tutorial.title')} onBack={back} />
        <section className="oak-section">
          <span className="kicker">{t('tutorial.step', { n: 2, total: TOTAL_STEPS })}</span>
          <h2 style={{ margin: 0, fontFamily: 'var(--serif)', color: 'var(--enamel-amber-hi)' }}>
            {t('tutorial.p2.title')}
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            {t('tutorial.p2.body')}
          </p>
        </section>

        <section className="well play-qr-bar" aria-label={t('online.codeLabel')}>
          <div className="qr-mini-btn" aria-hidden="true">
            <QrCode text={DEMO_QR_URL} label={t('online.scan')} />
          </div>
          <div className="play-qr-meta">
            <span className="kicker">{t('online.codeLabel')}</span>
            <strong className="room-code">DEMO</strong>
            <span className="muted small">{t('tutorial.p2.demoHint')}</span>
          </div>
        </section>

        <section className="oak-section">
          <TableEditor
            table={tutorialTable}
            players={editorPlayers}
            onSeatsChange={(seats) => setTutorialTable((cur) => ({ ...cur, seats }))}
            onResize={(patch) => setTutorialTable((cur) => ({ ...cur, ...patch }))}
          />
          <p className="muted small" style={{ margin: 0, textAlign: 'center' }}>
            {t('setup.table.dragHint')}
          </p>
        </section>

        <div className="grow" />
        <div className="bottom-actions">
          <button type="button" className="btn" onClick={() => setFlowStep(0)}>
            {t('common.back')}
          </button>
          <button type="button" className="btn primary grow" onClick={() => goDiceStep(0)}>
            {t('tutorial.next')}
          </button>
        </div>
      </main>
    );
  }

  return (
    <div className="game tutorial-screen">
      {quality !== 'off' ? (
        <div style={{ position: 'absolute', inset: 0 }}>
          <Suspense fallback={null}>
            <Scene
              key={sceneKey}
              table={tutorialTable}
              seats={seats}
              viewerId={TUTORIAL_YOU}
              camMode="seat"
              phase={phase}
              inHand={inHand}
              selected={selected}
              diceStyle={youDiceStyle}
              pipStyle={youPipStyle}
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
        <EdgeGlows ids={glowIds} ctx={{ table: tutorialTable, viewerId: TUTORIAL_YOU, players }} />
      )}

      <div className="hud-bottom tutorial-coach">
        <div className="well stack" style={{ gap: 10 }}>
          <div className="row" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
            <span className="kicker">{t('tutorial.step', { n: flowStep + 1, total: TOTAL_STEPS })}</span>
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
                  {...(diceStep === 0 ? { onToggle: toggleDie } : {})}
                  small
                />
                <div className={`result ${score === 21 ? 'mex-result' : ''}`} style={{ fontSize: '2.2rem' }}>
                  {score}
                </div>
              </div>
              {diceStep === 0 && !rerolled && (
                <div className="action-row">
                  <button
                    type="button"
                    className="btn pass-btn"
                    disabled={selectedCount === 1}
                    onClick={() => goDiceStep(1)}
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
            <button type="button" className="btn" onClick={handleBackStep}>
              {t('common.back')}
            </button>
            {isLast ? (
              <button type="button" className="btn primary grow" disabled={phase !== 'settled'} onClick={handleFinish}>
                {t('tutorial.finish')}
              </button>
            ) : (
              <button
                type="button"
                className="btn primary grow"
                disabled={phase !== 'settled'}
                onClick={() => goDiceStep(diceStep + 1)}
              >
                {t('tutorial.next')}
              </button>
            )}
          </div>
        </div>
      </div>

      {completedBadge && (
        <div className="tutorial-complete-overlay" role="dialog" aria-modal="true" aria-labelledby="tutorial-badge-title">
          <div className="well stack tutorial-complete-card">
            <BadgeMedallion id="apprentice" unlocked shimmer size={72} />
            <span className="kicker">{t('tutorial.badgeUnlocked')}</span>
            <h2 id="tutorial-badge-title" style={{ margin: 0, fontFamily: 'var(--serif)', color: 'var(--enamel-amber-hi)' }}>
              {t('badges.apprentice.title')}
            </h2>
            <p className="small muted" style={{ margin: 0 }}>
              {t('badges.apprentice.flavor')}
            </p>
            <p className="small" style={{ margin: 0 }}>
              {t('tutorial.badgeAwardedTo', { name: youName })}
            </p>
            <button type="button" className="btn primary big block" onClick={back}>
              {t('tutorial.done')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
