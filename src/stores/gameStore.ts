import { defineStore, storeToRefs } from 'pinia';
import { useAiHintsStore } from './aiHintsStore';
import { xiangqiTrendScore, type XiangqiScoreSample, type TrendPoint } from '../core/positionTrend';
import { ref, computed, watch } from 'vue';
import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import { XiangqiBoard } from '../core/chess/board';
import { HINT_RANKS, hintWinPercent } from '../core/hintOutcomes';
import { formatEngineGuide, matchSearchLimits } from '../core/chess/moveGuide';
import type { LocalAnalysisResult } from '../core/chess/localAnalysis';
import type { LocalAnalysisRequest, LocalAnalysisResponse } from '../core/chess/localAnalysis.worker';
import { sound } from '../core/sound';
import { INITIAL_FEN, parseUciMove } from '../core/chess/fen';
import { validatePositionBeforeEngine } from '../core/chess/validation';
import type { Move, PieceColor, PieceType, Position } from '../core/chess/types';
import { useEngineSettingsStore, type UciOptionMeta } from './engineSettingsStore';

export type GameMode = 'pve' | 'pvp' | 'study' | 'replay';
export type StudySubMode = 'manual' | 'battle' | 'edit';
export type MatchStatus = 'user_turn' | 'ai_thinking' | 'engine_error' | 'game_over';

export interface MultiPvLine {
  multipv: number;
  depth: number;
  seldepth?: number;
  scoreCp: number | null;
  scoreMate: number | null;
  nodes: number;
  nps: number;
  timeMs?: number;
  hashfull?: number;
  pv: string[];
  bestMove: string;
}

export interface EngineInfo {
  depth: number;
  seldepth?: number;
  scoreCp: number | null;
  scoreMate: number | null;
  nodes: number;
  nps: number;
  timeMs?: number;
  hashfull?: number;
  pv: string[];
  bestMove: string | null;
  multipvLines: MultiPvLine[];
}

function isTauri(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

let frontendSearchSeq = 0;

export const useGameStore = defineStore('game', () => {
  // Game Board Model
  const board = ref(new XiangqiBoard());
  const selectedPos = ref<Position | null>(null);
  const legalTargets = ref<Position[]>([]);
  const flipped = ref(false);

  // Mode & Players
  const gameMode = ref<GameMode>('pve');
  const studySubMode = ref<StudySubMode>('manual');
  const playerSide = ref<PieceColor>('red');

  const aiThinkingTimeMs = computed({
    get: () => useEngineSettingsStore().matchMovetimeMs,
    set: (val: number) => { useEngineSettingsStore().matchMovetimeMs = val; }
  });

  // Engine state
  const isEngineReady = ref(false);
  const isAiThinking = ref(false);
  const isAnalyzing = ref(false);
  const isStudyAnalyzing = ref(false);
  const isEngineError = ref(false);
  const engineErrorMsg = ref<string | null>(null);
  const engineName = ref('Pikafish NNUE');
  const engineStatusText = ref('未就绪');
  const autoAnalysis = ref(false);
  const liveTrendEnabled = ref(false);
  const liveTrendPending = ref(false);
  let liveTrendTimer: ReturnType<typeof setTimeout> | undefined;
  let liveTrendTimeout: ReturnType<typeof setTimeout> | undefined;
  let liveTrendFen: string | null = null;
  const liveTrendAttempted = new Set<string>();
  const isBrowserAnalysis = typeof window !== 'undefined' && !isTauri();
  const browserAnalysisStatus = ref('');
  const analysisEngineName = computed(() => isBrowserAnalysis ? '浏览器内置分析' : engineName.value);
  let browserAnalysisWorker: Worker | null = null;
  let browserAnalysisRequest = 0;
  let browserAnalysisTimeout: ReturnType<typeof setTimeout> | null = null;

  const { enabled: moveGuideEnabled } = storeToRefs(useAiHintsStore());
  const guideCandidates = ref<(Move & { rank: number; winPercent: number | null })[]>([]);
  const guideResultFen = ref<string | null>(null);
  let guideSurfaceActive = false;
  const moveGuideCandidates = computed(() => moveGuideEnabled.value &&
    guideResultFen.value !== null && guideResultFen.value === (moveGuideTarget.value ?? currentFen.value)
    ? guideCandidates.value : []);
  const moveGuide = computed(() => moveGuideCandidates.value[0] ?? null);
  const moveGuideTarget = ref<string | null>(null);
  type GuideLine = { rank: number; uci: string | undefined; wdl?: unknown };
  const guideLines = new Map<number, Map<number, GuideLine>>();
  const guideOutcomes = new Map<string, { depth: number; win: number }>();
  const moveGuideStatus = ref('');
  let moveGuideFen: string | null = null;
  let guideSearchId: number | null = null;
  let guideTimeout: ReturnType<typeof setTimeout> | null = null;
  let nativeCommands: Promise<unknown> = Promise.resolve();

  // The native process has one UCI search slot. A delayed hint stop must never stop
  // a newer opponent search, so serialize commands and guard queued starts by ID.
  function queueNativeCommand<T>(operation: () => Promise<T>): Promise<T> {
    const next = nativeCommands.then(operation);
    nativeCommands = next.catch(() => {});
    return next;
  }

  function clearGuideRequest() {
    if (guideTimeout !== null) clearTimeout(guideTimeout);
    guideTimeout = null;
    guideSearchId = null;
  }

  // AI & Analysis Watchdog Timers
  let aiWatchdogTimer: any = null;
  let analysisWatchdogTimer: any = null;

  const engineInfo = ref<EngineInfo>({
    depth: 0,
    scoreCp: null,
    scoreMate: null,
    nodes: 0,
    nps: 0,
    pv: [],
    bestMove: null,
    multipvLines: [],
  });

  const selectedMultiPv = ref<number>(1);
  const currentSearchId = ref<number>(0);
  const activeAiSearchId = ref<number | null>(null);
  const activeAnalysisFen = ref<string | null>(null);

  // Replay cursor
  const currentStep = ref<number>(0);
  const trendInitialFen = ref(INITIAL_FEN);
  const trendSamples = ref(new Map<string, XiangqiScoreSample>());
  let trendSearch: { id: number; fen: string; trendOnly: boolean } | null = null;
  function resetTrend(fen:string){
    trendSamples.value.clear();
    liveTrendAttempted.clear();
    cancelLiveTrend();
    trendInitialFen.value=fen;
    trendSearch=null;
  }
  function recordTrend(fen:string,cp:unknown,mate:unknown,depth:number,engine:string){
    if(gameMode.value==='study'||fen!==currentFen.value)return;
    const sample=xiangqiTrendScore(fen,cp,mate,depth,engine);
    if(!sample||!sample.depth)return;
    const previous=trendSamples.value.get(fen);
    if(previous?.engine===sample.engine && (previous.depth>sample.depth ||
      (previous.depth===sample.depth && previous.label===sample.label)))return;
    trendSamples.value.set(fen,sample);
  }


  // Listeners initialized flag
  let isListenerInit = false;

  // Board state mutation version for rock-solid Vue reactivity
  const boardVersion = ref(0);

  // Computed state
  const activeColor = computed(() => {
    boardVersion.value;
    return board.value.activeColor;
  });
  const grid = computed(() => {
    boardVersion.value;
    return board.value.grid.map(row => [...row]);
  });
  const history = computed(() => board.value.history);
  const trendFrames = computed(()=>{
    boardVersion.value;
    const copy=new XiangqiBoard(trendInitialFen.value);
    const frames=[copy.getFen()];
    for(const move of history.value){
      if(!copy.makeMove(move.from,move.to))break;
      frames.push(copy.getFen());
    }
    return frames;
  });
  const trendPoints = computed<TrendPoint[]>(()=>trendFrames.value.flatMap((fen,step)=>{
    const sample=trendSamples.value.get(fen);
    if(!sample)return [];
    return [{step,value:sample.value,label:sample.label,note:history.value[step-1]?.notation}];
  }));

  const lastMove = computed(() => {
    if (board.value.history.length === 0) return null;
    return board.value.history[board.value.history.length - 1];
  });

  const currentFen = computed(() => {
    boardVersion.value;
    return board.value.getFen();
  });

  const inCheckKingPos = computed(() => {
    boardVersion.value;
    if (board.value.isInCheck()) {
      for (let r = 0; r <= 9; r++) {
        for (let f = 0; f <= 8; f++) {
          const p = board.value.grid[r][f];
          if (p && p.type === 'k' && p.color === board.value.activeColor) {
            return { file: f, rank: r };
          }
        }
      }
    }
    return null;
  });

  const matchStatus = computed<MatchStatus>(() => {
    if (board.value.isGameOver().isOver) return 'game_over';
    if (isEngineError.value) return 'engine_error';
    if (isAiThinking.value) return 'ai_thinking';
    return 'user_turn';
  });

  const isUserTurn = computed(() => {
    if (isEngineError.value) return false;
    if (gameMode.value === 'pvp') return true;
    if (gameMode.value === 'study') {
      if (studySubMode.value === 'manual') return true;
      if (studySubMode.value === 'battle') {
        return activeColor.value === playerSide.value && !isAiThinking.value;
      }
      if (studySubMode.value === 'edit') return true;
    }
    if (gameMode.value === 'pve') {
      return activeColor.value === playerSide.value && !isAiThinking.value;
    }
    return true; // replay
  });

  function finishMoveGuide(lines: GuideLine[] = [], error?: string) {
    clearGuideRequest();
    if (!guideSurfaceActive || !moveGuideEnabled.value || !moveGuideFen || moveGuideFen !== (moveGuideTarget.value ?? currentFen.value)) return;
    const position = new XiangqiBoard(moveGuideFen);
    const seen = new Set<string>();
    const candidates = error ? [] : lines.sort((a,b) => a.rank - b.rank).flatMap(({ rank, uci, wdl }) => {
      if (!uci || seen.has(uci)) return [];
      const move = formatEngineGuide(position, uci);
      if (!move) return [];
      seen.add(uci);
      return [{ ...move, rank, winPercent: hintWinPercent(wdl) ?? guideOutcomes.get(uci)?.win ?? null }];
    });
    guideResultFen.value = moveGuideFen;
    guideCandidates.value = candidates;
    moveGuideStatus.value = candidates.length
      ? `${analysisEngineName.value}推荐：${candidates.map(m=>`${m.rank}. ${m.notation}`).join('　')}`
      : error || '这个局面没有可用的推荐走法。';
    scheduleLiveTrend();
  }

  function abortMoveGuide() {
    if (guideSearchId !== null) {
      clearGuideRequest();
      if (isBrowserAnalysis) {
        releaseBrowserWorker();
        browserAnalysisStatus.value = "";
      } else if (isTauri()) {
        void queueNativeCommand(() => invoke('stop_search')).catch(console.warn);
      }
    }
    guideResultFen.value = null;
    guideCandidates.value = [];
    moveGuideFen = null;
    guideLines.clear();
    guideOutcomes.clear();
  }

  function cancelMoveGuide() {
    moveGuideEnabled.value = false;
    abortMoveGuide();
    moveGuideStatus.value = '';
  }

  function suspendMoveGuide() {
    guideSurfaceActive = false;
    abortMoveGuide();
    moveGuideStatus.value = '';
    moveGuideTarget.value = null;
  }

  function activateMoveGuide(fen: string | null = null) {
    guideSurfaceActive = true;
    if (fen === moveGuideTarget.value) beginMoveGuide();
    else moveGuideTarget.value = fen;
  }

  function setMoveGuidePosition(fen: string | null) { moveGuideTarget.value = fen; }

  function toggleMoveGuide(fen: string | null = null) {
    if (moveGuideEnabled.value) return cancelMoveGuide();
    moveGuideEnabled.value = true;
    activateMoveGuide(fen);
  }

  function beginMoveGuide() {
    if (!guideSurfaceActive || !moveGuideEnabled.value) return;
    abortMoveGuide();
    cancelLiveTrend();
    moveGuideFen = moveGuideTarget.value ?? currentFen.value;
    moveGuideStatus.value = `${analysisEngineName.value}正在计算推荐走法…`;
    if (isAiThinking.value || (!moveGuideTarget.value && !isUserTurn.value)) {
      moveGuideStatus.value = isEngineError.value ? '引擎未就绪，暂时无法给出建议。' : '请等待轮到你走棋。';
      return;
    }
    if (new XiangqiBoard(moveGuideFen).isGameOver().isOver) {
      moveGuideStatus.value = '对局已结束，没有可提示的走法。';
      return;
    }
    const validation = validatePositionBeforeEngine(moveGuideFen);
    if (!validation.valid) {
      moveGuideStatus.value = `无法分析当前局面：${validation.reason}`;
      return;
    }
    if (isBrowserAnalysis) {
      startBrowserAnalysis(moveGuideFen, false, true);
      return;
    }
    if (!isEngineReady.value || !isTauri()) {
      moveGuideStatus.value = 'Pikafish 未就绪，暂时无法给出建议。';
      return;
    }

    const fen = moveGuideFen;
    const searchId = ++frontendSearchSeq;
    guideSearchId = searchId;
    const { searchType, limitValue, expectedTimeMs } = matchSearchLimits(useEngineSettingsStore());
    // A hint replaces current continuous analysis, but never a live opponent turn.
    clearAnalysisWatchdog();
    currentSearchId.value = 0;
    activeAnalysisFen.value = null;
    isAnalyzing.value = false;
    updateAiArrow(null, true);
    guideTimeout = setTimeout(() => {
      if (guideSearchId !== searchId) return;
      void queueNativeCommand(() => invoke('stop_search')).catch(console.warn);
      finishMoveGuide([], '引擎提示超时，请重试。');
    }, Math.max(8000, expectedTimeMs + 6000));
    void queueNativeCommand(async () => {
      if (guideSearchId !== searchId) return;
      await invoke<number>('search_position', { searchId, fen, moves: [], searchType, limitValue, isAiMove: false, multiPvOverride: HINT_RANKS.length });
    }).catch(() => {
      if (guideSearchId === searchId) finishMoveGuide([], '引擎未能计算建议，请重试。');
    });
  }

  // Post-flush coalesces position and turn updates; IDs reject older search replies.
  watch([boardVersion, gameMode, playerSide, studySubMode, moveGuideTarget, isAiThinking, isEngineReady], () => {
    if (guideSurfaceActive && moveGuideEnabled.value) beginMoveGuide();
  }, { flush:'post' });

  // Stabilized recommended arrow state
  const displayedAiArrow = ref<{ from: Position; to: Position } | null>(null);
  let lastArrowUpdate = 0;
  let pendingArrowTimer: any = null;
  let currentArrowMoveStr: string | null = null;

  function updateAiArrow(moveStr: string | null, forceImmediate: boolean = false) {
    if (!moveStr || moveStr.length < 4 || (gameMode.value === 'study' && !isStudyAnalyzing.value)) {
      if (pendingArrowTimer) {
        clearTimeout(pendingArrowTimer);
        pendingArrowTimer = null;
      }
      currentArrowMoveStr = null;
      displayedAiArrow.value = null;
      return;
    }

    if (moveStr === currentArrowMoveStr && displayedAiArrow.value !== null) {
      return;
    }

    let parsed: { from: Position; to: Position } | null = null;
    try {
      parsed = parseUciMove(moveStr);
    } catch {
      return;
    }
    if (!parsed) return;

    const now = Date.now();
    const elapsed = now - lastArrowUpdate;

    // Minimum 250ms visual stability window to eliminate directional twitching & flicker,
    // while updating immediately when search finishes or user selects a different MultiPV line.
    if (forceImmediate || displayedAiArrow.value === null || elapsed >= 250) {
      if (pendingArrowTimer) {
        clearTimeout(pendingArrowTimer);
        pendingArrowTimer = null;
      }
      currentArrowMoveStr = moveStr;
      displayedAiArrow.value = parsed;
      lastArrowUpdate = now;
    } else if (!pendingArrowTimer) {
      currentArrowMoveStr = moveStr;
      pendingArrowTimer = setTimeout(() => {
        pendingArrowTimer = null;
        if (gameMode.value === 'study' && !isStudyAnalyzing.value) {
          displayedAiArrow.value = null;
          currentArrowMoveStr = null;
          return;
        }
        if (currentArrowMoveStr) {
          try {
            displayedAiArrow.value = parseUciMove(currentArrowMoveStr);
            lastArrowUpdate = Date.now();
          } catch {
            // ignore parse error
          }
        }
      }, 250 - elapsed);
    } else {
      currentArrowMoveStr = moveStr;
    }
  }

  // Recommended arrow computed reading stabilized state
  const aiArrow = computed(() => {
    if (gameMode.value === 'study' && !isStudyAnalyzing.value) {
      return null;
    }
    return displayedAiArrow.value;
  });

  function clearAiWatchdog() {
    if (aiWatchdogTimer) {
      clearTimeout(aiWatchdogTimer);
      aiWatchdogTimer = null;
    }
  }

  function clearAnalysisWatchdog() {
    if (analysisWatchdogTimer) {
      clearTimeout(analysisWatchdogTimer);
      analysisWatchdogTimer = null;
    }
  }

  function handleAiFailure(reason: string) {
    clearAiWatchdog();
    isAiThinking.value = false;
    activeAiSearchId.value = null;
    isEngineError.value = true;
    engineErrorMsg.value = reason;
    engineStatusText.value = '引擎异常: ' + reason;
    console.error('[AI Failure]', reason);
  }

  // Initialize engine & listeners
  async function initEngine() {
    if (isListenerInit) return;
    isListenerInit = true;

    if (!isTauri()) {
      engineStatusText.value = '浏览器内置分析可用';
      return;
    }

    const engineSettings = useEngineSettingsStore();

    try {
      await listen<string>('engine-name', (e) => {
        engineName.value = e.payload;
      });

      await listen<UciOptionMeta[]>('engine-options', (e) => {
        engineSettings.availableOptions = e.payload;
      });

      await listen<boolean>('engine-ready', async () => {
        console.log('[AI Flow] Engine readyok confirmed -> engine-ready received');
        await engineSettings.fetchEngineStatus();
        if (!engineSettings.isEngineReady) return;
        await engineSettings.applySettings();
        isEngineReady.value = engineSettings.isEngineReady;
        isEngineError.value = false;
        engineErrorMsg.value = null;
        engineStatusText.value = '就绪';
        checkAiTurn();
      });

      await listen<string>('engine-status', (e) => {
        if (guideSearchId !== null && (e.payload === 'starting' || e.payload === 'stopped')) {
          finishMoveGuide([], 'Pikafish 尚未就绪，暂时无法给出建议。');
        }
        if (e.payload === 'starting') {
          isEngineReady.value = false;
          isAiThinking.value = false;
          isAnalyzing.value = false;
          clearAiWatchdog();
          clearAnalysisWatchdog();
          currentSearchId.value = 0;
          activeAiSearchId.value = null;
          activeAnalysisFen.value = null;
          updateAiArrow(null, true);
          engineStatusText.value = '启动皮卡鱼...';
        } else if (e.payload === 'stopped') {
          isEngineReady.value = false;
          isAiThinking.value = false;
          isAnalyzing.value = false;
          isStudyAnalyzing.value = false;
          clearAiWatchdog();
          clearAnalysisWatchdog();
          activeAnalysisFen.value = null;
          updateAiArrow(null, true);
          engineStatusText.value = '引擎已停止';
          if (
            (gameMode.value === 'pve' && activeColor.value !== playerSide.value) ||
            (gameMode.value === 'study' && studySubMode.value === 'battle' && activeColor.value !== playerSide.value)
          ) {
            handleAiFailure('引擎进程已退出');
          } else if (gameMode.value === 'study') {
            isEngineError.value = true;
            engineErrorMsg.value = '引擎已停止运行，请点击重新启动引擎。';
          }
        }
      });

      await listen<any>('engine-info', (e) => {
        const payload = e.payload;
        const rank=payload.multipv || 1;
        if(rank===1 && payload.search_id){
          const fen=payload.search_id===guideSearchId ? moveGuideFen :
            payload.search_id===currentSearchId.value && trendSearch && trendSearch.id===payload.search_id ? trendSearch.fen : null;
          if(fen)recordTrend(fen,payload.score_cp,payload.score_mate,payload.depth,engineName.value||'Pikafish');
        }
        if (guideSearchId !== null && payload.search_id === guideSearchId) {
          if (HINT_RANKS.some(n => n === rank) && typeof payload.pv?.[0] === 'string') {
            const depth = Number(payload.depth) || 0;
            const uci: string = payload.pv[0];
            const win = hintWinPercent(payload.wdl);
            // A later bound-only line can omit WDL. Reuse only an exact estimate
            // for this same move and search, never for a different rank or FEN.
            if (win !== null && (guideOutcomes.get(uci)?.depth ?? -1) <= depth) guideOutcomes.set(uci, { depth, win });
            const batch = guideLines.get(depth) ?? new Map<number, GuideLine>();
            batch.set(rank, { rank, uci, wdl: payload.wdl });
            guideLines.set(depth, batch);
          }
          return;
        }
        if(trendSearch && trendSearch.id===payload.search_id && trendSearch.trendOnly)return;

        if (!currentSearchId.value || (payload.search_id && payload.search_id !== currentSearchId.value)) {
          return;
        }

        // Active feedback received from engine - clear watchdog
        clearAnalysisWatchdog();

        // Auxiliary analysis guard: reject stale info if analysis is inactive or board FEN changed
        if (!isAiThinking.value) {
          if (gameMode.value === 'study' && !isStudyAnalyzing.value) {
            return;
          }
          if (activeAnalysisFen.value && board.value.getFen() !== activeAnalysisFen.value) {
            return;
          }
        }

        if (payload.depth !== undefined && payload.depth !== null) {
          engineInfo.value.depth = payload.depth;
        }
        if (payload.seldepth !== undefined && payload.seldepth !== null) {
          engineInfo.value.seldepth = payload.seldepth;
        }
        if (payload.time_ms !== undefined && payload.time_ms !== null) {
          engineInfo.value.timeMs = payload.time_ms;
        }
        if (payload.hashfull !== undefined && payload.hashfull !== null) {
          engineInfo.value.hashfull = payload.hashfull;
        }
        if (payload.nodes !== undefined && payload.nodes !== null) {
          engineInfo.value.nodes = payload.nodes;
        }
        if (payload.nps !== undefined && payload.nps !== null) {
          engineInfo.value.nps = payload.nps;
        }

        const lineNum = payload.multipv || 1;
        const existingIdx = engineInfo.value.multipvLines.findIndex(l => l.multipv === lineNum);
        const prevLine = existingIdx >= 0 ? engineInfo.value.multipvLines[existingIdx] : null;

        const lineObj: MultiPvLine = {
          multipv: lineNum,
          depth: payload.depth || (prevLine?.depth ?? 0),
          seldepth: payload.seldepth !== undefined && payload.seldepth !== null ? payload.seldepth : prevLine?.seldepth,
          scoreCp: payload.score_cp !== undefined ? payload.score_cp : (prevLine?.scoreCp ?? null),
          scoreMate: payload.score_mate !== undefined ? payload.score_mate : (prevLine?.scoreMate ?? null),
          nodes: payload.nodes !== undefined && payload.nodes !== null ? payload.nodes : (prevLine?.nodes ?? 0),
          nps: payload.nps !== undefined && payload.nps !== null ? payload.nps : (prevLine?.nps ?? 0),
          timeMs: payload.time_ms !== undefined && payload.time_ms !== null ? payload.time_ms : prevLine?.timeMs,
          hashfull: payload.hashfull !== undefined && payload.hashfull !== null ? payload.hashfull : prevLine?.hashfull,
          pv: (payload.pv && payload.pv.length > 0) ? payload.pv : (prevLine?.pv ?? []),
          bestMove: (payload.pv && payload.pv.length > 0) ? payload.pv[0] : (prevLine?.bestMove ?? ''),
        };

        if (existingIdx >= 0) {
          engineInfo.value.multipvLines[existingIdx] = lineObj;
        } else {
          engineInfo.value.multipvLines.push(lineObj);
          engineInfo.value.multipvLines.sort((a, b) => a.multipv - b.multipv);
        }

        if (lineNum === 1) {
          if (payload.score_cp !== undefined) {
            engineInfo.value.scoreCp = payload.score_cp;
          }
          if (payload.score_mate !== undefined) {
            engineInfo.value.scoreMate = payload.score_mate;
          }
          if (payload.pv && payload.pv.length > 0) {
            engineInfo.value.pv = payload.pv;
            engineInfo.value.bestMove = payload.pv[0];
          }
        }

        // Determine recommended move based on MultiPV selection
        let targetMoveStr: string | null = null;
        if (selectedMultiPv.value > 1) {
          const line = engineInfo.value.multipvLines.find(l => l.multipv === selectedMultiPv.value);
          targetMoveStr = line?.bestMove || null;
        } else {
          targetMoveStr = engineInfo.value.bestMove || (engineInfo.value.pv.length > 0 ? engineInfo.value.pv[0] : null);
        }

        if (targetMoveStr) {
          updateAiArrow(targetMoveStr, false);
        }
      });

      await listen<{ search_id: number; is_ai_move: boolean; bestmove: string }>('engine-bestmove', (e) => {
        const { bestmove, search_id, is_ai_move } = e.payload;
        console.log(`[AI Flow] engine-bestmove received: bestmove=${bestmove}, search_id=${search_id}, is_ai_move=${is_ai_move}, activeAiId=${activeAiSearchId.value}, isAiThinking=${isAiThinking.value}`);

        if (is_ai_move) {
          if (isAiThinking.value && activeAiSearchId.value === search_id) {
            clearAiWatchdog();
            isAiThinking.value = false;
            activeAiSearchId.value = null;
            engineInfo.value.bestMove = bestmove;
            updateAiArrow(null, true);
            console.log(`[AI Flow] Executing AI bestmove: ${bestmove}`);
            executeAiMove(bestmove);
          } else {
            console.warn(`[AI Flow] Discarded bestmove '${bestmove}': isAiThinking=${isAiThinking.value}, activeAiSearchId=${activeAiSearchId.value}, incomingId=${search_id}`);
          }
          return;
        }

        if (guideSearchId === search_id) {
          const batches = [...guideLines].filter(([, batch]) => batch.has(1))
            .sort(([depthA,a],[depthB,b]) => b.size - a.size || depthB - depthA);
          const batch = batches[0]?.[1];
          finishMoveGuide(batch ? [...batch.values()] : [{ rank: 1, uci: bestmove }]);
          return;
        }

        if(trendSearch?.id===search_id && trendSearch.trendOnly){
          if(currentSearchId.value===search_id)finishLiveTrend();
          return;
        }

        // Live analysis candidate move
        if (!currentSearchId.value || (search_id && search_id !== currentSearchId.value)) {
          return;
        }
        if (gameMode.value === 'study' && !isStudyAnalyzing.value) {
          return;
        }
        if (activeAnalysisFen.value && board.value.getFen() !== activeAnalysisFen.value) {
          return;
        }

        engineInfo.value.bestMove = bestmove;
        if (selectedMultiPv.value <= 1) {
          updateAiArrow(bestmove, true);
        }
        isAnalyzing.value = false;
      });

      // Start engine process
      engineStatusText.value = '启动皮卡鱼...';
      if (!await engineSettings.startPreferredEngine()) throw new Error(engineSettings.lastError || '启动皮卡鱼失败');
    } catch (err: any) {
      console.warn('Init engine error:', err);
      engineStatusText.value = engineSettings.lastError || '单机模式 (未加载引擎)';
    }
  }

  function releaseBrowserWorker() {
    browserAnalysisRequest++;
    if (browserAnalysisTimeout !== null) {
      clearTimeout(browserAnalysisTimeout);
      browserAnalysisTimeout = null;
    }
    browserAnalysisWorker?.terminate();
    browserAnalysisWorker = null;
  }

  function resetBrowserResults() {
    engineInfo.value = { depth: 0, scoreCp: null, scoreMate: null, nodes: 0, nps: 0, pv: [], bestMove: null, multipvLines: [] };
    selectedMultiPv.value = 1;
    updateAiArrow(null, true);
  }

  function cancelBrowserPositionAnalysis(status = '') {
    if (!isBrowserAnalysis) return;
    releaseBrowserWorker();
    clearAnalysisWatchdog();
    clearAiWatchdog();
    isAiThinking.value = false;
    activeAiSearchId.value = null;
    isAnalyzing.value = false;
    isStudyAnalyzing.value = false;
    activeAnalysisFen.value = null;
    browserAnalysisStatus.value = status;
    resetBrowserResults();
  }

  function updateBrowserResults(result: LocalAnalysisResult) {
    const { depth, nodes, timeMs, lines } = result;
    const nps = timeMs > 0 ? Math.round(nodes * 1000 / timeMs) : 0;
    const main = lines[0];
    if (!main) return;
    engineInfo.value = {
      depth, nodes, timeMs, nps, scoreCp: main.scoreCp, scoreMate: main.scoreMate,
      pv: main.pv, bestMove: main.pv[0],
      multipvLines: lines.map((line, index) => ({
        ...line, depth, nodes, timeMs, nps, multipv: index + 1, bestMove: line.pv[0],
      })),
    };
    if (selectedMultiPv.value > lines.length) selectedMultiPv.value = 1;
    updateAiArrow(lines[selectedMultiPv.value - 1]?.pv[0] ?? main.pv[0], true);
  }

  function startBrowserAnalysis(fen: string, playMove = false, guide = false, trendOnly = false) {
    if(trendOnly) releaseBrowserWorker();
    else cancelBrowserPositionAnalysis();
    const validation = validatePositionBeforeEngine(fen);
    if (!validation.valid) {
      const message = `无法分析当前局面：${validation.reason}`;
      if(trendOnly){finishLiveTrend();return;}
      browserAnalysisStatus.value = message;
      if (playMove) handleAiFailure(message);
      return;
    }

    const id = browserAnalysisRequest;
    if (guide) guideSearchId = id;
    else if(!trendOnly) activeAnalysisFen.value = fen;
    isAiThinking.value = playMove;
    isAnalyzing.value = !playMove && !guide && !trendOnly;
    isStudyAnalyzing.value = !playMove && !guide && !trendOnly && gameMode.value === 'study' && studySubMode.value === 'manual';
    if (playMove) {
      isEngineError.value = false;
      engineErrorMsg.value = null;
    }
    if(!trendOnly) browserAnalysisStatus.value = '正在本机搜索…';
    const fail = (message: string) => {
      if (id !== browserAnalysisRequest) return;
      releaseBrowserWorker();
      isAnalyzing.value = false;
      isStudyAnalyzing.value = false;
      if(!trendOnly) browserAnalysisStatus.value = message;
      if (playMove) handleAiFailure(message);
      if (guide) finishMoveGuide([], message);
      if (trendOnly) finishLiveTrend();
    };
    try {
      browserAnalysisWorker = new Worker(new URL('../core/chess/localAnalysis.worker.ts', import.meta.url), { type: 'module' });
      browserAnalysisWorker.onmessage = ({ data }: MessageEvent<LocalAnalysisResponse>) => {
        if (id !== browserAnalysisRequest || data.id !== id || (guide ? moveGuideFen !== fen : trendOnly ? !trendFrames.value.includes(fen) : currentFen.value !== fen)) return;
        if (data.phase === 'error') {
          fail('浏览器分析未能完成，请重试。');
          return;
        }
        const main=data.result.lines[0];
        if(main)recordTrend(fen,main.scoreCp,main.scoreMate,data.result.depth,'网页分析');
        if (trendOnly) {
          if (data.phase==='done'){releaseBrowserWorker();finishLiveTrend();}
          return;
        }
        if (guide) {
          if (data.phase === 'done') {
            releaseBrowserWorker();
            browserAnalysisStatus.value = '';
            finishMoveGuide(data.result.lines.map((line, i) => ({ rank: i + 1, uci: line.pv[0] })));
          }
          return;
        }
        if (playMove) {
          if (data.phase === 'done') {
            const best = data.result.lines[0]?.pv[0];
            cancelBrowserPositionAnalysis();
            if (best) executeAiMove(best);
            else handleAiFailure('内置引擎没有可执行的着法。');
          }
          return;
        }
        updateBrowserResults(data.result);
        if (data.phase === 'done') {
          releaseBrowserWorker();
          isAnalyzing.value = false;
          browserAnalysisStatus.value = data.result.lines.length
            ? `分析完成 · ${data.result.depth} 层 · ${data.result.nodes.toLocaleString()} 节点`
            : '当前局面已结束，没有可分析的后续走法。';
        }
      };
      browserAnalysisWorker.onerror = () => fail('无法启动浏览器分析，请刷新或换用支持 Web Worker 的浏览器。');
      browserAnalysisTimeout = setTimeout(() => fail('浏览器分析超时，可点击重新分析。'), 5000);
      const settings = useEngineSettingsStore();
      browserAnalysisWorker.postMessage({ id, fen, options: { multiPv: guide ? HINT_RANKS.length : trendOnly ? 1 : settings.multiPv } } satisfies LocalAnalysisRequest);
    } catch {
      fail('当前浏览器不支持本地分析，请刷新或更换浏览器。');
    }
  }

  watch(currentFen, fen => {
    if (isBrowserAnalysis && activeAnalysisFen.value && activeAnalysisFen.value !== fen) {
      cancelBrowserPositionAnalysis('局面已改变，可重新分析。');
    }
  });

  // Trigger search on current board position
  // Low-latency scoring never controls the board or displaces an opponent,
  // manual analysis, or hint. Fill still-valid earlier positions while idle.
  function cancelLiveTrend(){
    clearTimeout(liveTrendTimer);
    clearTimeout(liveTrendTimeout);
    if(liveTrendFen!==null){
      if(isBrowserAnalysis)releaseBrowserWorker();
      else if(trendSearch?.trendOnly && currentSearchId.value===trendSearch.id){
        currentSearchId.value=0;
        void queueNativeCommand(()=>invoke('stop_search')).catch(()=>{});
      }
    }
    liveTrendFen=null;
    liveTrendPending.value=false;
  }
  function finishLiveTrend(){
    if(liveTrendFen!==null)liveTrendAttempted.add(liveTrendFen);
    clearTimeout(liveTrendTimeout);
    liveTrendFen=null;
    liveTrendPending.value=false;
    scheduleLiveTrend();
  }
  function setLiveTrend(active:boolean){
    liveTrendEnabled.value=active;
    if(!active)cancelLiveTrend();
  }
  function scheduleLiveTrend(){
    clearTimeout(liveTrendTimer);
    if(!liveTrendEnabled.value || (!isBrowserAnalysis&&!isEngineReady.value) ||
      isAiThinking.value || isAnalyzing.value || guideSearchId!==null ||
      gameMode.value==='study' || gameMode.value==='replay')return;
    if(liveTrendFen!==null)return;
    liveTrendTimer=setTimeout(()=>{
      if(!liveTrendEnabled.value||isAiThinking.value||isAnalyzing.value||guideSearchId!==null)return;
      const frames=trendFrames.value;
      for(let step=frames.length-1;step>=0;step--){
        const fen=frames[step];
        if(trendSamples.value.has(fen)||liveTrendAttempted.has(fen)||
          (step===frames.length-1&&board.value.isGameOver().isOver))continue;
        liveTrendFen=fen;
        liveTrendPending.value=step===frames.length-1;
        liveTrendTimeout=setTimeout(()=>{
          liveTrendAttempted.add(fen);
          cancelLiveTrend();
          scheduleLiveTrend();
        },5500);
        void triggerAnalysis(false,fen);
        break;
      }
    },55);
  }
  watch([boardVersion,isEngineReady,liveTrendEnabled,isAiThinking,isAnalyzing,moveGuideEnabled,gameMode], ()=>{
    if(liveTrendFen!==null && (isAiThinking.value||isAnalyzing.value||liveTrendFen!==currentFen.value))cancelLiveTrend();
    scheduleLiveTrend();
  }, {flush:'post'});

  // Trigger search on current board position (or explicitly requested graph frame).
  async function triggerAnalysis(isAiMoveRequest: boolean = false, trendFen?:string) {
    const trendOnly=trendFen!==undefined;
    if(!trendOnly)cancelLiveTrend();
    if (guideSearchId !== null) {
      if (!isAiMoveRequest) return;
      abortMoveGuide();
    }
    const fen = trendFen??board.value.getFen();
    if (isBrowserAnalysis) {
      if (!isAiThinking.value) startBrowserAnalysis(fen, isAiMoveRequest, false, trendOnly);
      return;
    }

    // 0. Safety Boundary: Validate position before sending to Pikafish
    const validation = validatePositionBeforeEngine(fen);
    if (!validation.valid) {
      if(trendOnly){finishLiveTrend();return;}
      console.warn('[Pikafish Safety] Refused invalid position:', validation.reason);
      isAnalyzing.value = false;
      isStudyAnalyzing.value = false;
      isAiThinking.value = false;
      clearAiWatchdog();
      clearAnalysisWatchdog();
      updateAiArrow(null, true);
      isEngineError.value = true;
      engineErrorMsg.value = `当前局面无法由 Pikafish 正常分析: ${validation.reason}。请检查棋盘或手动修正。`;
      engineStatusText.value = '局面不符合引擎规则';
      return;
    }

    if (!isTauri() || !isEngineReady.value) return;

    // Avoid conflicting manual analysis if AI is calculating next move
    if (!isAiMoveRequest && isAiThinking.value) {
      return;
    }

    const engineSettings = useEngineSettingsStore();

    if (isAiMoveRequest) {
      // If background analysis is running, cleanly stop it first!
      if (isAnalyzing.value) {
        await stopAnalysis();
      }
      isAiThinking.value = true;
      isAnalyzing.value = false;
      isEngineError.value = false;
      engineErrorMsg.value = null;
      engineStatusText.value = '皮卡鱼思考中...';
    } else if (!trendOnly) {
      isAnalyzing.value = true;
      isEngineError.value = false;
      engineErrorMsg.value = null;
      engineStatusText.value = '实时分析中...';
    }

    let searchId = 0;
    try {
      let searchType: string;
      let limitValue: number | null = null;
      let expectedTimeMs = 2000;

      if (isAiMoveRequest) {
        ({ searchType, limitValue, expectedTimeMs } = matchSearchLimits(engineSettings));
      } else if(trendOnly){
        searchType='movetime';
        limitValue=600;
      } else {
        searchType = engineSettings.analysisSearchType;
        if (searchType === 'infinite') limitValue = null;
        else if (searchType === 'depth') limitValue = engineSettings.analysisDepth;
        else if (searchType === 'movetime') limitValue = engineSettings.analysisMovetimeMs;
        else if (searchType === 'nodes') limitValue = engineSettings.analysisNodes;
      }

      // Pre-allocate search ID so activeAiSearchId & currentSearchId are registered
      // BEFORE invoke starts and BEFORE Pikafish begins streaming events!
      searchId = ++frontendSearchSeq;
      currentSearchId.value = searchId;
      trendSearch = {id:searchId,fen,trendOnly};
      if(!trendOnly){
        engineInfo.value.depth = 0;
        engineInfo.value.seldepth = undefined;
        engineInfo.value.nodes = 0;
        engineInfo.value.nps = 0;
        engineInfo.value.timeMs = 0;
        engineInfo.value.multipvLines = [];
      }

      if (isAiMoveRequest) {
        updateAiArrow(null, true);
        activeAiSearchId.value = searchId;
        activeAnalysisFen.value = null;

        // Setup AI watchdog timer
        clearAiWatchdog();
        const timeoutMs = Math.max(8000, expectedTimeMs + 6000);
        aiWatchdogTimer = setTimeout(() => {
          if (isAiThinking.value && activeAiSearchId.value === searchId) {
            handleAiFailure('AI 思考超时，未收到引擎走法');
          }
        }, timeoutMs);
      } else if (!trendOnly) {
        activeAnalysisFen.value = fen;
        updateAiArrow(null, true);

        // Setup analysis watchdog timer (6s)
        clearAnalysisWatchdog();
        const analysisTimeoutMs = 6000;
        analysisWatchdogTimer = setTimeout(async () => {
          if ((isAnalyzing.value || isStudyAnalyzing.value) && currentSearchId.value === searchId) {
            console.warn(`[Analysis Watchdog] No engine feedback received for search ${searchId} in ${analysisTimeoutMs}ms. Recovering...`);
            await stopAnalysis(true);
            isStudyAnalyzing.value = false;
            isAnalyzing.value = false;
            updateAiArrow(null, true);
            isEngineError.value = true;
            engineErrorMsg.value = '当前局面无法由 Pikafish 正常分析（未收到引擎计算反馈），请检查棋盘识别结果。';
            engineStatusText.value = '分析未响应';
            if (!isEngineReady.value) {
              const settings = useEngineSettingsStore();
              await settings.restartEngine();
            }
          }
        }, analysisTimeoutMs);
      }

      console.log(`[AI Flow] invoke search_position: searchId=${searchId}, isAiMove=${isAiMoveRequest}, type=${searchType}, limit=${limitValue}, FEN='${fen}'`);
      await queueNativeCommand(async () => {
        if (currentSearchId.value !== searchId || (trendOnly ? !trendFrames.value.includes(fen) : currentFen.value !== fen)) return;
        await invoke<number>('search_position', {
          searchId, fen, moves: [], searchType, limitValue, isAiMove: isAiMoveRequest,
        });
      });
    } catch (err: any) {
      if (currentSearchId.value !== searchId) return;
      console.error('Search error:', err);
      clearAnalysisWatchdog();
      if(trendOnly){finishLiveTrend();return;}
      if (isAiMoveRequest) {
        handleAiFailure(String(err));
      } else {
        isAnalyzing.value = false;
        isStudyAnalyzing.value = false;
        isEngineError.value = true;
        engineErrorMsg.value = `引擎启动分析失败: ${String(err?.message || err)}`;
        engineStatusText.value = '分析启动失败';
      }
    }
  }

  async function stopAnalysis(forceStopAi: boolean = false) {
    if (guideSearchId !== null) abortMoveGuide();
    cancelLiveTrend();
    if (isBrowserAnalysis) {
      if (forceStopAi || !isAiThinking.value) cancelBrowserPositionAnalysis('分析已停止。');
      return;
    }

    clearAnalysisWatchdog();
    updateAiArrow(null, true);
    activeAnalysisFen.value = null;
    isAnalyzing.value = false;

    if (isAiThinking.value && !forceStopAi) {
      return;
    }

    if (forceStopAi || isAiThinking.value) {
      clearAiWatchdog();
      isAiThinking.value = false;
      activeAiSearchId.value = null;
    }

    currentSearchId.value = 0;
    engineStatusText.value = '分析已停止';

    if (!isTauri()) return;
    try {
      await queueNativeCommand(() => invoke('stop_search'));
    } catch (e) {
      console.warn('Stop search error:', e);
    }
  }

  function executeAiMove(uci: string) {
    clearAiWatchdog();

    if (!uci || uci === '(none)' || uci.length < 4) {
      const over = board.value.isGameOver();
      if (over.isOver) {
        sound.play('end');
      } else {
        handleAiFailure('AI 无合法走法 (已认输或困毙)');
      }
      return;
    }

    try {
      const { from, to } = parseUciMove(uci);

      if (isNaN(from.file) || isNaN(from.rank) || isNaN(to.file) || isNaN(to.rank)) {
        handleAiFailure('AI 走法格式异常: ' + uci);
        return;
      }

      const piece = board.value.grid[from.rank]?.[from.file];
      if (!piece || piece.color !== activeColor.value) {
        handleAiFailure('AI 走法与当前执棋方不符: ' + uci);
        return;
      }

      const legalMoves = board.value.getLegalMoves(from);
      const isLegal = legalMoves.some(m => m.file === to.file && m.rank === to.rank);
      if (!isLegal) {
        handleAiFailure('AI 走法不符合规则: ' + uci);
        return;
      }

      const move = board.value.makeMove(from, to);
      if (move) {
        boardVersion.value++;
        isEngineError.value = false;
        engineErrorMsg.value = null;
        currentStep.value = board.value.history.length;

        if (move.captured) {
          sound.play('eat');
        } else {
          sound.play('move');
        }

        if (board.value.isInCheck()) {
          sound.play('check');
        }

        const over = board.value.isGameOver();
        if (over.isOver) {
          sound.play('end');
        } else if (autoAnalysis.value || (gameMode.value === 'study' && isStudyAnalyzing.value)) {
          triggerAnalysis(false);
        }
      } else {
        handleAiFailure('落子执行失败: ' + uci);
      }
    } catch (err: any) {
      handleAiFailure('执行走棋异常: ' + String(err));
    }
  }

  function resumeBrowserOpponent() {
    if (isBrowserAnalysis && gameMode.value === 'pve' && activeColor.value !== playerSide.value &&
        !isAiThinking.value && !isEngineError.value) checkAiTurn();
  }

  function checkAiTurn() {
    clearAiWatchdog();
    console.log(`[AI Flow] checkAiTurn: gameMode=${gameMode.value}, activeColor=${activeColor.value}, playerSide=${playerSide.value}, isAiThinking=${isAiThinking.value}`);
    if (gameMode.value === 'pve' && activeColor.value !== playerSide.value) {
      const over = board.value.isGameOver();
      if (!over.isOver) {
        triggerAnalysis(true);
      }
    } else if (gameMode.value === 'study' && studySubMode.value === 'battle' && activeColor.value !== playerSide.value) {
      const over = board.value.isGameOver();
      if (!over.isOver) {
        triggerAnalysis(true);
      }
    } else if (autoAnalysis.value || (gameMode.value === 'study' && isStudyAnalyzing.value)) {
      if (!isAiThinking.value) {
        triggerAnalysis(false);
      }
    }
  }

  async function retryAiMove() {
    clearAiWatchdog();
    if (isAiThinking.value) {
      await stopAnalysis(true);
    }
    isEngineError.value = false;
    engineErrorMsg.value = null;
    engineStatusText.value = '正在重试 AI 搜索...';
    checkAiTurn();
  }

  async function restartEngineAndResume() {
    clearAiWatchdog();
    await stopAnalysis(true);
    isEngineError.value = false;
    engineErrorMsg.value = null;
    engineStatusText.value = '正在重启引擎...';
    const settings = useEngineSettingsStore();
    const ok = await settings.restartEngine();
    if (ok) {
      checkAiTurn();
    } else {
      handleAiFailure('引擎重启失败: ' + (settings.lastError || '未知错误'));
    }
  }

  function selectSquare(pos: Position) {
    if (!isUserTurn.value) return;

    const piece = board.value.grid[pos.rank][pos.file];

    // If clicking on a friendly piece
    if (piece && piece.color === activeColor.value) {
      selectedPos.value = pos;
      legalTargets.value = board.value.getLegalMoves(pos);
      sound.play('pick');
      return;
    }

    // Otherwise clear selection
    selectedPos.value = null;
    legalTargets.value = [];
  }

  function makeUserMove(from: Position, to: Position) {
    if (!isUserTurn.value) return;

    const move = board.value.makeMove(from, to);
    if (!move) return;

    updateAiArrow(null, true);
    console.log(`[AI Flow] makeUserMove: from=(${from.file},${from.rank}) to=(${to.file},${to.rank}), FEN=${board.value.getFen()}`);
    boardVersion.value++;
    selectedPos.value = null;
    legalTargets.value = [];
    currentStep.value = board.value.history.length;

    // Clear old candidate lines for new position
    engineInfo.value.multipvLines = [];
    selectedMultiPv.value = 1;

    if (move.captured) {
      sound.play('eat');
    } else {
      sound.play('move');
    }

    if (board.value.isInCheck()) {
      sound.play('check');
    }

    const over = board.value.isGameOver();
    if (over.isOver) {
      sound.play('end');
    } else {
      checkAiTurn();
    }
  }

  async function undo() {
    clearAiWatchdog();
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    } else {
      updateAiArrow(null, true);
    }
    isEngineError.value = false;
    engineErrorMsg.value = null;

    if (gameMode.value === 'pve' || (gameMode.value === 'study' && studySubMode.value === 'battle')) {
      // In battle mode:
      // If it is AI turn (player just moved, AI has not moved yet): only undo 1 move
      if (activeColor.value !== playerSide.value) {
        if (board.value.history.length >= 1) {
          board.value.undoMove();
        }
      } else {
        // If it is player turn (AI finished moving): undo 2 moves (AI move + player move)
        if (board.value.history.length >= 2) {
          board.value.undoMove();
          board.value.undoMove();
        } else if (board.value.history.length === 1) {
          board.value.undoMove();
        }
      }
    } else {
      // PVP or study manual mode: undo 1 single move
      board.value.undoMove();
    }

    boardVersion.value++;
    selectedPos.value = null;
    legalTargets.value = [];
    currentStep.value = board.value.history.length;
    engineInfo.value.multipvLines = [];
    selectedMultiPv.value = 1;
    sound.play('undo');

    checkAiTurn();
  }

  async function newGame(mode: GameMode = 'pve', side: PieceColor = 'red') {
    clearAiWatchdog();
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    } else {
      updateAiArrow(null, true);
    }
    isEngineError.value = false;
    engineErrorMsg.value = null;

    gameMode.value = mode;
    playerSide.value = side;
    flipped.value = side === 'black';

    board.value.reset(INITIAL_FEN);
    resetTrend(board.value.getFen());
    boardVersion.value++;
    selectedPos.value = null;
    legalTargets.value = [];
    currentStep.value = 0;

    engineInfo.value = {
      depth: 0,
      scoreCp: null,
      scoreMate: null,
      nodes: 0,
      nps: 0,
      pv: [],
      bestMove: null,
      multipvLines: [],
    };
    selectedMultiPv.value = 1;

    sound.play('begin');
    checkAiTurn();
  }

  // Study Mode Specific Actions
  async function enterStudyMode(subMode: StudySubMode = 'manual') {
    clearAiWatchdog();
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    } else {
      updateAiArrow(null, true);
    }
    gameMode.value = 'study';
    studySubMode.value = subMode;
    isEngineError.value = false;
    engineErrorMsg.value = null;
    selectedPos.value = null;
    legalTargets.value = [];
    engineInfo.value.multipvLines = [];
    selectedMultiPv.value = 1;
  }

  async function exitStudyMode() {
    clearAiWatchdog();
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    }
    isStudyAnalyzing.value = false;
    updateAiArrow(null, true);
    gameMode.value = 'pve';
    isEngineError.value = false;
    engineErrorMsg.value = null;
    selectedPos.value = null;
    legalTargets.value = [];
  }

  async function setStudySubMode(mode: StudySubMode) {
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    } else {
      updateAiArrow(null, true);
    }
    studySubMode.value = mode;
    isEngineError.value = false;
    engineErrorMsg.value = null;
    selectedPos.value = null;
    legalTargets.value = [];
    if (mode === 'battle') {
      checkAiTurn();
    }
  }

  async function setActiveColor(color: PieceColor) {
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    } else {
      updateAiArrow(null, true);
    }
    board.value.activeColor = color;
    boardVersion.value++;
    selectedPos.value = null;
    legalTargets.value = [];
    currentStep.value = board.value.history.length;
    engineInfo.value.multipvLines = [];
    selectedMultiPv.value = 1;
    if (gameMode.value === 'study' && studySubMode.value === 'battle') {
      checkAiTurn();
    } else if (isStudyAnalyzing.value) {
      triggerAnalysis(false);
    }
  }

  async function resetToPreset(fen: string = INITIAL_FEN) {
    clearAiWatchdog();
    clearAnalysisWatchdog();
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    } else {
      updateAiArrow(null, true);
    }
    isStudyAnalyzing.value = false;
    activeAnalysisFen.value = null;
    board.value.reset(fen);
    resetTrend(board.value.getFen());
    boardVersion.value++;
    selectedPos.value = null;
    legalTargets.value = [];
    board.value.history = [];
    currentStep.value = 0;
    engineInfo.value.multipvLines = [];
    selectedMultiPv.value = 1;
    isEngineError.value = false;
    engineErrorMsg.value = null;
    if (gameMode.value === 'study' && studySubMode.value === 'battle') {
      checkAiTurn();
    }
  }

  async function importNewPosition(fen: string, color?: PieceColor) {
    clearAiWatchdog();
    clearAnalysisWatchdog();
    if (isAiThinking.value || isAnalyzing.value) {
      await stopAnalysis(true);
    } else {
      updateAiArrow(null, true);
    }
    isStudyAnalyzing.value = false;
    activeAnalysisFen.value = null;
    currentSearchId.value = 0;

    engineInfo.value = {
      depth: 0,
      scoreCp: null,
      scoreMate: null,
      nodes: 0,
      nps: 0,
      pv: [],
      bestMove: null,
      multipvLines: [],
    };
    selectedMultiPv.value = 1;
    isEngineError.value = false;
    engineErrorMsg.value = null;

    board.value.reset(fen);
    if (color) {
      board.value.activeColor = color;
    }
    resetTrend(board.value.getFen());
    boardVersion.value++;
    selectedPos.value = null;
    legalTargets.value = [];
    board.value.history = [];
    currentStep.value = 0;

    const validation = validatePositionBeforeEngine(board.value.getFen());
    if (!validation.valid) {
      isEngineError.value = true;
      engineErrorMsg.value = `局面提示: ${validation.reason}。进入“开启皮卡鱼深度解局”前请先在棋盘上修正。`;
      engineStatusText.value = '局面待核对修正';
    } else {
      engineStatusText.value = '局面已就绪，点击“开启皮卡鱼深度解局”开始分析';
    }
  }

  function loadCustomFen(fen: string): { success: boolean; error?: string } {
    try {
      const clean = fen.trim();
      if (!clean) return { success: false, error: 'FEN 字符串不能为空' };
      resetToPreset(clean);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: String(e.message || e) };
    }
  }

  function triggerStudyAiMove() {
    if (isAiThinking.value) return;
    const over = board.value.isGameOver();
    if (!over.isOver) {
      triggerAnalysis(true);
    }
  }

  async function toggleStudyAnalysis() {
    if (isBrowserAnalysis) {
      if (isStudyAnalyzing.value) cancelBrowserPositionAnalysis('分析已停止。');
      else if (!isAiThinking.value) startBrowserAnalysis(board.value.getFen());
      return;
    }
    if (!isStudyAnalyzing.value) {
      const fen = board.value.getFen();
      const validation = validatePositionBeforeEngine(fen);
      if (!validation.valid) {
        isStudyAnalyzing.value = false;
        isAnalyzing.value = false;
        isAiThinking.value = false;
        clearAiWatchdog();
        clearAnalysisWatchdog();
        updateAiArrow(null, true);
        isEngineError.value = true;
        engineErrorMsg.value = `当前局面无法由 Pikafish 正常分析: ${validation.reason}。请检查棋盘或手动修正。`;
        engineStatusText.value = '局面不符合引擎规则';
        return;
      }
      isStudyAnalyzing.value = true;
      triggerAnalysis(false);
    } else {
      isStudyAnalyzing.value = false;
      await stopAnalysis(false);
    }
  }

  function setPieceAt(pos: Position, piece: { type: PieceType; color: PieceColor } | null) {
    updateAiArrow(null, true);
    if (piece) {
      board.value.grid[pos.rank][pos.file] = {
        color: piece.color,
        type: piece.type,
        id: `p_${piece.color}_${piece.type}_${pos.rank}_${pos.file}_${Date.now()}`,
      };
    } else {
      board.value.grid[pos.rank][pos.file] = null;
    }
    boardVersion.value++;
    currentStep.value = board.value.history.length;
  }

  function clearBoard() {
    updateAiArrow(null, true);
    for (let r = 0; r < 10; r++) {
      for (let f = 0; f < 9; f++) {
        board.value.grid[r][f] = null;
      }
    }
    board.value.history = [];
    boardVersion.value++;
    currentStep.value = 0;
  }

  function flipBoard() {
    flipped.value = !flipped.value;
  }

  function jumpToStep(step: number) {
    if (step < 0 || step > board.value.history.length) return;
    updateAiArrow(null, true);
    currentStep.value = step;
    if (autoAnalysis.value || isAnalyzing.value || isStudyAnalyzing.value) {
      triggerAnalysis(false);
    }
  }

  function toggleAnalysis() {
    autoAnalysis.value = !autoAnalysis.value;
    if (autoAnalysis.value) {
      triggerAnalysis(false);
    } else {
      stopAnalysis(false);
    }
  }

  function selectMultiPvLine(lineIndex: number) {
    selectedMultiPv.value = lineIndex;
    const line = engineInfo.value.multipvLines.find(l => l.multipv === lineIndex);
    let moveStr = line?.bestMove || null;
    if (!moveStr && lineIndex === 1) {
      moveStr = engineInfo.value.bestMove || (engineInfo.value.pv.length > 0 ? engineInfo.value.pv[0] : null);
    }
    if (moveStr) {
      updateAiArrow(moveStr, true);
    }
  }

  return {
    board,
    grid,
    activeColor,
    history,
    trendInitialFen,
    trendFrames,
    trendPoints,
    setLiveTrend,
    liveTrendPending,
    lastMove,
    selectedPos,
    legalTargets,
    flipped,
    gameMode,
    studySubMode,
    playerSide,
    aiThinkingTimeMs,
    isEngineReady,
    isAiThinking,
    isAnalyzing,
    isStudyAnalyzing,
    isEngineError,
    engineErrorMsg,
    matchStatus,
    engineName,
    isBrowserAnalysis,
    analysisEngineName,
    browserAnalysisStatus,
    cancelBrowserPositionAnalysis,
    resumeBrowserOpponent,
    engineStatusText,
    engineInfo,
    selectedMultiPv,
    aiArrow,
    inCheckKingPos,
    isUserTurn,
    currentStep,
    currentFen,
    autoAnalysis,
    moveGuideEnabled,
    moveGuide,
    moveGuideCandidates,
    setMoveGuidePosition,
    activateMoveGuide,
    suspendMoveGuide,
    toggleMoveGuide,
    cancelMoveGuide,
    moveGuideStatus,

    initEngine,
    selectSquare,
    makeUserMove,
    undo,
    newGame,
    flipBoard,
    jumpToStep,
    triggerAnalysis,
    stopAnalysis,
    toggleAnalysis,
    selectMultiPvLine,
    checkAiTurn,
    retryAiMove,
    restartEngineAndResume,
    executeAiMove,

    // Study mode exports
    enterStudyMode,
    exitStudyMode,
    setStudySubMode,
    setActiveColor,
    resetToPreset,
    importNewPosition,
    loadCustomFen,
    triggerStudyAiMove,
    toggleStudyAnalysis,
    setPieceAt,
    clearBoard,
    updateAiArrow,
    activeAnalysisFen,
  };
});
