import { apply, replay, type Action, type DieFace, type GameEvent, type GameState } from '@hexxen/engine';
import type { Key } from '../i18n/index.ts';

export interface TutorialStepSpec {
  id: string;
  titleKey: Key;
  bodyKey: Key;
  dice: [DieFace, DieFace];
  plaque?: string;
  highlight?: 'hold' | '21' | '32' | 'witch' | 'witchDouble' | '31' | 'coward' | 'roundEnd';
}

export const TUTORIAL_YOU = 'tut-you';
export const TUTORIAL_OPP = 'tut-bram';

export const TUTORIAL_STEPS: readonly TutorialStepSpec[] = [
  { id: 'hold', titleKey: 'tutorial.s1.title', bodyKey: 'tutorial.s1.body', dice: [6, 4], highlight: 'hold' },
  { id: '21', titleKey: 'tutorial.s2.title', bodyKey: 'tutorial.s2.body', dice: [2, 1], plaque: '/art/plaque-07-twentyone.webp', highlight: '21' },
  { id: '32', titleKey: 'tutorial.s3.title', bodyKey: 'tutorial.s3.body', dice: [3, 2], highlight: '32' },
  { id: 'witch', titleKey: 'tutorial.s4.title', bodyKey: 'tutorial.s4.body', dice: [1, 1], plaque: '/art/plaque-01-witch.webp', highlight: 'witch' },
  { id: 'witchDouble', titleKey: 'tutorial.s5.title', bodyKey: 'tutorial.s5.body', dice: [4, 4], plaque: '/art/plaque-01-witch.webp', highlight: 'witchDouble' },
  { id: '31', titleKey: 'tutorial.s6.title', bodyKey: 'tutorial.s6.body', dice: [3, 1], plaque: '/art/plaque-03-thirtyone.webp', highlight: '31' },
  { id: 'coward', titleKey: 'tutorial.s7.title', bodyKey: 'tutorial.s7.body', dice: [5, 3], plaque: '/art/plaque-02-coward.webp', highlight: 'coward' },
  { id: 'roundEnd', titleKey: 'tutorial.s8.title', bodyKey: 'tutorial.s8.body', dice: [5, 3], plaque: '/art/plaque-05-lowest.webp', highlight: 'roundEnd' },
];

export interface TutorialSession {
  stepIndex: number;
  state: GameState;
  events: GameEvent[];
}

export function createTutorialState(youName: string, oppName: string): TutorialSession {
  const actions: Action[] = [
    { type: 'addPlayer', id: TUTORIAL_YOU, name: youName },
    { type: 'addPlayer', id: TUTORIAL_OPP, name: oppName },
    { type: 'setSeatOrder', seatOrder: [TUTORIAL_YOU, TUTORIAL_OPP] },
    { type: 'startRound', starterId: TUTORIAL_YOU },
  ];
  const { state, events } = replay(actions);
  return { stepIndex: 0, state, events };
}

export function applyTutorialStep(session: TutorialSession, targetStep: number): TutorialSession {
  const youName = session.state.players[TUTORIAL_YOU]?.name ?? 'You';
  const oppName = session.state.players[TUTORIAL_OPP]?.name ?? 'Bram';
  const actions: Action[] = [
    { type: 'addPlayer', id: TUTORIAL_YOU, name: youName },
    { type: 'addPlayer', id: TUTORIAL_OPP, name: oppName },
    { type: 'setSeatOrder', seatOrder: [TUTORIAL_YOU, TUTORIAL_OPP] },
    { type: 'startRound', starterId: TUTORIAL_YOU },
  ];
  let state = replay(actions).state;
  const events: GameEvent[] = [];

  const run = (action: Action) => {
    const res = apply(state, action);
    state = res.state;
    events.push(...res.events);
  };

  if (targetStep === 0) {
    run({ type: 'throw', dice: [6, 4] });
    return { stepIndex: 0, state, events };
  }
  if (targetStep === 1) {
    run({ type: 'throw', dice: [2, 1] });
    return { stepIndex: 1, state, events };
  }
  if (targetStep === 2) {
    run({ type: 'throw', dice: [3, 2] });
    return { stepIndex: 2, state, events };
  }
  if (targetStep === 3) {
    run({ type: 'throw', dice: [1, 1] });
    return { stepIndex: 3, state, events };
  }
  if (targetStep === 4) {
    run({ type: 'throw', dice: [1, 1] });
    events.length = 0;
    run({ type: 'throw', dice: [4, 4] });
    return { stepIndex: 4, state, events };
  }
  if (targetStep === 5) {
    run({ type: 'throw', dice: [3, 1] });
    return { stepIndex: 5, state, events };
  }
  if (targetStep === 6) {
    run({ type: 'throw', dice: [5, 3] });
    events.length = 0;
    run({ type: 'stop' });
    return { stepIndex: 6, state, events };
  }

  run({ type: 'throw', dice: [2, 1] });
  run({ type: 'stop' });
  events.length = 0;
  run({ type: 'throw', dice: [5, 3] });
  run({ type: 'stop' });
  return { stepIndex: TUTORIAL_STEPS.length - 1, state, events };
}
