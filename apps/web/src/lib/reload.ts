import { INVITE_KEY_PATTERN } from '@hexxen/room';

const RELOAD_GUARD_KEY = 'hexxen:autoReloadAt';
const RELOAD_GUARD_MS = 15_000;

export function reloadApp(targetUrl?: string): void {
  const doReload = () => {
    if (targetUrl) window.location.replace(targetUrl);
    else window.location.reload();
  };
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
    doReload();
    return;
  }
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    doReload();
  };
  const timeout = setTimeout(finish, 4000);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    clearTimeout(timeout);
    finish();
  }, { once: true });
  void navigator.serviceWorker
    .getRegistration()
    .then(async (reg) => {
      if (!reg) {
        clearTimeout(timeout);
        finish();
        return;
      }
      try {
        await reg.update();
      } catch {
        clearTimeout(timeout);
        finish();
        return;
      }
      if (reg.waiting) {
        reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        return;
      }
      const installing = reg.installing;
      if (!installing) {
        clearTimeout(timeout);
        finish();
        return;
      }
      await new Promise<void>((resolve) => {
        installing.addEventListener('statechange', () => {
          if (installing.state === 'activated' || installing.state === 'redundant') resolve();
        });
      });
      clearTimeout(timeout);
      finish();
    })
    .catch(() => {
      clearTimeout(timeout);
      finish();
    });
}

export function autoRefreshForBuildMismatch(roomCode?: string | null, inviteKey?: string | null): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const last = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) ?? '0');
    if (Date.now() - last < RELOAD_GUARD_MS) return false;
    sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
  } catch {
    return false;
  }
  const url = new URL(window.location.href);
  if (roomCode && /^[A-HJ-NP-Z]{4}$/.test(roomCode.toUpperCase())) {
    url.searchParams.set('room', roomCode.toUpperCase());
    if (inviteKey && INVITE_KEY_PATTERN.test(inviteKey)) url.searchParams.set('k', inviteKey);
  }
  reloadApp(url.pathname + url.search + url.hash);
  return true;
}

export async function checkBuildFreshness(roomCode?: string | null, inviteKey?: string | null): Promise<boolean> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return false;
  try {
    const res = await fetch(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') ?? '';
    if (!ct.includes('json')) return false;
    const data = (await res.json()) as { buildId?: unknown };
    if (typeof data.buildId === 'string' && data.buildId && data.buildId !== __APP_BUILD_ID__) {
      return autoRefreshForBuildMismatch(roomCode, inviteKey);
    }
    return false;
  } catch {
    return false;
  }
}

export async function hardReloadCaches(): Promise<void> {
  if (typeof window === 'undefined') return;
  const tasks: Array<Promise<unknown>> = [];
  if (typeof caches !== 'undefined') {
    tasks.push(
      caches
        .keys()
        .then((keys) => Promise.all(keys.map((k) => caches.delete(k))))
        .catch(() => undefined),
    );
  }
  if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
    tasks.push(
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs.map((r) => r.unregister())))
        .catch(() => undefined),
    );
  }
  try {
    await Promise.all(tasks);
  } finally {
    window.location.reload();
  }
}

