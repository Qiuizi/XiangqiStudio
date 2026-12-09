import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { XiangqiBoard } from '../src/core/chess/board';
import { INITIAL_FEN, parseUciMove } from '../src/core/chess/fen';
import { analyseLocally, type LocalAnalysisResult } from '../src/core/chess/localAnalysis';
import type { LocalAnalysisRequest, LocalAnalysisResponse } from '../src/core/chess/localAnalysis.worker';
import { useGameStore } from '../src/stores/gameStore';

const TACTIC = '4k4/9/9/9/9/4p4/r8/R8/9/4K4 w - - 0 1';

describe('Xiangqi browser search', () => {
  it('finds the free rook, reports real nodes and depths, and replays every PV with shared rules', () => {
    const updates: LocalAnalysisResult[] = [];
    const result = analyseLocally(TACTIC, { maxDepth: 2, multiPv: 3 }, r => updates.push(r));
    expect(result.depth).toBe(2);
    expect(result.nodes).toBeGreaterThan(10);
    expect(result.lines).toHaveLength(3);
    expect(result.lines[0].pv[0]).toBe('a2a3');
    expect(result.lines[0].scoreCp).toBeGreaterThan(result.lines[1].scoreCp!);
    expect(updates.map(p => p.depth)).toEqual([1, 2]);
    for (const line of result.lines) {
      const board = new XiangqiBoard(TACTIC);
      expect(line.pv).toHaveLength(2);
      for (const uci of line.pv) {
        const { from, to } = parseUciMove(uci);
        expect(board.makeMove(from, to)).not.toBeNull();
      }
    }
  });

  it('returns one completed real iteration when a tiny budget interrupts deeper search', () => {
    const result = analyseLocally(INITIAL_FEN, { maxDepth: 4, maxNodes: 2, maxTimeMs: 1 });
    expect(result.depth).toBe(1);
    expect(result.nodes).toBeGreaterThan(2);
    expect(result.lines.every(l => l.pv.length === 1 && l.scoreCp !== null)).toBe(true);
  });

  it('does not suggest moves after the app’s no-capture draw', () => {
    expect(analyseLocally(INITIAL_FEN.replace(/0 1$/, '120 1')).lines).toEqual([]);
  });

  afterEach(() => vi.unstubAllGlobals());

  it('ignores stale worker replies and clears position-specific results on move', async () => {
    let worker: FakeWorker;
    class FakeWorker {
      request!: LocalAnalysisRequest;
      onmessage?: (event: { data: LocalAnalysisResponse }) => void;
      constructor() { worker = this; }
      postMessage(request: LocalAnalysisRequest) { this.request = request; }
      terminate = vi.fn();
      finish(result: LocalAnalysisResult) {
        this.onmessage?.({ data: { id: this.request.id, phase: 'done', result } });
      }
    }
    vi.stubGlobal('window', {});
    vi.stubGlobal('Worker', FakeWorker);
    setActivePinia(createPinia());
    const store = useGameStore();
    await store.newGame('pvp');
    await store.triggerAnalysis();
    const previous = worker!;
    expect(store.isAnalyzing).toBe(true);
    expect(store.analysisEngineName).toBe('浏览器内置分析');
    store.makeUserMove({ file: 0, rank: 3 }, { file: 0, rank: 4 });
    const initial = analyseLocally(INITIAL_FEN, { maxDepth: 1 });
    previous.finish(initial);
    expect(store.engineInfo.multipvLines).toHaveLength(0);
    await nextTick();
    expect(previous.terminate).toHaveBeenCalled();
    expect(store.activeAnalysisFen).toBeNull();

    await store.triggerAnalysis();
    const now = worker!;
    now.finish(analyseLocally(store.currentFen, { maxDepth: 1 }));
    expect(store.isAnalyzing).toBe(false);
    expect(store.engineInfo.multipvLines).toHaveLength(3);
    expect(store.activeAnalysisFen).toBe(store.currentFen);
    expect(store.aiArrow).not.toBeNull();

    await store.stopAnalysis();
    expect(store.engineInfo.multipvLines).toHaveLength(0);
    expect(store.aiArrow).toBeNull();
  });
});
