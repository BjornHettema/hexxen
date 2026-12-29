import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.resetModules();
  vi.unstubAllGlobals();
});

describe('sound unlock and resume', () => {
  it('ignores resumeAudio before unlock, creates one AudioContext, and resumes safely when suspended', async () => {
    const resume = vi.fn(async () => undefined);
    let state: AudioContextState = 'suspended';
    let created = 0;
    class FakeAudioContext {
      get state() {
        return state;
      }
      resume = resume;
      constructor() {
        created += 1;
      }
    }
    vi.stubGlobal('window', { AudioContext: FakeAudioContext });

    const { resumeAudio, unlockAudio } = await import('../src/lib/sound.ts');
    resumeAudio();
    expect(created).toBe(0);
    expect(resume).toHaveBeenCalledTimes(0);

    unlockAudio();
    expect(created).toBe(1);
    expect(resume).toHaveBeenCalledTimes(1);

    state = 'running';
    unlockAudio();
    resumeAudio();
    expect(created).toBe(1);
    expect(resume).toHaveBeenCalledTimes(1);

    state = 'suspended';
    resumeAudio();
    expect(resume).toHaveBeenCalledTimes(2);
  });

  it('swallows rejected resume promises on unlock and resume', async () => {
    const resume = vi.fn(async () => {
      throw new Error('blocked');
    });
    class RejectingAudioContext {
      state: AudioContextState = 'suspended';
      resume = resume;
    }
    vi.stubGlobal('window', { AudioContext: RejectingAudioContext });

    const { resumeAudio, unlockAudio } = await import('../src/lib/sound.ts');
    expect(() => unlockAudio()).not.toThrow();
    expect(() => resumeAudio()).not.toThrow();
    expect(resume).toHaveBeenCalledTimes(2);
  });
});
