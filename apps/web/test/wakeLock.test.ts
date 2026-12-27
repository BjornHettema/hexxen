import { describe, expect, it, vi } from 'vitest';
import { createWakeLockController, type WakeLockEnv, type WakeLockSentinelLike } from '../src/lib/wakeLock.ts';

function makeSentinel() {
  const listeners = new Set<() => void>();
  let released = false;
  const release = vi.fn(async () => {
    released = true;
    for (const fn of [...listeners]) fn();
  });
  const sentinel: WakeLockSentinelLike = {
    get released() {
      return released;
    },
    release,
    addEventListener(_type, fn) {
      listeners.add(fn);
    },
    removeEventListener(_type, fn) {
      listeners.delete(fn);
    },
  };
  return {
    sentinel,
    release,
    emitRelease() {
      released = true;
      for (const fn of [...listeners]) fn();
    },
  };
}

function makeEnv(initialVisibility = 'visible') {
  let visibility = initialVisibility;
  const visListeners = new Set<() => void>();
  const sentinels: ReturnType<typeof makeSentinel>[] = [];
  const request = vi.fn(async () => {
    const s = makeSentinel();
    sentinels.push(s);
    return s.sentinel;
  });
  const env: WakeLockEnv = {
    request,
    getVisibility: () => visibility,
    onVisibilityChange: (listener) => {
      visListeners.add(listener);
      return () => visListeners.delete(listener);
    },
  };
  return {
    env,
    request,
    sentinels,
    setVisibility(next: string) {
      visibility = next;
      for (const fn of [...visListeners]) fn();
    },
  };
}

describe('createWakeLockController', () => {
  it('acquires when active and visible, and releases when deactivated', async () => {
    const mock = makeEnv('visible');
    const ctrl = createWakeLockController(mock.env);

    ctrl.setActive(true);
    await Promise.resolve();
    await Promise.resolve();

    expect(mock.request).toHaveBeenCalledTimes(1);
    expect(ctrl.hasLock()).toBe(true);

    ctrl.setActive(false);
    expect(mock.sentinels[0]!.release).toHaveBeenCalledTimes(1);
    expect(ctrl.hasLock()).toBe(false);
  });

  it('waits until visible before acquiring and re-acquires after sentinel release', async () => {
    const mock = makeEnv('hidden');
    const ctrl = createWakeLockController(mock.env);

    ctrl.setActive(true);
    await Promise.resolve();
    expect(mock.request).toHaveBeenCalledTimes(0);

    mock.setVisibility('visible');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(mock.request).toHaveBeenCalledTimes(1);
    expect(ctrl.hasLock()).toBe(true);

    mock.sentinels[0]!.emitRelease();
    expect(ctrl.hasLock()).toBe(false);

    mock.setVisibility('hidden');
    mock.setVisibility('visible');
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
    expect(mock.request).toHaveBeenCalledTimes(2);
    expect(ctrl.hasLock()).toBe(true);
  });

  it('releases sentinel immediately if deactivated while request is pending', async () => {
    let resolvePending: (s: WakeLockSentinelLike) => void = () => undefined;
    const pending = makeSentinel();
    const env: WakeLockEnv = {
      request: () =>
        new Promise<WakeLockSentinelLike>((resolve) => {
          resolvePending = resolve;
        }),
      getVisibility: () => 'visible',
      onVisibilityChange: () => () => undefined,
    };

    const ctrl = createWakeLockController(env);
    ctrl.setActive(true);
    ctrl.setActive(false);
    resolvePending(pending.sentinel);
    await Promise.resolve();
    await Promise.resolve();

    expect(pending.release).toHaveBeenCalledTimes(1);
    expect(ctrl.hasLock()).toBe(false);
  });

  it('handles unsupported environments and rejected wake lock requests silently', async () => {
    const unsupported = createWakeLockController(null);
    unsupported.setActive(true);
    expect(unsupported.hasLock()).toBe(false);
    unsupported.destroy();

    const rejectingEnv: WakeLockEnv = {
      request: async () => {
        throw new Error('NotAllowedError');
      },
      getVisibility: () => 'visible',
      onVisibilityChange: () => () => undefined,
    };
    const ctrl = createWakeLockController(rejectingEnv);
    ctrl.setActive(true);
    await Promise.resolve();
    await Promise.resolve();
    expect(ctrl.hasLock()).toBe(false);
  });
});
