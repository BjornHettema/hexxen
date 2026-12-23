import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

function loadPushSw() {
  const listeners = new Map<string, (event: unknown) => void>();
  const closed: string[] = [];
  const shown: Array<{ title: string; options: Record<string, unknown> }> = [];
  const showNotification = vi.fn(async (title: string, options: Record<string, unknown>) => {
    shown.push({ title, options });
  });
  const getNotifications = vi.fn(async ({ tag }: { tag: string }) => [
    { tag, close: () => closed.push(tag) },
  ]);
  const selfMock = {
    location: { origin: 'https://hexxen.test' },
    registration: { getNotifications, showNotification },
    clients: { matchAll: vi.fn(async () => []), openWindow: vi.fn(async () => undefined) },
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
  };
  const code = readFileSync(resolve(__dirname, '../public/push-sw.js'), 'utf8');
  vm.runInNewContext(code, { self: selfMock, Date });
  return { listeners, closed, shown, getNotifications, showNotification };
}

describe('push-sw heads-up notifications', () => {
  it('closes prior same-tag notifications and shows renotifying vibrating alert', async () => {
    const sw = loadPushSw();
    const pushHandler = sw.listeners.get('push');
    expect(pushHandler).toBeDefined();

    let waitPromise: Promise<unknown> = Promise.resolve();
    pushHandler!({
      data: {
        json: () => ({
          title: 'Hexxen',
          body: 'Your turn!',
          tag: 'hexxen-ABCD-turn',
          url: '/?room=ABCD',
        }),
        text: () => '',
      },
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });
    await waitPromise;

    expect(sw.getNotifications).toHaveBeenCalledWith({ tag: 'hexxen-ABCD-turn' });
    expect(sw.closed).toEqual(['hexxen-ABCD-turn']);
    expect(sw.shown).toHaveLength(1);
    expect(sw.shown[0]!.title).toBe('Hexxen');
    expect(sw.shown[0]!.options).toMatchObject({
      body: 'Your turn!',
      tag: 'hexxen-ABCD-turn',
      renotify: true,
      silent: false,
      vibrate: [200, 100, 240],
      data: { url: '/?room=ABCD' },
    });
  });
});
