import { describe, expect, it } from 'vitest';
import { TUTORIAL_OPP, TUTORIAL_STEPS, TUTORIAL_YOU, applyTutorialStep, createTutorialState } from '../src/tutorial/steps.ts';

describe('interactive tutorial steps', () => {
  it('steps cleanly through all 8 scripted engine scenarios', () => {
    const initial = createTutorialState('You', 'Bram');
    expect(TUTORIAL_STEPS).toHaveLength(8);

    const s0 = applyTutorialStep(initial, 0);
    expect(s0.state.round?.turn.lastScore).toBe(64);

    const s1 = applyTutorialStep(initial, 1);
    expect(s1.state.round?.turn.lastScore).toBe(21);

    const s2 = applyTutorialStep(initial, 2);
    expect(s2.state.round?.turn.lastScore).toBe(32);
    expect(s2.state.round?.turn.countedThrows).toBe(0);

    const s3 = applyTutorialStep(initial, 3);
    expect(s3.state.witch?.playerId).toBe(TUTORIAL_YOU);

    const s4 = applyTutorialStep(initial, 4);
    expect(s4.events.some((e) => e.type === 'drink' && e.reason === 'witchDouble')).toBe(true);

    const s5 = applyTutorialStep(initial, 5);
    expect(s5.events.some((e) => e.type === 'drink' && e.reason === 'everyoneElse' && e.playerIds.includes(TUTORIAL_OPP))).toBe(true);

    const s6 = applyTutorialStep(initial, 6);
    expect(s6.events.some((e) => e.type === 'drink' && e.reason === 'coward' && e.playerIds.includes(TUTORIAL_YOU))).toBe(true);

    const s7 = applyTutorialStep(initial, 7);
    expect(s7.events.some((e) => e.type === 'roundEnded' && e.lowest.includes(TUTORIAL_OPP))).toBe(true);
    expect(s7.events.some((e) => e.type === 'drink' && e.reason === 'lowest' && e.playerIds.includes(TUTORIAL_OPP))).toBe(true);
  });
});
