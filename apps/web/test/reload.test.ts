import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../src/components/ErrorBoundary.tsx';
import { hardReloadCaches } from '../src/lib/reload.ts';
import { DEFAULT_SETTINGS, useData } from '../src/store/data.ts';

describe('hardReloadCaches', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('clears CacheStorage, unregisters service workers, and reloads without touching IndexedDB', async () => {
    const deleted: string[] = [];
    const unregistered: string[] = [];
    const reload = vi.fn();
    const deleteDatabase = vi.fn();

    vi.stubGlobal('caches', {
      keys: vi.fn(async () => ['workbox-precache-v2-old', 'hexxen-v2-precache-v2-new']),
      delete: vi.fn(async (key: string) => {
        deleted.push(key);
        return true;
      }),
    });
    vi.stubGlobal('navigator', {
      serviceWorker: {
        getRegistrations: vi.fn(async () => [
          {
            unregister: vi.fn(async () => {
              unregistered.push('sw-1');
              return true;
            }),
          },
        ]),
      },
    });
    vi.stubGlobal('window', { location: { reload } });
    vi.stubGlobal('indexedDB', { deleteDatabase });

    await hardReloadCaches();

    expect(deleted).toEqual(['workbox-precache-v2-old', 'hexxen-v2-precache-v2-new']);
    expect(unregistered).toEqual(['sw-1']);
    expect(reload).toHaveBeenCalledTimes(1);
    expect(deleteDatabase).not.toHaveBeenCalled();
  });
});

describe('ErrorBoundary', () => {
  it('renders localized recovery UI when given a derived error state', () => {
    useData.setState({ settings: { ...DEFAULT_SETTINGS, lang: 'en' } });
    const instance = new ErrorBoundary({ children: null });
    instance.state = ErrorBoundary.getDerivedStateFromError(new Error('Boom!'));

    const html = renderToStaticMarkup(instance.render() as never);

    expect(html).toContain('Something went wrong');
    expect(html).toContain('Your saved players and history are safe.');
    expect(html).toContain('Boom!');
    expect(html).toContain('Reload app');
  });
});
