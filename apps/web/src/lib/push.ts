import type { PushSubData } from '@hexxen/room';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buffer = new ArrayBuffer(raw.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosNonStandalone(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ios = /iP(hone|ad|od)/i.test(navigator.userAgent);
  const standalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return ios && !standalone;
}

function serializeSub(sub: PushSubscription): PushSubData | null {
  const json = sub.toJSON();
  const p256dh = json.keys?.p256dh;
  const auth = json.keys?.auth;
  if (!json.endpoint || !p256dh || !auth) return null;
  return { endpoint: json.endpoint, keys: { p256dh, auth } };
}

export async function getPushSubscription(): Promise<PushSubData | null> {
  if (!pushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    return sub ? serializeSub(sub) : null;
  } catch {
    return null;
  }
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

export async function subscribePush(): Promise<{ ok: true; subscription: PushSubData } | { ok: false; reason: 'unsupported' | 'denied' | 'error' }> {
  if (!pushSupported()) return { ok: false, reason: 'unsupported' };
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') return { ok: false, reason: 'denied' };
    const keyRes = await fetch('/api/push/vapid-key');
    if (!keyRes.ok) return { ok: false, reason: 'error' };
    const data = (await keyRes.json()) as { enabled?: boolean; publicKey?: string };
    if (!data.enabled || !data.publicKey) return { ok: false, reason: 'error' };
    const appKey = urlBase64ToUint8Array(data.publicKey);
    const reg = await navigator.serviceWorker.ready;
    let existing = await reg.pushManager.getSubscription();
    if (existing) {
      const currentKey = existing.options?.applicationServerKey
        ? new Uint8Array(existing.options.applicationServerKey)
        : null;
      if (!currentKey || !sameBytes(currentKey, appKey)) {
        await existing.unsubscribe();
        existing = null;
      }
    }
    const sub =
      existing ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appKey,
      }));
    const serialized = serializeSub(sub);
    if (!serialized) return { ok: false, reason: 'error' };
    return { ok: true, subscription: serialized };
  } catch {
    return { ok: false, reason: 'error' };
  }
}

export async function unsubscribePush(): Promise<void> {
  if (!pushSupported()) return;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch {
    return;
  }
}
