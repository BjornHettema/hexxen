import { afterEach, describe, expect, it, vi } from 'vitest';
import { browserName, testHapticPulse } from '../src/lib/haptics.ts';

function stubNavigator(userAgent: string, vibrate?: (pattern: number | number[]) => boolean) {
  vi.stubGlobal('navigator', {
    userAgent,
    ...(vibrate ? { vibrate } : {}),
  });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('haptics diagnostic', () => {
  it('reports sent and blocked outcomes honestly on Android Chrome', () => {
    const allow = vi.fn(() => true);
    stubNavigator('Mozilla/5.0 (Linux; Android 15; Honor) Chrome/131.0.0.0 Mobile Safari/537.36', allow);
    expect(browserName()).toBe('Chrome 131 · Android');
    expect(testHapticPulse()).toBe('sent');
    expect(allow).toHaveBeenCalledWith([300, 120, 300]);

    const block = vi.fn(() => false);
    stubNavigator('Mozilla/5.0 (Linux; Android 15; Honor) Chrome/131.0.0.0 Mobile Safari/537.36', block);
    expect(testHapticPulse()).toBe('blocked');
  });

  it('reports unsupported on Android Firefox even if vibrate exists', () => {
    stubNavigator('Mozilla/5.0 (Android 15; Mobile; rv:133.0) Gecko/133.0 Firefox/133.0', () => true);
    expect(browserName()).toBe('Firefox 133 · Android');
    expect(testHapticPulse()).toBe('unsupported');
  });

  it('fires exactly one synchronous switch label click on iOS Safari for multi-pulse patterns', () => {
    vi.useFakeTimers();
    const click = vi.fn();
    const fakeLabel = {
      htmlFor: '',
      style: { cssText: '' },
      setAttribute: vi.fn(),
      appendChild: vi.fn(),
      click,
    };
    const fakeInput = {
      type: '',
      id: '',
      tabIndex: 0,
      setAttribute: vi.fn(),
    };
    vi.stubGlobal('document', {
      createElement: (tag: string) => (tag === 'input' ? fakeInput : fakeLabel),
      body: { appendChild: vi.fn() },
    });
    stubNavigator('Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Version/18.2 Safari/605.1.15');
    expect(browserName()).toBe('Safari 18 · iOS');
    expect(testHapticPulse()).toBe('sent');
    vi.advanceTimersByTime(1000);
    expect(click).toHaveBeenCalledTimes(1);
  });

  it('blocks iOS switch haptic fallback when userActivation is inactive', () => {
    const click = vi.fn();
    const fakeLabel = {
      htmlFor: '',
      style: { cssText: '' },
      setAttribute: vi.fn(),
      appendChild: vi.fn(),
      click,
    };
    const fakeInput = {
      type: '',
      id: '',
      tabIndex: 0,
      setAttribute: vi.fn(),
    };
    vi.stubGlobal('document', {
      createElement: (tag: string) => (tag === 'input' ? fakeInput : fakeLabel),
      body: { appendChild: vi.fn() },
    });
    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) Version/18.2 Safari/605.1.15',
      userActivation: { isActive: false },
    });
    expect(testHapticPulse()).toBe('blocked');
    expect(click).toHaveBeenCalledTimes(0);
  });
});
