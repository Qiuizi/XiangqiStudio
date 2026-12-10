import { effectScope, ref, shallowRef, watch } from 'vue';
import { nativeStoneDefaults, normalizeNativeStoneSearch, type EngineFiles, type StoneEngine } from '../core/stoneEngine';
import { EGAROUCID_PATH_STORAGE_KEY } from '../core/reversiEngine';

export type EngineGameId = 'game' | 'westernChess' | 'gomoku' | 'go' | 'reversi';
export const engineSettingsRequest = shallowRef<EngineGameId | null>(null);
export function requestEngineSettings(game: EngineGameId) {
  // A repeated request for the same game must still notify the app header.
  if (engineSettingsRequest.value === game) engineSettingsRequest.value = null;
  engineSettingsRequest.value = game;
}

const scope = effectScope(true);
type SearchSource = 'native' | 'web';
type StoneKind = 'gomoku' | 'go';
type ReversiSource = 'egaroucid' | 'browser';
function get(key: string): string | null {
  try { return localStorage.getItem(key); } catch { return null; }
}
function put(key: string, value: string) {
  try { localStorage.setItem(key, value); } catch { /* preferences still work in memory */ }
}
function json(key: string): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(get(key) ?? 'null');
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch { return {}; }
}
function numeric(value: unknown, fallback: number, min: number, max: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : fallback;
}
function text(value: unknown): string { return typeof value === 'string' ? value : ''; }

function createWestern(desktop: boolean) {
  const pathKey = 'xiangqistudio.stockfish.path';
  const formKey = 'xiangqistudio.stockfish.settings-v1';
  const saved = json(formKey);
  const executable = ref(get(pathKey) ?? '');
  const skill = ref(numeric(saved.skill, 8, 0, 20));
  const autoThreads = Math.max(1, Math.min(8, (globalThis.navigator?.hardwareConcurrency || 2) - 2));
  const threads = ref<number | ''>(saved.threads === '' ? '' : numeric(saved.threads, autoThreads, 1, 1024));
  const hashMb = ref<number | ''>(saved.hashMb === '' ? '' : numeric(saved.hashMb, 256, 1, 33554432));
  const nativePlayLimit = ref<'timed' | 'manual'>(saved.nativePlayLimit === 'manual' ? 'manual' : 'timed');
  const nativePlaySeconds = ref<number | ''>(numeric(saved.nativePlaySeconds, 10, 0.1, 4294967));
  const analysisEngine = ref<SearchSource>(desktop && saved.analysisEngine !== 'web' ? 'native' : 'web');
  const analysisMultiPv = ref<number | ''>(numeric(saved.analysisMultiPv, 3, 1, 12));
  const trendSource = ref<SearchSource>(desktop && saved.trendSource !== 'web' && (saved.trendSource === 'native' || analysisEngine.value === 'native') ? 'native' : 'web');
  watch(executable, value => put(pathKey, value), { flush: 'sync' });
  watch(analysisEngine, value => { trendSource.value = value; }, { flush: 'sync' });
  watch([skill, threads, hashMb, nativePlayLimit, nativePlaySeconds, analysisEngine, analysisMultiPv, trendSource], () => {
    put(formKey, JSON.stringify({skill:skill.value, threads:threads.value, hashMb:hashMb.value,
      nativePlayLimit:nativePlayLimit.value, nativePlaySeconds:nativePlaySeconds.value,
      analysisEngine:analysisEngine.value, analysisMultiPv:analysisMultiPv.value, trendSource:trendSource.value}));
  }, { flush: 'sync' });
  return { executable, skill, threads, hashMb, nativePlayLimit, nativePlaySeconds, analysisEngine, analysisMultiPv, trendSource };
}
const western = new Map<boolean, ReturnType<typeof createWestern>>();
export function useWesternEngineSettings(desktop: boolean) {
  if (!western.has(desktop)) western.set(desktop, scope.run(() => createWestern(desktop))!);
  return western.get(desktop)!;
}

function createStone(kind: StoneKind, desktop: boolean) {
  const fileKey = 'xiangqistudio.engine-files.' + kind;
  const choiceKey = fileKey + '.source-v2';
  const searchKey = fileKey + '.search-v2';
  const primary = kind === 'go' ? 'katago' : 'rapfi';
  const wanted = desktop ? get(choiceKey) : null;
  const engine = ref<StoneEngine>(desktop && wanted !== 'builtIn' ? primary : 'builtIn');
  const savedFiles = json(fileKey);
  const files = ref<EngineFiles>({ executable:text(savedFiles.executable), model:text(savedFiles.model), config:text(savedFiles.config) });
  const nativeSearch = ref(desktop ? normalizeNativeStoneSearch(json(searchKey)) : { ...nativeStoneDefaults });
  const webRapfiReady = ref(false);
  watch(files, value => put(fileKey, JSON.stringify(value)), {deep:true, flush:'sync'});
  if (desktop) {
    watch(engine, value => put(choiceKey, value), {flush:'sync'});
    watch(nativeSearch, value => put(searchKey,JSON.stringify(normalizeNativeStoneSearch(value))), {deep:true, flush:'sync'});
  }
  return { engine, files, nativeSearch, webRapfiReady };
}
const stone = new Map<string, ReturnType<typeof createStone>>();
export function useStoneEngineSettings(kind: StoneKind, desktop: boolean) {
  const key = kind + ':' + desktop;
  if (!stone.has(key)) stone.set(key, scope.run(() => createStone(kind,desktop))!);
  return stone.get(key)!;
}

function createReversi(desktop: boolean) {
  const source = ref<ReversiSource>(desktop && get('cel-reversi-source') !== 'browser' ? 'egaroucid' : 'browser');
  const nativePath = ref(desktop ? get(EGAROUCID_PATH_STORAGE_KEY) ?? '' : '');
  const level = ref(numeric(Number(get('cel-reversi-level')), 21, 1, 60));
  if (desktop) {
    watch(source, value => put('cel-reversi-source',value), {flush:'sync'});
    watch(nativePath, value => put(EGAROUCID_PATH_STORAGE_KEY,value), {flush:'sync'});
    watch(level, value => put('cel-reversi-level',String(value)), {flush:'sync'});
  }
  return { source, nativePath, level };
}
const reversi = new Map<boolean, ReturnType<typeof createReversi>>();
export function useReversiEngineSettings(desktop: boolean) {
  if (!reversi.has(desktop)) reversi.set(desktop, scope.run(() => createReversi(desktop))!);
  return reversi.get(desktop)!;
}
