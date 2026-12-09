import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

it('does not instantiate audio on startup, caches clips and persists mute', async () => {
  const instances: FakeAudio[] = [];
  class FakeAudio {
    currentTime = 0;
    play = vi.fn(async () => {});
    pause = vi.fn();
    constructor(public url: string) { instances.push(this); }
  }
  const store = new Map<string, string>();
  vi.stubGlobal('Audio', FakeAudio);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k), setItem: (k: string, v: string) => store.set(k, v) });
  vi.resetModules();
  const { sound } = await import('../src/core/sound');
  expect(instances).toHaveLength(0);
  sound.play('move');
  sound.play('move');
  expect(instances).toHaveLength(1);
  expect(instances[0].url).toMatch(/sound\/move\.mp3$/);
  expect(instances[0].play).toHaveBeenCalledTimes(2);
  sound.setEnabled(false);
  expect(instances[0].pause).toHaveBeenCalledOnce();
  sound.play('check');
  expect(instances).toHaveLength(1);
  vi.resetModules();
  expect((await import('../src/core/sound')).sound.isEnabled()).toBe(false);
});
