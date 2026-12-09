import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useEngineSettingsStore } from '../src/stores/engineSettingsStore';

const invoke = vi.hoisted(() => vi.fn());
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
const path = 'D:\\Engines\\Pikafish-Windows-x86-64-universal.exe';
const key = 'xiangqi_engine_settings_v03';
let memory: Map<string, string>;
beforeEach(() => {
  memory = new Map();
  vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => memory.get(key),
    setItem: (key: string, value: string) => memory.set(key, value),
  });
  invoke.mockReset();
  setActivePinia(createPinia());
});
afterEach(() => vi.unstubAllGlobals());

describe('desktop Pikafish install', () => {
  it('strips Windows Copy as path quotes, verifies native readiness before persisting, and preserves absolute paths', async () => {
    invoke.mockImplementation(async (command, args) => {
      if (command === 'restart_engine') {
        expect(args).toEqual({ customPath: path });
        return path;
      }
      if (command === 'get_engine_status') {
        expect(memory.get(key)).toBeUndefined();
        return { ready: true, running: true, engine_name: 'Pikafish 2026-09-06', engine_path: path, nnue_path: 'D:\\Engines\\pikafish.nnue' };
      }
      if (command === 'get_engine_options') return [];
      throw new Error(command);
    });
    const store = useEngineSettingsStore();
    expect(await store.usePikafishBinary(` "${path}" `)).toBe(true);
    expect(store.configuredEnginePath).toBe(path);
    expect(JSON.parse(memory.get(key)!).configuredEnginePath).toBe(path);
    expect(store.engineName).toBe('Pikafish 2026-09-06');
  });

  it('does not silently start the bundled version when the explicitly selected engine is missing', async () => {
    memory.set(key, JSON.stringify({ configuredEnginePath: path }));
    invoke.mockRejectedValue(new Error('NNUE is missing'));
    const store = useEngineSettingsStore();
    expect(await store.startPreferredEngine()).toBe(false);
    expect(invoke.mock.calls).toEqual([['start_engine', { customPath: path }]]);
    expect(store.lastError).toMatch(/未自动切换/);
    expect(store.configuredEnginePath).toBe(path);
  });
});
