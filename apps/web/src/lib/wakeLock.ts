import { useEffect } from 'react';

export interface WakeLockSentinelLike {
  released?: boolean;
  release: () => Promise<void>;
  addEventListener: (type: 'release', listener: () => void) => void;
  removeEventListener?: (type: 'release', listener: () => void) => void;
}

export interface WakeLockEnv {
  request?: () => Promise<WakeLockSentinelLike>;
  getVisibility: () => string;
  onVisibilityChange: (listener: () => void) => () => void;
}

export interface WakeLockController {
  setActive: (active: boolean) => void;
  destroy: () => void;
  hasLock: () => boolean;
}

function defaultEnv(): WakeLockEnv | null {
  if (typeof navigator === 'undefined' || typeof document === 'undefined') return null;
  const wl = (navigator as Navigator & { wakeLock?: { request?: (type: 'screen') => Promise<WakeLockSentinelLike> } }).wakeLock;
  const request = typeof wl?.request === 'function' ? () => wl.request!('screen') : undefined;
  return {
    ...(request ? { request } : {}),
    getVisibility: () => document.visibilityState,
    onVisibilityChange: (listener) => {
      document.addEventListener('visibilitychange', listener);
      return () => document.removeEventListener('visibilitychange', listener);
    },
  };
}

export function createWakeLockController(env: WakeLockEnv | null = defaultEnv()): WakeLockController {
  let active = false;
  let destroyed = false;
  let sentinel: WakeLockSentinelLike | null = null;
  let inFlight: Promise<void> | null = null;
  let currentOnRelease: (() => void) | null = null;

  const detach = () => {
    const s = sentinel;
    const onRel = currentOnRelease;
    sentinel = null;
    currentOnRelease = null;
    if (s && onRel) s.removeEventListener?.('release', onRel);
    return s;
  };

  const releaseNow = () => {
    const s = detach();
    if (s) void s.release().catch(() => undefined);
  };

  const acquire = () => {
    if (destroyed || !active || sentinel || inFlight || !env?.request) return;
    if (env.getVisibility() !== 'visible') return;
    const task = env
      .request()
      .then((next) => {
        if (destroyed || !active || env.getVisibility() !== 'visible') {
          void next.release().catch(() => undefined);
          return;
        }
        if (sentinel) {
          void next.release().catch(() => undefined);
          return;
        }
        const onRel = () => {
          if (sentinel === next) {
            sentinel = null;
            currentOnRelease = null;
          }
        };
        sentinel = next;
        currentOnRelease = onRel;
        next.addEventListener('release', onRel);
      })
      .catch(() => undefined)
      .finally(() => {
        inFlight = null;
      });
    inFlight = task;
  };

  const unsub = env
    ? env.onVisibilityChange(() => {
        if (env.getVisibility() === 'visible') acquire();
      })
    : () => undefined;

  return {
    setActive(nextActive: boolean) {
      active = nextActive;
      if (active) acquire();
      else releaseNow();
    },
    destroy() {
      destroyed = true;
      active = false;
      unsub();
      releaseNow();
    },
    hasLock() {
      return sentinel !== null && !sentinel.released;
    },
  };
}

export function useScreenWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const ctrl = createWakeLockController();
    ctrl.setActive(true);
    return () => ctrl.destroy();
  }, [active]);
}
