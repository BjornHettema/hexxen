import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { Finger } from '../src/three/types.ts';

interface EffectRecord {
  deps: readonly unknown[] | undefined;
  cleanup: (() => void) | void;
}

const hookState = {
  refs: [] as { current: unknown }[],
  refIndex: 0,
  effects: [] as EffectRecord[],
  effectIndex: 0,
  reset() {
    this.refs = [];
    this.refIndex = 0;
    this.effects = [];
    this.effectIndex = 0;
  },
  beginRender() {
    this.refIndex = 0;
    this.effectIndex = 0;
  },
};

vi.mock('react', () => ({
  useRef<T>(initial: T) {
    const idx = hookState.refIndex++;
    if (!hookState.refs[idx]) hookState.refs[idx] = { current: initial };
    return hookState.refs[idx] as { current: T };
  },
  useEffect(fn: () => (() => void) | void, deps?: readonly unknown[]) {
    const idx = hookState.effectIndex++;
    const prev = hookState.effects[idx];
    const changed =
      !prev ||
      !deps ||
      !prev.deps ||
      deps.length !== prev.deps.length ||
      deps.some((d, i) => !Object.is(d, prev.deps![i]));
    if (changed) {
      prev?.cleanup?.();
      hookState.effects[idx] = { deps, cleanup: fn() };
    }
  },
}));

vi.mock('../src/lib/sound.ts', () => ({
  unlockAudio: vi.fn(),
}));

import { useSwipe, type SwipeThrow } from '../src/game/useSwipe.ts';

interface FakeTarget {
  getBoundingClientRect: () => { left: number; top: number; width: number; height: number };
  setPointerCapture: ReturnType<typeof vi.fn>;
  hasPointerCapture: ReturnType<typeof vi.fn>;
  releasePointerCapture: ReturnType<typeof vi.fn>;
}

function makeTarget(opts?: { width?: number; height?: number; throwOnCapture?: boolean }): FakeTarget {
  const captured = new Set<number>();
  return {
    getBoundingClientRect: () => ({
      left: 0,
      top: 0,
      width: opts?.width ?? 360,
      height: opts?.height ?? 720,
    }),
    setPointerCapture: vi.fn((id: number) => {
      if (opts?.throwOnCapture) {
        const err = new Error('No active pointer with the given id is found.');
        err.name = 'NotFoundError';
        throw err;
      }
      captured.add(id);
    }),
    hasPointerCapture: vi.fn((id: number) => captured.has(id)),
    releasePointerCapture: vi.fn((id: number) => {
      captured.delete(id);
    }),
  };
}

function makePointerEvent(
  target: FakeTarget,
  opts: { pointerId: number; clientX: number; clientY: number; timeStamp: number; button?: number },
): ReactPointerEvent<HTMLElement> {
  const native = {
    pointerId: opts.pointerId,
    clientX: opts.clientX,
    clientY: opts.clientY,
    timeStamp: opts.timeStamp,
    button: opts.button ?? 0,
  };
  return {
    ...native,
    currentTarget: target as unknown as HTMLElement,
    nativeEvent: native as unknown as PointerEvent,
  } as ReactPointerEvent<HTMLElement>;
}

function renderSwipe(enabled: boolean, finger: { current: Finger }, onThrow: (s: SwipeThrow) => void) {
  hookState.beginRender();
  return useSwipe(enabled, finger, onThrow);
}

describe('useSwipe', () => {
  beforeEach(() => {
    hookState.reset();
  });

  it('triggers a throw on a normal upward flick', () => {
    const finger = { current: { active: false, x: 0, y: 0 } };
    const onThrow = vi.fn();
    const target = makeTarget();
    const swipe = renderSwipe(true, finger, onThrow);

    swipe.onPointerDown(makePointerEvent(target, { pointerId: 1, clientX: 180, clientY: 500, timeStamp: 100 }));
    expect(finger.current.active).toBe(true);
    expect(target.setPointerCapture).toHaveBeenCalledWith(1);

    swipe.onPointerMove(makePointerEvent(target, { pointerId: 1, clientX: 190, clientY: 360, timeStamp: 120 }));
    swipe.onPointerUp(makePointerEvent(target, { pointerId: 1, clientX: 200, clientY: 220, timeStamp: 140 }));

    expect(finger.current.active).toBe(false);
    expect(target.releasePointerCapture).toHaveBeenCalledWith(1);
    expect(onThrow).toHaveBeenCalledTimes(1);
    const arg = onThrow.mock.calls[0]![0] as SwipeThrow;
    expect(arg.vy).toBeLessThan(-450);
    expect(arg.strength).toBeGreaterThan(0);
  });

  it('catches NotFoundError from setPointerCapture without crashing the swipe', () => {
    const finger = { current: { active: false, x: 0, y: 0 } };
    const onThrow = vi.fn();
    const target = makeTarget({ throwOnCapture: true });
    const swipe = renderSwipe(true, finger, onThrow);

    expect(() =>
      swipe.onPointerDown(makePointerEvent(target, { pointerId: 7, clientX: 180, clientY: 520, timeStamp: 10 })),
    ).not.toThrow();
    expect(finger.current.active).toBe(true);

    swipe.onPointerMove(makePointerEvent(target, { pointerId: 7, clientX: 180, clientY: 380, timeStamp: 30 }));
    swipe.onPointerUp(makePointerEvent(target, { pointerId: 7, clientX: 180, clientY: 240, timeStamp: 50 }));

    expect(onThrow).toHaveBeenCalledTimes(1);
  });

  it('ignores a second pointer during drag and lift', () => {
    const finger = { current: { active: false, x: 0, y: 0 } };
    const onThrow = vi.fn();
    const target = makeTarget();
    const swipe = renderSwipe(true, finger, onThrow);

    swipe.onPointerDown(makePointerEvent(target, { pointerId: 1, clientX: 110, clientY: 520, timeStamp: 0 }));
    swipe.onPointerMove(makePointerEvent(target, { pointerId: 1, clientX: 112, clientY: 518, timeStamp: 16 }));
    const savedX = finger.current.x;
    const savedY = finger.current.y;

    swipe.onPointerDown(makePointerEvent(target, { pointerId: 2, clientX: 250, clientY: 240, timeStamp: 32 }));
    swipe.onPointerMove(makePointerEvent(target, { pointerId: 2, clientX: 248, clientY: 200, timeStamp: 48 }));
    swipe.onPointerUp(makePointerEvent(target, { pointerId: 2, clientX: 248, clientY: 120, timeStamp: 64 }));

    expect(onThrow).not.toHaveBeenCalled();
    expect(finger.current.active).toBe(true);
    expect(finger.current.x).toBe(savedX);
    expect(finger.current.y).toBe(savedY);
    expect(target.setPointerCapture).toHaveBeenCalledTimes(1);

    swipe.onPointerUp(makePointerEvent(target, { pointerId: 1, clientX: 112, clientY: 518, timeStamp: 80 }));
    expect(finger.current.active).toBe(false);
    expect(onThrow).not.toHaveBeenCalled();
  });

  it('resets active swipe state when enabled flips to false mid-swipe', () => {
    const finger = { current: { active: false, x: 0, y: 0 } };
    const onThrow = vi.fn();
    const target = makeTarget();
    let swipe = renderSwipe(true, finger, onThrow);

    swipe.onPointerDown(makePointerEvent(target, { pointerId: 3, clientX: 180, clientY: 540, timeStamp: 100 }));
    swipe.onPointerMove(makePointerEvent(target, { pointerId: 3, clientX: 180, clientY: 420, timeStamp: 120 }));
    expect(finger.current.active).toBe(true);

    swipe = renderSwipe(false, finger, onThrow);
    expect(finger.current.active).toBe(false);

    swipe.onPointerUp(makePointerEvent(target, { pointerId: 3, clientX: 180, clientY: 200, timeStamp: 140 }));
    expect(onThrow).not.toHaveBeenCalled();

    swipe = renderSwipe(true, finger, onThrow);
    swipe.onPointerDown(makePointerEvent(target, { pointerId: 4, clientX: 180, clientY: 520, timeStamp: 200 }));
    swipe.onPointerMove(makePointerEvent(target, { pointerId: 4, clientX: 180, clientY: 360, timeStamp: 220 }));
    swipe.onPointerUp(makePointerEvent(target, { pointerId: 4, clientX: 180, clientY: 200, timeStamp: 240 }));
    expect(onThrow).toHaveBeenCalledTimes(1);
  });

  it('skips NDC updates when target bounding rect has zero width or height', () => {
    const finger = { current: { active: false, x: 0.25, y: -0.5 } };
    const onThrow = vi.fn();
    const target = makeTarget({ width: 0, height: 0 });
    const swipe = renderSwipe(true, finger, onThrow);

    swipe.onPointerDown(makePointerEvent(target, { pointerId: 9, clientX: 100, clientY: 200, timeStamp: 10 }));
    expect(Number.isFinite(finger.current.x)).toBe(true);
    expect(Number.isFinite(finger.current.y)).toBe(true);
    expect(finger.current.x).toBe(0.25);
    expect(finger.current.y).toBe(-0.5);
  });
});
