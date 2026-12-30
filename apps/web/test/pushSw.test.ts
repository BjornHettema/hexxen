import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

interface MockWindowClient {
  url: string;
  focus: ReturnType<typeof vi.fn>;
  navigate?: ReturnType<typeof vi.fn>;
}

function loadPushSw(
  windowClients: MockWindowClient[] = [],
  cacheKeys: string[] = [],
) {
  const listeners = new Map<string, (event: unknown) => void>();
  const closed: string[] = [];
  const deletedCaches: string[] = [];
  const shown: Array<{ title: string; options: Record<string, unknown> }> = [];
  const showNotification = vi.fn(async (title: string, options: Record<string, unknown>) => {
    shown.push({ title, options });
  });
  const getNotifications = vi.fn(async ({ tag }: { tag: string }) => [
    { tag, close: () => closed.push(tag) },
  ]);
  const openWindow = vi.fn(async () => undefined);
  const cachesMock = {
    keys: vi.fn(async () => [...cacheKeys]),
    delete: vi.fn(async (key: string) => {
      deletedCaches.push(key);
      return true;
    }),
  };
  const selfMock = {
    location: { origin: 'https://hexxen.test' },
    registration: { getNotifications, showNotification },
    clients: { matchAll: vi.fn(async () => windowClients), openWindow },
    addEventListener: (type: string, fn: (event: unknown) => void) => listeners.set(type, fn),
  };
  const code = readFileSync(resolve(__dirname, '../public/push-sw.js'), 'utf8');
  vm.runInNewContext(code, { self: selfMock, caches: cachesMock, Date, URL });
  return { listeners, closed, deletedCaches, shown, getNotifications, showNotification, openWindow, cachesMock };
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

  it('rejects protocol-relative URLs in both push and notificationclick', async () => {
    const sw = loadPushSw();
    let pushWait: Promise<unknown> = Promise.resolve();
    sw.listeners.get('push')!({
      data: {
        json: () => ({ title: 'Hexxen', body: 'Test', tag: 't1', url: '//evil.com/phish' }),
        text: () => '',
      },
      waitUntil: (p: Promise<unknown>) => {
        pushWait = p;
      },
    });
    await pushWait;
    expect(sw.shown[0]!.options.data).toEqual({ url: '/' });

    let clickWait: Promise<unknown> = Promise.resolve();
    sw.listeners.get('notificationclick')!({
      notification: { close: vi.fn(), data: { url: '//evil.com/phish' } },
      waitUntil: (p: Promise<unknown>) => {
        clickWait = p;
      },
    });
    await clickWait;
    expect(sw.openWindow).toHaveBeenCalledWith('/');
  });

  it('navigates an existing same-origin client when its URL differs and focuses directly when it matches', async () => {
    const otherClient: MockWindowClient = {
      url: 'https://hexxen.test/',
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(async () => otherClient),
    };
    const swDiff = loadPushSw([otherClient]);
    let waitDiff: Promise<unknown> = Promise.resolve();
    swDiff.listeners.get('notificationclick')!({
      notification: { close: vi.fn(), data: { url: '/?room=WXYZ' } },
      waitUntil: (p: Promise<unknown>) => {
        waitDiff = p;
      },
    });
    await waitDiff;
    expect(otherClient.navigate).toHaveBeenCalledWith('/?room=WXYZ');
    expect(otherClient.focus).toHaveBeenCalledTimes(1);

    const sameClient: MockWindowClient = {
      url: 'https://hexxen.test/?room=WXYZ',
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(async () => sameClient),
    };
    const swSame = loadPushSw([sameClient]);
    let waitSame: Promise<unknown> = Promise.resolve();
    swSame.listeners.get('notificationclick')!({
      notification: { close: vi.fn(), data: { url: '/?room=WXYZ' } },
      waitUntil: (p: Promise<unknown>) => {
        waitSame = p;
      },
    });
    await waitSame;
    expect(sameClient.navigate).not.toHaveBeenCalled();
    expect(sameClient.focus).toHaveBeenCalledTimes(1);
  });

  it('purges legacy workbox-precache-v2 caches on activate and reloads same-origin clients', async () => {
    const sameOriginClient: MockWindowClient = {
      url: 'https://hexxen.test/?room=ABCD',
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(async () => sameOriginClient),
    };
    const otherOriginClient: MockWindowClient = {
      url: 'https://other.test/',
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(async () => otherOriginClient),
    };
    const sw = loadPushSw(
      [sameOriginClient, otherOriginClient],
      ['workbox-precache-v2-https://hexxen.test/', 'hexxen-v2-precache-v2-https://hexxen.test/', 'hexxen-art'],
    );
    const activateHandler = sw.listeners.get('activate');
    expect(activateHandler).toBeDefined();

    let waitPromise: Promise<unknown> = Promise.resolve();
    activateHandler!({
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });
    await waitPromise;

    expect(sw.deletedCaches).toEqual(['workbox-precache-v2-https://hexxen.test/']);
    expect(sameOriginClient.navigate).toHaveBeenCalledWith('https://hexxen.test/?room=ABCD');
    expect(otherOriginClient.navigate).not.toHaveBeenCalled();
  });

  it('does not navigate clients on activate when no legacy precache exists', async () => {
    const client: MockWindowClient = {
      url: 'https://hexxen.test/',
      focus: vi.fn(async () => undefined),
      navigate: vi.fn(async () => client),
    };
    const sw = loadPushSw([client], ['hexxen-v2-precache-v2-https://hexxen.test/', 'hexxen-art']);
    let waitPromise: Promise<unknown> = Promise.resolve();
    sw.listeners.get('activate')!({
      waitUntil: (p: Promise<unknown>) => {
        waitPromise = p;
      },
    });
    await waitPromise;

    expect(sw.deletedCaches).toEqual([]);
    expect(client.navigate).not.toHaveBeenCalled();
  });
});

