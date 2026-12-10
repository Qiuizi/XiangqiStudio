import { createPinia, setActivePinia } from 'pinia';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { XiangqiBoard } from '../src/core/chess/board';
import { formatEngineGuide, matchSearchLimits } from '../src/core/chess/moveGuide';
import type { LocalAnalysisRequest, LocalAnalysisResponse } from '../src/core/chess/localAnalysis.worker';
import { analyseLocally } from '../src/core/chess/localAnalysis';
import { useGameStore } from '../src/stores/gameStore';
import { AI_HINTS_PREFERENCE_KEY, useAiHintsStore } from '../src/stores/aiHintsStore';
import { useEngineSettingsStore } from '../src/stores/engineSettingsStore';

const { invoke, listen, events } = vi.hoisted(() => ({
  invoke: vi.fn(),
  listen: vi.fn(),
  events: new Map<string, (event: { payload: unknown }) => void>(),
}));
vi.mock('@tauri-apps/api/core', () => ({ invoke }));
vi.mock('@tauri-apps/api/event', () => ({ listen }));

beforeEach(() => {
  setActivePinia(createPinia());
  invoke.mockReset();
  events.clear();
  listen.mockImplementation(async (name, fn) => { events.set(name, fn); });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() });
});
afterEach(() => vi.unstubAllGlobals());

function emit(name: string, payload: unknown) { events.get(name)!({ payload }); }
function latestNativeSearch() { return invoke.mock.calls.filter(([command]) => command === 'search_position').at(-1)?.[1]; }

async function setupNative() {
  vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
  invoke.mockImplementation(async (command) => {
    if (command === 'get_engine_status') return { ready: true, running: true, engine_name: 'Pikafish 2026-09-06' };
    if (command === 'get_engine_options') return [];
  });
  const game = useGameStore();
  await game.initEngine();
  emit('engine-name', 'Pikafish 2026-09-06');
  emit('engine-ready', true);
  await vi.waitFor(() => expect(game.isEngineReady).toBe(true));
  return game;
}

describe('Xiangqi engine-backed hints', () => {
  it('labels the exact engine move without altering the board and never substitutes a different move', () => {
    const board = new XiangqiBoard();
    const fen = board.getFen();
    expect(formatEngineGuide(board, 'h2e2')).toMatchObject({ uci: 'h2e2', notation: '炮二平五' });
    for (const bad of [undefined, '(none)', 'h7e7', 'a0a7', 'q9z0']) expect(formatEngineGuide(board, bad)).toBeNull();
    expect(board.getFen()).toBe(fen);
    expect(board.history).toHaveLength(0);
  });

  it('uses the same finite limits for hints and matches', () => {
    const common = { matchMovetimeMs: 1700, matchDepth: 13, matchNodes: 42000 };
    for (const [matchSearchType, searchType, limitValue] of [
      ['infinite', 'movetime', 1700], ['depth', 'depth', 13], ['nodes', 'nodes', 42000],
    ] as const) expect(matchSearchLimits({ ...common, matchSearchType })).toMatchObject({ searchType, limitValue });
  });

  it('searches and labels configured native Pikafish; bestmove hints never play themselves', async () => {
    const game = await setupNative();
    const settings = useEngineSettingsStore();
    settings.matchSearchType = 'nodes';
    settings.matchNodes = 42000;
    game.toggleMoveGuide();
    expect(game.moveGuide).toBeNull();
    expect(game.moveGuideStatus).toMatch(/正在计算/);
    await vi.waitFor(() => expect(latestNativeSearch()).toMatchObject({ searchType: 'nodes', limitValue: 42000, isAiMove: false, multiPvOverride: 4 }));
    const fen = game.currentFen;
    const searchId=latestNativeSearch().searchId;
    for (const [rank,pv] of [[1,'h2e2'],[2,'b2e2'],[3,'b0c2'],[4,'h0g2']] as const) {
      emit('engine-info',{search_id:searchId,multipv:rank,pv:[pv],depth:9,wdl:[rank*10,900,100-rank*10]});
    }
    // A bound-only update of the same candidate must not erase an exact WDL.
    emit('engine-info',{search_id:searchId,multipv:3,pv:['b0c2'],depth:9,wdl:null});
    emit('engine-bestmove', { search_id: searchId, is_ai_move: false, bestmove: 'h2e2' });
    expect(game.moveGuideCandidates.map(move=>move.uci)).toEqual(['h2e2','b2e2','b0c2','h0g2']);
    expect(game.moveGuideCandidates.map(move=>move.winPercent)).toEqual([1,2,3,4]);
    expect(game.moveGuide?.uci).toBe('h2e2');
    expect(game.moveGuideStatus).toContain('Pikafish 2026-09-06');
    expect(game.currentFen).toBe(fen);
    expect(game.history).toHaveLength(0);
    game.makeUserMove({ file: 7, rank: 2 }, { file: 4, rank: 2 });
    await vi.waitFor(() => expect(game.moveGuide).toBeNull());
    await vi.waitFor(() => expect(latestNativeSearch()).toMatchObject({ searchType: 'nodes', limitValue: 42000, isAiMove: true }));
    expect(game.moveGuideEnabled).toBe(true);
    expect(game.moveGuideStatus).toMatch(/等待/);
    expect(invoke.mock.calls.filter(([command]) => command === 'search_position')).toHaveLength(2);
    await game.stopAnalysis(true);
  });

  it('drops stale native bestmoves on move and undo without stopping a newer opponent search', async () => {
    const game = await setupNative();
    game.toggleMoveGuide();
    await vi.waitFor(() => expect(latestNativeSearch()?.isAiMove).toBe(false));
    const staleId = latestNativeSearch().searchId;
    game.makeUserMove({ file: 7, rank: 2 }, { file: 4, rank: 2 });
    await vi.waitFor(() => expect(latestNativeSearch()?.isAiMove).toBe(true));
    expect(invoke.mock.calls.filter(([command]) => command === 'search_position' || command === 'stop_search').map(([c]) => c))
      .toEqual(['search_position', 'stop_search', 'search_position']);
    emit('engine-bestmove', { search_id: staleId, is_ai_move: false, bestmove: 'h2e2' });
    expect(game.moveGuide).toBeNull();
    expect(game.isAiThinking).toBe(true);
    await game.undo();
    emit('engine-bestmove', { search_id: staleId, is_ai_move: false, bestmove: 'h2e2' });
    expect(game.moveGuideEnabled).toBe(true);
    game.cancelMoveGuide();
    expect(game.history).toHaveLength(0);
  });

  it('suspends search on navigation without losing the setting, and resumes the visible replay frame', async () => {
    const values=new Map<string,string>();
    vi.stubGlobal('localStorage', {getItem:(key:string)=>values.get(key)??null, setItem:(key:string,value:string)=>values.set(key,value)});
    const game = await setupNative();
    expect(game.moveGuideEnabled).toBe(false);
    game.activateMoveGuide();
    game.toggleMoveGuide();
    expect(values.get(AI_HINTS_PREFERENCE_KEY)).toBe('1');
    await vi.waitFor(() => expect(latestNativeSearch()).toBeDefined());
    const staleId=latestNativeSearch().searchId;
    game.suspendMoveGuide();
    await vi.waitFor(()=>expect(invoke).toHaveBeenCalledWith('stop_search'));
    emit('engine-bestmove', { search_id:staleId, is_ai_move:false, bestmove:'h2e2' });
    expect(game.moveGuideCandidates).toEqual([]);
    expect(game.moveGuideEnabled).toBe(true);
    const sample=new XiangqiBoard();
    expect(sample.makeMove({file:7,rank:2},{file:4,rank:2})).toBeTruthy();
    const reviewFen=sample.getFen();
    game.activateMoveGuide(reviewFen);
    await vi.waitFor(()=>expect(latestNativeSearch()).toMatchObject({fen:reviewFen,isAiMove:false}));
    const reviewId=latestNativeSearch().searchId;
    expect(reviewId).not.toBe(staleId);

    emit('engine-status','starting');
    expect(game.moveGuideCandidates).toEqual([]);
    emit('engine-bestmove', { search_id:reviewId,is_ai_move:false,bestmove:'h7e7' });
    expect(game.moveGuideCandidates).toEqual([]);
    expect(game.moveGuideEnabled).toBe(true);
    emit('engine-ready',true);
    await vi.waitFor(()=>expect(latestNativeSearch().searchId).not.toBe(reviewId));
    expect(latestNativeSearch()).toMatchObject({fen:reviewFen,isAiMove:false});
    expect(game.history).toHaveLength(0);
    setActivePinia(createPinia());
    expect(useAiHintsStore().enabled).toBe(true);
    useAiHintsStore().enabled=false;
    setActivePinia(createPinia());
    expect(useAiHintsStore().enabled).toBe(false);
  });

  it('reports unavailable native engines honestly', () => {
    vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    const game = useGameStore();
    game.toggleMoveGuide();
    expect(game.moveGuideStatus).toMatch(/未就绪/);
    expect(game.moveGuide).toBeNull();
    expect(invoke).not.toHaveBeenCalled();
  });

  it('uses the same browser worker for hint and opponent, requesting four lines only for hints and rejecting stale replies', async () => {
    let worker: FakeWorker;
    class FakeWorker {
      request!: LocalAnalysisRequest;
      onmessage?: (event: { data: LocalAnalysisResponse }) => void;
      constructor(readonly url: URL) { worker = this; }
      postMessage(request: LocalAnalysisRequest) { this.request = request; }
      terminate = vi.fn();
      reply(phase: 'progress' | 'done', analysed = analyseLocally(this.request.fen, this.request.options)) {
        this.onmessage?.({ data: { id: this.request.id, phase, result: analysed } });
      }
    }
    vi.stubGlobal('window', {});
    vi.stubGlobal('Worker', FakeWorker);
    const game = useGameStore();
    game.toggleMoveGuide();
    const suggestion = worker!;
    const expected = analyseLocally(suggestion.request.fen, suggestion.request.options);
    suggestion.reply('progress', expected);
    expect(game.moveGuide).toBeNull();
    suggestion.reply('done', expected);
    expect(game.moveGuide?.uci).toBe(expected.lines[0].pv[0]);
    expect(game.history).toHaveLength(0);

    game.cancelMoveGuide();
    game.toggleMoveGuide();
    const stale = worker!;
    game.makeUserMove({ file: 7, rank: 2 }, { file: 4, rank: 2 });
    const opponent = worker!;
    expect(opponent.url.pathname).toBe(stale.url.pathname);
    expect(stale.request.options.multiPv).toBe(4);
    expect(opponent.request.options.multiPv).toBe(1);
    expect(stale.terminate).toHaveBeenCalled();
    stale.reply('done', expected);
    expect(game.moveGuide).toBeNull();
    expect(game.isAiThinking).toBe(true);
    opponent.reply('done', analyseLocally(opponent.request.fen, { maxDepth: 1 }));
    expect(game.history).toHaveLength(2);
    expect(game.moveGuideEnabled).toBe(true);
    game.cancelMoveGuide();
  });
});
