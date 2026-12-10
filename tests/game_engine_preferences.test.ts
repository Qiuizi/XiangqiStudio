import { beforeEach, describe, expect, it, vi } from 'vitest';

const storage = new Map<string, string>();
beforeEach(() => {
  vi.resetModules();
  storage.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key,value),
  });
});

describe('shared game engine preferences', () => {
  it('shares the original Stockfish path and saves the new tuning settings', async () => {
    storage.set('xiangqistudio.stockfish.path','D:/engines/stockfish.exe');
    const { useWesternEngineSettings } = await import('../src/stores/gameEnginePreferences');
    const inGame = useWesternEngineSettings(true), inSettings = useWesternEngineSettings(true);
    expect(inGame.executable.value).toBe('D:/engines/stockfish.exe');
    inSettings.executable.value = 'D:/engines/new-stockfish.exe';
    inSettings.analysisEngine.value = 'web';
    inSettings.threads.value = 6;
    expect(inGame.executable.value).toBe('D:/engines/new-stockfish.exe');
    expect(inGame.trendSource.value).toBe('web');
    expect(storage.get('xiangqistudio.stockfish.path')).toBe('D:/engines/new-stockfish.exe');
    expect(JSON.parse(storage.get('xiangqistudio.stockfish.settings-v1')!)).toMatchObject({threads:6,analysisEngine:'web',trendSource:'web'});
  });

  it('reads and writes the previous KataGo, Rapfi, and Egaroucid keys', async () => {
    storage.set('xiangqistudio.engine-files.go',JSON.stringify({executable:'katago.exe',model:'model.bin.gz',config:'model.cfg'}));
    storage.set('xiangqistudio.engine-files.go.search-v2',JSON.stringify({goVisits:800}));
    storage.set('xiangqistudio.engine-files.gomoku.source-v2','builtIn');
    storage.set('cel-egaroucid-path','D:/engines/egaroucid.exe');
    storage.set('cel-reversi-level','32');
    const { useStoneEngineSettings,useReversiEngineSettings } = await import('../src/stores/gameEnginePreferences');
    const go=useStoneEngineSettings('go',true), gomoku=useStoneEngineSettings('gomoku',true), reversi=useReversiEngineSettings(true);
    expect(go.engine.value).toBe('katago');
    expect(gomoku.engine.value).toBe('builtIn');
    expect(go.nativeSearch.value.goVisits).toBe(800);
    expect(go.files.value.model).toBe('model.bin.gz');
    expect(reversi.nativePath.value).toBe('D:/engines/egaroucid.exe');
    expect(reversi.level.value).toBe(32);
    expect(reversi.source.value).toBe('egaroucid');
    useStoneEngineSettings('go',true).files.value.config='new-model.cfg';
    useReversiEngineSettings(true).level.value=60;
    expect(go.files.value.config).toBe('new-model.cfg');
    expect(JSON.parse(storage.get('xiangqistudio.engine-files.go')!)).toMatchObject({config:'new-model.cfg'});
    expect(storage.get('cel-reversi-level')).toBe('60');
  });

  it('does not choose a browser fallback just because a desktop path is empty', async () => {
    const { useWesternEngineSettings,useReversiEngineSettings,useStoneEngineSettings } = await import('../src/stores/gameEnginePreferences');
    expect(useWesternEngineSettings(true).analysisEngine.value).toBe('native');
    expect(useReversiEngineSettings(true).source.value).toBe('egaroucid');
    expect(useStoneEngineSettings('gomoku',true).engine.value).toBe('rapfi');
    expect(useStoneEngineSettings('go',false).engine.value).toBe('builtIn');
  });
});
