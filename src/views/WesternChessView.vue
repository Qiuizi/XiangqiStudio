<template>
  <section class="western-view studio-game">
    <BoardRoom title="国际象棋" :status="status" :step="previewStep ?? history.length" :total="history.length" @select="previewAt">
      <template #tools>
        <button v-if="previewStep!==null" type="button" class="return-live" @click="previewAt(history.length)">返回对局</button>
        <ReviewBranchButton :source="reviewSource" :flipped="flipped"/>
        <button type="button" class="ai-hint-toggle" :aria-pressed="hintsOn" @click="hintsOn=!hintsOn"><HintIcon :size="15"/>AI 提示</button>
      </template>
      <div ref="boardArea" class="studio-western-board">
        <div ref="boardEl" class="chessboard" role="group" aria-label="国际象棋棋盘">
          <div class="board-grid">
            <button
              v-for="square in squares"
              :key="square.id"
              type="button"
              class="square"
              :class="{
                dark: square.dark, selected: previewStep === null && selected === square.id, legal: previewStep === null && targets.has(square.id),
                recent: displayedMove?.from === square.id || displayedMove?.to === square.id,
                checked: displayedCheck && square.piece?.type === 'k' && square.piece?.color === displayedTurn,
              }"
              :aria-label="squareAria(square.id, square.label)"
              :data-square="square.id"
              :aria-pressed="previewStep === null && selected === square.id"
              :disabled="boardLocked"
              @click="selectSquare(square.id)"
            >
              <span v-if="square.rankLabel" class="rank-label" aria-hidden="true">{{ square.rankLabel }}</span>
              <span v-if="square.fileLabel" class="file-label" aria-hidden="true">{{ square.fileLabel }}</span>
              <PieceIcon v-if="square.piece" :kind="square.piece.type" :side="square.piece.color" />
              <span v-if="hintBadges.get(square.id)" class="hint-badge"
                :class="{ first: hintBadges.get(square.id)?.some(h => h.rank === 1) }"
                :title="hintDescription(square.id)"
                :data-hint-square="square.id" aria-hidden="true">{{ hintBadges.get(square.id)?.map(h => h.rank).join('·') }}</span>
            </button>
          </div>
          <svg v-if="shownArrows.length" class="hint-arrows" viewBox="0 0 8 8" aria-hidden="true">
            <defs>
              <marker v-for="rank in HINT_RANKS" :id="hintMarkerId + rank" :key="rank"
                viewBox="0 0 10 10" refX="8" refY="5" markerWidth=".28" markerHeight=".28"
                markerUnits="userSpaceOnUse" orient="auto" overflow="visible">
                <path d="M0 0L9 5L0 10Z" :class="`arrow-head rank-${rank}`" />
              </marker>
            </defs>
            <g v-for="pick in shownArrows" :key="pick.uci" class="hint-arrow"
              :class="[`rank-${pick.rank}`, { emphasized: activeHint === pick.uci }]"
              :data-hint-line="pick.uci" :data-from="pick.from" :data-to="pick.to">
              <circle :cx="pick.geometry.from.x" :cy="pick.geometry.from.y" r=".41" class="hint-origin" />
              <path :d="pick.path" class="arrow-halo" />
              <path :d="pick.path"
                class="arrow-shaft" :marker-end="`url(#${hintMarkerId}${pick.rank})`" />
            </g>
          </svg>
        </div>
      </div>
      <template #header><span class="side-label"><span class="turn-dot" :class="displayedTurn"></span>{{displayedTurn==='w'?'白方':'黑方'}}</span></template>
      <template #panel>
        <label class="field match-mode">对弈方式
          <select aria-label="对局模式" v-model="mode" :disabled="previewStep !== null" @change="changePlayMode">
            <option value="local">同屏双人</option>
            <option value="computer">人机对弈（执白）</option>
          </select>
        </label>
        <div v-if="canRetry || nativeEngine && busy" class="actions">
          <button v-if="canRetry" class="text-btn" type="button" :disabled="previewStep !== null" @click="playEngine">重试 AI 落子</button>
          <button v-if="nativeEngine && busy" class="text-btn" type="button"
            :disabled="finishPending" @click="finishEngineMove">用当前最佳走法落子</button>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>

        <div class="actions studio-actions">
          <button :disabled="history.length === 0 || previewStep !== null" @click="undo">悔棋</button>
          <button @click="flipped = !flipped">翻转</button>
          <button :disabled="previewStep !== null" @click="resetGame">新局</button>
          <button :disabled="history.length === 0" @click="downloadPgn">导出 PGN</button>
        </div>
        <div class="turn-card" v-if="previewStep===null && nativeEngine && busy && nativePlayingDepth"><small>搜索深度 {{nativePlayingDepth}}</small></div>
        <span v-if="hintsOn" class="hint-status" role="status">{{hintStatus}}</span>
        <ol v-if="visibleHints.length" class="hint-picks" role="list" aria-label="AI 推荐走法">
          <li v-for="pick in visibleHints" :key="pick.uci">
            <button type="button" class="hint-pick" :data-hint-pick="pick.uci"
              :aria-pressed="pinnedHint === pick.uci" :style="{ '--hint-color': HINT_COLORS[pick.rank-1] }"
              :aria-label="`第 ${pick.rank} 选：${westernHintDescription(pick)}，${formatHintWin(pick.winPercent)}（高亮箭头）`"
              :title="`${westernHintDescription(pick)} · ${pick.san}`"
              @mouseenter="hoveredHint = pick.uci" @mouseleave="hoveredHint = null"
              @focus="hoveredHint = pick.uci" @blur="hoveredHint = null"
              @click="toggleHintArrow(pick.uci)">
              <strong>{{ pick.rank }}</strong>
              <span class="hint-route-copy">
                <span class="hint-piece">{{ pick.color === 'w' ? '白' : '黑' }}{{ PIECE_LABELS[pick.piece] }}</span>
                <span class="hint-coordinates">{{ pick.from }} <span aria-hidden="true">→</span><span class="hint-visually-hidden">到</span> {{ pick.to }}</span>
                <small v-if="pick.detail">{{ pick.detail }}</small>
                <small class="hint-win" title="引擎估算的当前执棋方胜率，不含和棋">{{ formatHintWin(pick.winPercent) }}</small>
              </span>
            </button>
          </li>
        </ol>
        <button v-if="(hintsOn || nativeEngine) && usingNativeAnalysis && !executable" type="button" class="text-btn hint-setup"
          @click="requestEngineSettings('westernChess')">打开引擎设置</button>
        <section class="chess-trend" aria-label="局势趋势">
          <PositionTrend :source="trendSource==='native' ? 'Stockfish' : '网页估算'" :points="trendPoints" :step="previewStep ?? history.length" :total="history.length"
            top-label="白方占优" bottom-label="黑方占优" live :pending="livePending" :empty="trendEmpty" @select="previewAt" />
          <ul v-if="mateSamples.length" class="mate-samples" aria-label="将杀记录">
            <li v-for="sample in mateSamples" :key="sample.step">
              <button class="text-btn" type="button" @click="previewAt(sample.step)">
                {{ stepLabel(sample.step) }} · {{ formatAnalysisScore(sample.line.score, sample.side) }}
              </button>
            </li>
          </ul>
        </section>
        <div v-if="canClaimDraw && previewStep === null" class="draw-claim">
          <button class="text-btn" type="button" @click="beginDrawClaim">申请和棋</button>
          <div v-if="showDrawClaim" class="field">
            <label for="western-claim-move">声明一手使和棋条件成立的走法（不执行落子）</label>
            <select id="western-claim-move" v-model="intendedClaim" aria-label="和棋声明走法">
              <option v-for="option in drawOptions.intended" :key="option.move.lan" :value="option.move.lan">
                {{ option.move.san }} · {{ drawLabels[option.reason] }}
              </option>
            </select>
            <div class="actions">
              <button type="button" :disabled="!intendedClaim" @click="confirmIntendedClaim">确认申请</button>
              <button type="button" @click="showDrawClaim = false">取消申请</button>
            </div>
          </div>
        </div>
        <section class="analysis-panel" aria-label="局面分析">
          <div class="analysis-head">
            <h2>局面分析</h2>
            <button v-if="analyzing" class="text-btn" type="button" :disabled="finishPending" @click="stopAnalysis">停止分析</button>
            <button v-else class="text-btn" type="button" :disabled="busy || over || !!pendingPromotion || previewStep !== null || (usingNativeAnalysis && !executable)"
              @click="analyzePosition">分析当前局面</button>
          </div>
          <div aria-live="polite">
            <p v-if="analyzing && usingNativeAnalysis" class="hint">正在分析，可随时停止。</p>
            <p v-else-if="analyzing" class="hint">正在计算候选走法；首次加载可能较慢。</p>
            <p v-if="analysisError" class="error">{{ analysisError }}</p>
            <template v-if="analysisRows.length && previewStep === null">
              <p class="hint">白方视角：正分利白，负分利黑。</p>
              <ol class="analysis-lines">
                <li v-for="line in analysisRows" :key="line.rank">
                  <div><strong>{{ line.score }}</strong> <small>深度 {{ line.depth }}</small></div>
                  <span>{{ line.moves }}</span>
                </li>
              </ol>
            </template>
          </div>
        </section>
        <div v-if="history.length" class="moves">
          <h2>棋谱 <small>{{ history.length }} 步</small></h2>
          <ol>
            <li v-for="(pair, index) in turns" :key="index">
              <span>{{ index + 1 }}.</span>
              <button v-for="(move, side) in pair" :key="side" type="button"
                :aria-label="`回看第 ${index * 2 + side + 1} 步：${move}`"
                :aria-current="previewStep === index * 2 + side + 1 ? 'step' : undefined"
                @click="previewAt(index * 2 + side + 1)">{{ move }}</button>
            </li>
          </ol>
        </div>
      </template>
    </BoardRoom>
    <dialog ref="promotionDialog" class="promotion-dialog" aria-labelledby="western-promotion-title"
      aria-describedby="western-promotion-help" @cancel.prevent="cancelPromotion">
      <template v-if="pendingPromotion">
        <h2 id="western-promotion-title">兵升变</h2>
        <p id="western-promotion-help">兵即将到达 {{ pendingPromotion.to }}，请选一枚棋子。</p>
        <div class="promotion-options">
          <button v-for="(piece, index) in pendingPromotion.choices" :key="piece" type="button"
            :autofocus="index === 0" @click="promote(piece)">
            <PieceIcon :kind="piece" :side="turn" />
            <span>{{ PIECE_LABELS[piece] }}</span>
          </button>
        </div>
        <button class="text-btn promotion-cancel" type="button" @click="cancelPromotion">取消</button>
      </template>
    </dialog>
  </section>
</template>
<script setup lang="ts">
import BoardRoom from '../components/layout/BoardRoom.vue';
import { Lightbulb as HintIcon } from 'lucide-vue-next';
import ReviewBranchButton from '../components/layout/ReviewBranchButton.vue';
import type { ReviewSource } from '../core/reviewBranches';

import { HINT_COLORS, HINT_RANKS, formatHintWin } from '../core/hintOutcomes';
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, triggerRef, useId, watch } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { storeToRefs } from 'pinia';
import { useAiHintsStore } from '../stores/aiHintsStore';
import { Chess, type Move, type Square } from 'chess.js';
import { importedBoard, westernPositionFromImage } from '../core/importedBoard';
import { applyUci, chessOutcome, drawClaimOptions, exportPgn, type DrawClaim, type DrawReason, PIECE_LABELS, promotionChoices, type Promotion, uciHistory, undoDecision } from '../core/westernChess/game';
import { sound } from '../core/sound';
import { analysisSan, formatAnalysisScore, parseUciAnalysis, searchStockfish, type AnalysisLine, type StockfishResult } from '../core/westernChess/stockfishWeb';
import { cancelNativeStockfish, finishNativeStockfish, newStockfishLineBatch, newStockfishRequestId, searchNativeStockfish,
  type NativeSearchOptions } from '../core/westernChess/stockfishNative';
import PositionTrend from '../components/chess/PositionTrend.vue';
import PieceIcon from '../components/westernChess/PieceIcon.vue';
import { requestEngineSettings, useWesternEngineSettings } from '../stores/gameEnginePreferences';
import { sharesWesternHintRay, rankedWesternHints, westernHintArrow, westernHintDescription, type WesternHint } from '../core/westernChess/rankedHints';

const desktop = isTauri();
const game = shallowRef(new Chess());
const imageStartFen = ref<string>();
const selected = ref<Square | null>(null);
const pendingPromotion = ref<{ from: Square; to: Square; choices: Promotion[] } | null>(null);
const promotionDialog = ref<HTMLDialogElement | null>(null);
const boardEl = ref<HTMLElement | null>(null);
const boardArea = ref<HTMLElement | null>(null);

watch(pendingPromotion, (pending, previous) => {
  const dialog = promotionDialog.value;
  if (!dialog) return;
  if (pending && !dialog.open) dialog.showModal();
  if (!pending && dialog.open) {
    dialog.close();
    if (previous) {
      // If the move ended the game or an engine is playing, there is no active board focus target.
      const square = selected.value === previous.from ? previous.from : previous.to;
      boardEl.value?.querySelector<HTMLButtonElement>(`[data-square="${square}"]:not(:disabled)`)?.focus({ preventScroll: true });
    }
  }
}, { flush: 'post' });
const flipped = ref(false);
const mode = ref<'local' | 'computer'>('local');
const { executable, skill, threads, hashMb, nativePlayLimit, nativePlaySeconds,
  analysisEngine, analysisMultiPv, trendSource } = useWesternEngineSettings(desktop);
const nativePlayingDepth = ref(0);
type TrendSource = 'native' | 'web';
type Snapshot = { step:number; fen:string; side:'w' | 'b' };
type TrendSample = Snapshot & { line:AnalysisLine };
const previewStep = ref<number | null>(null);
const trendSamples = shallowRef<Record<TrendSource, ReadonlyMap<number, TrendSample>>>({ native:new Map(), web:new Map() });
const usingNativeAnalysis = computed(() => desktop && analysisEngine.value === 'native');
const finishPending = ref(false);
const busy = ref(false);
const analyzing = ref(false);
const analysisError = ref('');
const analysis = shallowRef<{ result: StockfishResult; fen: string; side: 'w' | 'b' } | null>(null);
let analysisAbort: AbortController | null = null;
let webBotAbort: AbortController | null = null;
let pendingAnalysisRequest: number | null = null;
const analysisRows = computed(() => {
  const item = analysis.value;
  if (!item) return [];
  return item.result.lines.flatMap(line => {
    const moves = analysisSan(item.fen, line.moves);
    return moves.length ? [{ rank:line.rank, score:formatAnalysisScore(line.score,item.side), depth:line.depth, moves:moves.join(' ') }] : [];
  });
});
const error = ref('');
const claimedDraw = ref<DrawClaim | null>(null);
const showDrawClaim = ref(false);
const intendedClaim = ref('');
const drawLabels: Record<DrawReason, string> = {
  stalemate: '逼和', insufficient: '子力不足', threefold: '三次重复',
  fiftyMoves: '50 回合无吃子或动兵', fivefold: '五次重复', seventyFiveMoves: '75 回合无吃子或动兵',
};
let pendingRequest: number | null = null;
let epoch = 0;
const fullHistory = computed(() => game.value.history({ verbose: true }));
const history = computed(() => fullHistory.value.map(move => move.san));
const turn = computed(() => game.value.turn());
const inCheck = computed(() => game.value.isCheck());
const displayGame = computed(() => {
  if (previewStep.value === null) return game.value;
  const fen = fenAtStep(previewStep.value);
  return fen ? new Chess(fen) : game.value;
});
const displayedTurn = computed(() => {
  return previewStep.value === null ? turn.value : displayGame.value.turn();
});
const displayedCheck = computed(() => {
  return previewStep.value === null ? inCheck.value : displayGame.value.isCheck();
});
const displayedMove = computed(() => {
  const step = previewStep.value ?? history.value.length;
  return step > 0 ? fullHistory.value[step-1] : undefined;
});
const sourceSamples = computed(() => [...trendSamples.value[trendSource.value].values()].sort((a,b)=>a.step-b.step));
const trendPoints = computed(() => sourceSamples.value.flatMap(sample => {
  if (sample.line.score.kind !== 'cp') return [];
  const value = (sample.side === 'w' ? 1 : -1) * sample.line.score.value / 100;
  const sign = value > 0 ? '+' : '';
  return [{step:sample.step,value,label:`${sign}${value.toFixed(2)}`,
    note:`深度 ${sample.line.depth}`}];
}));
const mateSamples = computed(() => sourceSamples.value.filter(sample => sample.line.score.kind === 'mate'));
const trendEmpty = computed(() => mateSamples.value.length ? '将杀结果单独标出，不当作数字评分。' : (trendSource.value==='native'&&!executable.value ? '请在引擎设置中配置 Stockfish' : '等待引擎评估'));
const outcome = computed(() => claimedDraw.value ? { draw: claimedDraw.value } : chessOutcome(game.value, fullHistory.value));
const over = computed(() => outcome.value !== null);
const drawOptions = computed(() => !over.value && !busy.value && !pendingPromotion.value &&
  (!enabledEngine.value || turn.value === 'w') ? drawClaimOptions(game.value, fullHistory.value) : { now: null, intended: [] });
const canClaimDraw = computed(() => Boolean(drawOptions.value.now || drawOptions.value.intended.length));
const turns = computed(() => Array.from({ length: Math.ceil(history.value.length / 2) }, (_, i) => history.value.slice(i*2, i*2+2)));
const enabledEngine = computed(() => mode.value === 'computer');
const nativeEngine = computed(() => enabledEngine.value && usingNativeAnalysis.value);
const canRetry = computed(() => enabledEngine.value && turn.value === 'b' && !busy.value && !over.value );
const boardLocked = computed(() => previewStep.value !== null || busy.value || over.value || !!pendingPromotion.value ||
  (enabledEngine.value && (turn.value === 'b' || (nativeEngine.value && !executable.value))));
const targets = computed(() => new Set(selected.value ? game.value.moves({ square: selected.value, verbose: true }).map(m => m.to) : []));
const squares = computed(() => {
  const board = previewStep.value === null ? game.value.board() : displayGame.value.board();
  return Array.from({ length: 64 }, (_, i) => {
    const col = flipped.value ? 7 - (i % 8) : i % 8;
    const row = flipped.value ? 7 - Math.floor(i / 8) : Math.floor(i / 8);
    const id = `${String.fromCharCode(97 + col)}${8 - row}` as Square;
    const piece = board[row][col];
    return { id, piece, dark: (col + row) % 2 === 1,
      rankLabel: i % 8 === 0 ? 8 - row : null,
      fileLabel: i >= 56 ? id[0] : null,
      label: piece ? `${id} ${piece.color === 'w' ? '白' : '黑'}${PIECE_LABELS[piece.type]}` : `${id} 空格` };
  });
});
const status = computed(() => {
  if (previewStep.value !== null) return `${stepLabel(previewStep.value)} · 回看`;
  const end = outcome.value;
  if (end && 'winner' in end) return `${end.winner === 'w' ? '白方' : '黑方'}将杀获胜`;
  if (end && 'draw' in end) return `和棋 · ${drawLabels[end.draw]}`;
  if (busy.value) return 'AI 正在思考…';
  if (nativeEngine.value && !executable.value) return '请先在设置中配置 AI 引擎';
  return `${turn.value === 'w' ? '白方' : '黑方'}走棋${inCheck.value ? ' · 将军' : ''}`;
});

function stepLabel(step: number): string { return step === 0 ? (imageStartFen.value ? '导入起点' : '开局') : `第 ${step} 步`; }
function fenAtStep(step: number): string | undefined {
  return step === 0 ? (fullHistory.value[0]?.before ?? game.value.fen()) : fullHistory.value[step-1]?.after;
}
const reviewSource=computed<ReviewSource>(()=>{const ply=previewStep.value??fullHistory.value.length;
  return {game:'westernChess',fen:fenAtStep(ply)??game.value.fen(),ply,following:fullHistory.value.slice(ply).map(m=>m.lan)};
});
function snapshot(): Snapshot {
  return { step:history.value.length, fen:game.value.fen(), side:game.value.turn() };
}
async function previewAt(step: number) {
  if (!Number.isInteger(step) || step < 0 || step > history.value.length || !fenAtStep(step)) return;
  previewStep.value = step === history.value.length ? null : step;
  if (previewStep.value !== null && window.matchMedia('(max-width:720px)').matches) {
    await nextTick();
    boardArea.value?.scrollIntoView({ block:'start' });
  }
}
function recordTrend(source: TrendSource, at: Snapshot, line?: AnalysisLine) {
  if (!line || line.rank !== 1 || !Number.isFinite(line.score.value) || at.fen !== fenAtStep(at.step)) return;
  const old = trendSamples.value[source].get(at.step);
  if (old?.fen === at.fen && old.line.depth > line.depth) return;
  const next = new Map(trendSamples.value[source]);
  next.set(at.step, { ...at, line });
  trendSamples.value = { ...trendSamples.value, [source]:next };
}
function pruneTrend() {
  const retained = (source:TrendSource) => new Map([...trendSamples.value[source]]
    .filter(([step,sample])=>fenAtStep(step) === sample.fen));
  trendSamples.value = { native:retained('native'), web:retained('web') };
}

function invalidate() {
  stopHints();
  cancelLive();
  epoch++;
  const id = pendingRequest;
  pendingRequest = null;
  nativePlayingDepth.value = 0;
  busy.value = false;
  webBotAbort?.abort();
  webBotAbort = null;
  clearAnalysis();
  if (id !== null && desktop) void cancelNativeStockfish(id).catch(() => {});
}
// Keep the game in memory between rooms, never the search jobs.
let roomActive = true;
function suspendRoom() {
  roomActive = false;
  invalidate();
}
onBeforeUnmount(suspendRoom);
onDeactivated(suspendRoom);
onActivated(() => {
  if (roomActive) return;
  roomActive = true;
  if (canRetry.value && (!nativeEngine.value || executable.value)) void playEngine();
  scheduleHints();
  scheduleLive();
});

function refresh(move?: Move) {
  stopHints();
  clearAnalysis();
  selected.value = null;
  pendingPromotion.value = null;
  showDrawClaim.value = false;
  triggerRef(game);
  if (move) {
    sound.play(move.captured ? 'eat' : 'move');
    if (game.value.isCheck()) sound.play('check');
    if (over.value) sound.play('end');
  }
}
function changePlayMode() {
  if (!imageStartFen.value) { resetGame(); return; }
  invalidate();
  refresh();
  if (enabledEngine.value && !over.value && turn.value === 'b') void playEngine();
}
function resetGame() {
  invalidate();
  previewStep.value = null;
  liveAttempted.clear();
  trendSamples.value = { native:new Map(), web:new Map() };
    claimedDraw.value = null;
  imageStartFen.value = undefined;
  game.value.reset();
  error.value = '';
  refresh();
  sound.play('begin');
}
function undo() {
  if (previewStep.value !== null) return;
  invalidate();
  if (claimedDraw.value) claimedDraw.value = null;
  else undoDecision(game.value, enabledEngine.value);
  error.value = '';
  refresh();
  pruneTrend();
  sound.play('undo');
}
function claimDrawNow(reason: DrawClaim) {
  claimedDraw.value = reason;
  refresh();
  sound.play('end');
}
function beginDrawClaim() {
  if (drawOptions.value.now) claimDrawNow(drawOptions.value.now);
  else {
    intendedClaim.value = drawOptions.value.intended[0]?.move.lan ?? '';
    showDrawClaim.value = true;
  }
}
function confirmIntendedClaim() {
  const option = drawOptions.value.intended.find(candidate => candidate.move.lan === intendedClaim.value);
  if (option) claimDrawNow(option.reason);
}
function selectSquare(id: Square) {
  if (boardLocked.value) return;
  if (selected.value && targets.value.has(id)) {
    const choices = promotionChoices(game.value, selected.value, id);
    if (choices.length) {
      pendingPromotion.value = { from: selected.value, to: id, choices };
      return;
    }
    makePlayerMove(selected.value, id);
    return;
  }
  const piece = game.value.get(id);
  const next = selected.value !== id && piece?.color === turn.value ? id : null;
  selected.value = next;
  if (next) sound.play('pick');
}
function cancelPromotion() {
  pendingPromotion.value = null;
}
function promote(piece: Promotion) {
  const pending = pendingPromotion.value;
  if (pending?.choices.includes(piece)) makePlayerMove(pending.from, pending.to, piece);
}
function makePlayerMove(from: Square, to: Square, promotion?: Promotion) {
  try {
    error.value = '';
    refresh(game.value.move({ from, to, promotion }));
    if (enabledEngine.value && !over.value) void playEngine();
  } catch (err) {
    error.value = String(err);
    // A stale picker must not leave the board locked or trap focus.
    cancelPromotion();
    void nextTick(() => boardEl.value?.querySelector<HTMLButtonElement>(`[data-square="${from}"]:not(:disabled)`)?.focus({ preventScroll: true }));
  }
}
function clearAnalysis() {
  analysisAbort?.abort();
  analysisAbort = null;
  const id = pendingAnalysisRequest;
  pendingAnalysisRequest = null;
  if (id !== null) void cancelNativeStockfish(id).catch(() => {});
  analysis.value = null;
  analyzing.value = false;
  finishPending.value = false;
  analysisError.value = '';
}
function positiveInt(value: number | '', label: string, max: number): number | undefined {
  if (value === '') return undefined;
  if (!Number.isSafeInteger(value) || value <= 0 || value > max) throw new Error(`${label}需要在 1–${max} 之间。`);
  return value;
}
function nativeOptions(multiPv: number, moveTimeMs?: number): NativeSearchOptions {
  return {
    threads: positiveInt(threads.value, '线程数', 1024),
    hashMb: positiveInt(hashMb.value, 'Hash', 33554432),
    multiPv,
    moveTimeMs,
    ...(imageStartFen.value ? { startFen:imageStartFen.value } : {}),
  };
}
function playTime(): number | undefined {
  if (nativePlayLimit.value === 'manual') return undefined;
  if (typeof nativePlaySeconds.value !== 'number' || !Number.isFinite(nativePlaySeconds.value) ||
    nativePlaySeconds.value < 0.1 || nativePlaySeconds.value * 1000 > 4294967295) {
    throw new Error('请输入合法的每步用时，最短为 0.1 秒。');
  }
  return Math.round(nativePlaySeconds.value * 1000);
}
function stopAnalysis() {
  const id = pendingAnalysisRequest;
  if (id === null) { clearAnalysis(); return; }
  if (finishPending.value) return;
  finishPending.value = true;
  void finishNativeStockfish(id).catch((err: unknown) => {
    if (pendingAnalysisRequest === id) {
      finishPending.value = false;
      analysisError.value = String(err);
    }
  });
}
async function analyzePosition() {
  if (previewStep.value !== null || busy.value || over.value || pendingPromotion.value || analyzing.value || (usingNativeAnalysis.value && !executable.value)) return;
  stopHints();
  clearAnalysis();
  cancelLive();
  const controller = new AbortController();
  analysisAbort = controller;
  analyzing.value = true;
  const at = snapshot(), { fen, side } = at, moves = uciHistory(game.value);
  const native = usingNativeAnalysis.value;
  try {
    if (native) {
      const requested = positiveInt(analysisMultiPv.value, '候选线路数', 12) ?? 3;
      const count = Math.min(requested, game.value.moves().length);
      const batch = newStockfishLineBatch(count);
      const id = newStockfishRequestId();
      const options = nativeOptions(count);
      pendingAnalysisRequest = id;
      let lastUpdate = 0;
      function display(bestMove: string | null) {
        if (analysisAbort?.signal !== controller.signal) return;
        const lines = batch.lines();
        if (lines.length) {
          analysis.value = { result: { bestMove, lines }, fen, side };
          recordTrend('native', at, lines.find(line=>line.rank===1));
        }
      }
      const bestMove = await searchNativeStockfish(executable.value, moves, options, id, line => {
        if (pendingAnalysisRequest !== id || !batch.append(line)) return;
        const now = performance.now();
        if (now - lastUpdate > 130) {
          lastUpdate = now;
          display(null);
        }
      });
      if (pendingAnalysisRequest === id) display(bestMove);
    } else {
      const result = await searchStockfish({ moves, startFen:imageStartFen.value, ms: 1050, variationCount: 3, signal: controller.signal });
      if (analysisAbort !== controller) return;
      if (!result.lines.length) throw new Error('本次没有返回可展示的分析，请重试。');
      analysis.value = { result, fen, side };
      recordTrend('web', at, result.lines.find(line=>line.rank===1));
    }
  } catch (err) {
    if (analysisAbort === controller) analysisError.value = err instanceof Error ? err.message : String(err);
  } finally {
    if (analysisAbort === controller) {
      analysisAbort = null;
      pendingAnalysisRequest = null;
      analyzing.value = false;
      finishPending.value = false;
    }
  }
}
function finishEngineMove() {
  const id = pendingRequest;
  if (id === null || finishPending.value) return;
  finishPending.value = true;
  void finishNativeStockfish(id).catch((err: unknown) => {
    if (pendingRequest === id) {
      finishPending.value = false;
      error.value = String(err);
    }
  });
}
async function playEngine() {
  if (!roomActive || !canRetry.value) return;
  stopHints();
  cancelLive();
  clearAnalysis();
  const rev = ++epoch;
  const id = newStockfishRequestId();
  const native = nativeEngine.value;
  const controller = native ? null : new AbortController();
  if (native) pendingRequest = id;
  else webBotAbort = controller;
  busy.value = true;
  nativePlayingDepth.value = 0;
  error.value = '';
  try {
    const at = snapshot(), moves = uciHistory(game.value);
    let move: string | null;
    if (native) {
      move = await searchNativeStockfish(executable.value, moves, nativeOptions(1,playTime()), id, line => {
          const info = parseUciAnalysis(line);
          if (rev === epoch && info && info.depth > nativePlayingDepth.value) {
            nativePlayingDepth.value = info.depth;
            recordTrend('native', at, info);
          }
        });
    } else {
      const result = await searchStockfish({ moves, startFen:imageStartFen.value, ms: 420, skill: skill.value, signal: controller?.signal });
      if (rev === epoch) recordTrend('web', at, result.lines.find(line=>line.rank===1));
      move = result.bestMove;
    }
    if (rev !== epoch || !enabledEngine.value || turn.value !== 'b') return;
    if (!move) throw new Error('Stockfish 没有返回合法走法，请重试。');
    refresh(applyUci(game.value, move));
  } catch (err) {
    if (rev === epoch) error.value = err instanceof Error ? err.message : String(err);
  } finally {
    if (rev === epoch) {
      pendingRequest = null;
      nativePlayingDepth.value = 0;
      webBotAbort = null;
      busy.value = false;
      finishPending.value = false;
    }
  }
}
const { enabled: hintsOn } = storeToRefs(useAiHintsStore());
const hintBusy = ref(false);
const hints = shallowRef<{ key: string; picks: WesternHint[] } | null>(null);
const hintHistory = new Map<string, WesternHint[]>();
const hintError = ref('');
let hintAbort: AbortController | null = null;
let hintRequestId: number | null = null;
let hintTimer: ReturnType<typeof setTimeout> | undefined;
const hintPosition = computed(() => {
  const step = previewStep.value ?? fullHistory.value.length;
  const fen = fenAtStep(step);
  if (!fen) return null;
  const moves = fullHistory.value.slice(0, step).map(move => move.lan);
  return { step, fen, moves, key: JSON.stringify([analysisEngine.value, executable.value, threads.value, hashMb.value, moves, fen]) };
});
const visibleHints = computed(() => hintsOn.value && hints.value?.key === hintPosition.value?.key ? hints.value?.picks ?? [] : []);
const hintMarkerId = `${useId()}-western-hint-`;
const hoveredHint = ref<string | null>(null);
const pinnedHint = ref<string | null>(null);
const activeHint = computed(() => hoveredHint.value ?? pinnedHint.value);
const shownArrows = computed(() => visibleHints.value.map(pick => {
  const geometry = westernHintArrow(pick, flipped.value);
  const siblings = visibleHints.value.filter(other => sharesWesternHintRay(other, pick));
  const bend = (siblings.findIndex(other => other.uci === pick.uci) - (siblings.length - 1) / 2) * .30;
  const { x1, y1, x2, y2 } = geometry;
  const len = Math.hypot(x2 - x1, y2 - y1) || 1;
  const nx = -(y2-y1)/len, ny = (x2-x1)/len;
  const path = `M${x1+nx*bend*.20},${y1+ny*bend*.20} Q${(x1+x2)/2+nx*bend},${(y1+y2)/2+ny*bend} ${x2+nx*bend*.50},${y2+ny*bend*.50}`;
  return { ...pick, geometry, path };
}).reverse().sort((a, b) => Number(a.uci === activeHint.value) - Number(b.uci === activeHint.value)));
function toggleHintArrow(uci: string) {
  if (pinnedHint.value === uci) {
    pinnedHint.value = null;
    hoveredHint.value = null;
  } else pinnedHint.value = uci;
}
watch(hintPosition, () => { hoveredHint.value = null; pinnedHint.value = null; });
watch(hintsOn, value => { if (!value) { hoveredHint.value = null; pinnedHint.value = null; } });
const hintBadges = computed(() => {
  const groups = new Map<Square, WesternHint[]>();
  for (const pick of visibleHints.value) groups.set(pick.to, [...(groups.get(pick.to) ?? []), pick]);
  return groups;
});
const hintStatus = computed(() => {
  if (usingNativeAnalysis.value && !executable.value) return '先在设置中配置引擎';
  if (previewStep.value === null && over.value) return '本局已结束，可回看前面的走法';
  if (hintError.value) return hintError.value;
  if (visibleHints.value.length) return '';
  if (busy.value) return '等待电脑走棋';
  if (analyzing.value) return '等待局面分析完成';
  if (pendingPromotion.value) return '请先选择升变棋子';
  return '正在找推荐走法…';
});
function hintDescription(square: Square) {
  return hintBadges.value.get(square)?.map(pick => `AI 第 ${pick.rank} 选：${westernHintDescription(pick)}`).join('；') ?? '';
}
function squareAria(id: Square, label: string) {
  const description = hintDescription(id);
  return description ? `${label}，${description}` : label;
}
function stopHints() {
  clearTimeout(hintTimer);
  hintAbort?.abort();
  hintAbort = null;
  if (hintRequestId !== null) void cancelNativeStockfish(hintRequestId).catch(() => {});
  hintRequestId = null;
  hints.value = null;
  hintBusy.value = false;
  hintError.value = '';
}
async function searchHints() {
  const at = hintPosition.value;
  if (!at || !hintsOn.value || busy.value || analyzing.value || pendingPromotion.value ||
      (previewStep.value === null && over.value) || (usingNativeAnalysis.value && !executable.value)) return;
  const count = Math.min(HINT_RANKS.length, new Chess(at.fen).moves().length);
  if (!count) { hintError.value = '这个局面没有合法走法'; return; }
  cancelLive();
  const controller = new AbortController();
  hintAbort = controller;
  hintBusy.value = true;
  const native = usingNativeAnalysis.value;
  const valid = () => hintAbort === controller && !controller.signal.aborted && hintsOn.value && hintPosition.value?.key === at.key;
  try {
    let lines: AnalysisLine[];
    if (native) {
      const batch = newStockfishLineBatch(count);
      const id = newStockfishRequestId();
      hintRequestId = id;
      await searchNativeStockfish(executable.value, at.moves, nativeOptions(count, 1100), id, line => {
        if (valid()) batch.append(line);
      });
      lines = batch.lines();
    } else {
      const result = await searchStockfish({ moves: at.moves, startFen:imageStartFen.value, ms: 950, variationCount: count, skill: 20, signal: controller.signal });
      lines = result.lines;
    }
    if (!valid()) return;
    const picks = rankedWesternHints(at.fen, lines);
    if (!picks.length) { hintError.value = '本次没有可用的推荐，关闭提示后重试'; return; }
    hints.value = { key: at.key, picks };
    // Replaying a position already analyzed by the same engine should show the
    // exact same lines immediately, rather than starting another worker.
    if (picks.length === count) {
      hintHistory.delete(at.key);
      hintHistory.set(at.key,picks);
      if (hintHistory.size > 32) hintHistory.delete(hintHistory.keys().next().value!);
    }
    recordTrend(native ? 'native' : 'web', { step: at.step, fen: at.fen, side: new Chess(at.fen).turn() }, lines.find(line => line.rank === 1));
  } catch (error) {
    if (valid()) hintError.value = error instanceof Error ? error.message : String(error);
  } finally {
    if (hintAbort === controller) {
      hintAbort = null;
      hintRequestId = null;
      hintBusy.value = false;
    }
  }
}
function scheduleHints() {
  stopHints();
  if (!roomActive) return;
  if (!hintsOn.value) return;
  const at = hintPosition.value;
  const cached = at && !busy.value && !analyzing.value && !pendingPromotion.value &&
    !(previewStep.value === null && over.value) && !(usingNativeAnalysis.value && !executable.value)
    ? hintHistory.get(at.key) : undefined;
  if (at && cached) {
    hints.value = { key: at.key, picks: cached };
    return;
  }
  hintTimer = setTimeout(() => void searchHints(), 70);
}
watch([hintsOn, hintPosition, busy, analyzing, over, pendingPromotion], scheduleHints, { immediate: true, flush: 'post' });
watch([analysisEngine, executable, threads, hashMb, nativePlayLimit, nativePlaySeconds, skill], () => {
  // A Settings edit during a computer turn must not let the previous engine play.
  if (enabledEngine.value && turn.value === 'b' && !over.value) {
    invalidate();
    if (canRetry.value && (!nativeEngine.value || executable.value)) void playEngine();
  } else clearAnalysis();
}, { flush: 'post' });

// The graph uses short searches on the selected engine; manual analysis still
// runs with its original search settings. At most one graph search is active.
const livePending=ref(false);
let liveRequest: AbortController|null=null, liveTimer:ReturnType<typeof setTimeout>|undefined;
let liveNativeId:number|null=null, liveFen:string|null=null;
const liveAttempted=new Set<string>();
function cancelLive(){
  clearTimeout(liveTimer);
  liveRequest?.abort();
  liveRequest=null;liveFen=null;livePending.value=false;
  if(liveNativeId!==null) void cancelNativeStockfish(liveNativeId).catch(()=>{});
  liveNativeId=null;
}
function scheduleLive(){
  clearTimeout(liveTimer);
  if (!roomActive) return;
  const source=trendSource.value;
  if(busy.value||analyzing.value||hintBusy.value||(source==='native'&&(!desktop||!executable.value))){
    cancelLive();return;
  }
  if(liveRequest && liveFen!==game.value.fen())cancelLive();
  if(liveRequest)return;
  liveTimer=setTimeout(()=>void analyzeNextStep(),70);
}
async function analyzeNextStep(){
  if (!roomActive) return;
  const source=trendSource.value;
  const total=history.value.length;
  if(busy.value||analyzing.value||hintBusy.value||liveRequest||(source==='native'&&(!desktop||!executable.value)))return;
  const moves=uciHistory(game.value);
  let target:Snapshot|undefined, key='';
  for(let step=total;step>=0;step--){
    if(step===total&&over.value)continue;
    const fen=fenAtStep(step);
    if(!fen||trendSamples.value[source].get(step)?.fen===fen)continue;
    const next=JSON.stringify([source,source==='native'?executable.value:'',step,fen]);
    if(!liveAttempted.has(next)){
      target={fen,step,side:fen.split(' ')[1]==='w'?'w':'b'};key=next;break;
    }
  }
  if(!target)return;
  const at=target, controller=new AbortController();
  liveRequest=controller;liveFen=game.value.fen();
  livePending.value=at.step===total;
  const record=(line?:AnalysisLine)=>{
    if(liveRequest===controller&&!controller.signal.aborted&&source===trendSource.value)recordTrend(source,at,line);
  };
  try {
    if(source==='native'){
      const id=newStockfishRequestId();
      liveNativeId=id;
      await searchNativeStockfish(executable.value,moves.slice(0,at.step),nativeOptions(1,650),id,info=>{
        const line=parseUciAnalysis(info);if(line)record(line);
      });
    }else {
      const result=await searchStockfish({moves:moves.slice(0,at.step),startFen:imageStartFen.value,ms:420,skill:20,signal:controller.signal});
      record(result.lines.find(line=>line.rank===1));
    }
  }catch{/* unavailable results remain blank; no alternate engine is substituted */}
  finally{
    if(liveRequest===controller){
      liveAttempted.add(key);
      liveNativeId=null;liveRequest=null;liveFen=null;livePending.value=false;
      scheduleLive();
    }
  }
}
watch([trendSource,executable,threads,hashMb],()=>{
  cancelLive();liveAttempted.clear();
  trendSamples.value={...trendSamples.value,native:new Map()};
  scheduleLive();
}, {flush:'post'});
watch([game,busy,analyzing,over,hintBusy],scheduleLive,{immediate:true,flush:'post'});

watch(importedBoard, board => {
  if (board?.game !== 'western') return;
  importedBoard.value = null;
  try {
    const next = westernPositionFromImage(board);
    invalidate();
    imageStartFen.value = next.fen();
    mode.value = 'local';
    previewStep.value = null;
    liveAttempted.clear();
    hintHistory.clear();
    trendSamples.value = { native:new Map(), web:new Map() };
    claimedDraw.value = null;
    game.value = next;
    error.value = '';
    refresh();
  } catch (failure) {
    error.value = failure instanceof Error ? failure.message : String(failure);
  }
}, { immediate:true });
function downloadPgn() {
  const url = URL.createObjectURL(new Blob([exportPgn(game.value, claimedDraw.value)], { type: 'application/x-chess-pgn' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'cel-chess.pgn';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}
</script>

<style scoped>
.western-view { overflow: auto; flex: 1; padding: clamp(20px,5vh,44px) clamp(14px, 5vw, 84px) 34px; color-scheme: light; min-width: 0; color: var(--paper-ink); }
.western-header { padding-bottom: 4px; }
.board-hints { display: flex; align-items: center; gap: 10px; min-height: 37px; margin-bottom: 9px; }
.hint-status { color: var(--paper-muted); font: 12px var(--ui-font); }
.ai-hint-toggle { white-space: nowrap; }
.ai-hint-toggle[aria-pressed=true] { background: #174d3e; color: #fffaf0; border-color: #174d3e; }
.hint-badge { position: absolute; z-index: 3; inset: 3px 3px auto auto; min-width: 17px; min-height: 17px;
  box-sizing: border-box; display: grid; place-items: center; border-radius: 999px; padding-inline: 2px;
  background: #fffaea; color: #154437; border: 1px solid #236655; pointer-events: none;
  box-shadow: 0 1px 3px #1e2d2770; font: 740 clamp(9px, 1.1vw, 12px)/1 var(--ui-font); }
.hint-badge.first { background: #17624d; color: #fffaf0; border-color: #fffaf0; }
.hint-picks { display: grid; grid-template-columns: repeat(auto-fit,minmax(96px,1fr)); gap: 5px;
  list-style: none; margin: 0 0 9px; padding: 0; }
.hint-picks li { min-width: 0; }
.hint-pick { display: flex; align-items: center; gap: 6px; width:100%; min-height: 38px;
  border: 1px solid var(--paper-line); background: var(--paper-surface); color: var(--paper-ink);
  border-radius: 8px; padding: 5px 7px; text-align:left; cursor:pointer; }
.hint-pick:is(:hover, :focus-visible, [aria-pressed=true]) { background:#e9f2eb; border-color:#739a87; }
.hint-pick strong { flex:none; display:grid; place-items:center; width:17px; height:17px; border-radius:50%;
  font:700 11px/1 var(--ui-font); background:var(--hint-color); color:#fff; }
.hint-route-copy { display:flex; flex-wrap:wrap; align-items:baseline; gap:2px 5px; font-size:12px; line-height:1.2; }
.hint-piece,.hint-coordinates { white-space:nowrap; }
.hint-piece { font-weight:650; }
.hint-coordinates { font:650 12px/1.2 ui-monospace,monospace; }
.hint-route-copy small { flex-basis:100%; font-size:10px; color:var(--paper-muted); }
.hint-visually-hidden { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip-path:inset(50%); white-space:nowrap; }
.hint-arrows { position:absolute; z-index:4; inset:0; width:100%; height:100%; pointer-events:none; }
.hint-arrow { --path-color:#265c4d; opacity:.78; }
.hint-arrow.rank-1,.arrow-head.rank-1 { --path-color:#14654d; opacity:1; }
.hint-arrow.rank-2,.arrow-head.rank-2 { --path-color:#315e88; }
.hint-arrow.rank-3,.arrow-head.rank-3 { --path-color:#744d82; }
.hint-arrow.rank-4,.arrow-head.rank-4 { --path-color:#8a4a1d; }
.hint-arrow.emphasized { opacity:1; }
.hint-pick .hint-win { font-variant-numeric:tabular-nums; white-space:nowrap; }
.arrow-halo,.arrow-shaft { fill:none; stroke-linecap:round; }
.arrow-halo { stroke:#fffaea; stroke-width:.121; }
.arrow-shaft { stroke:var(--path-color); stroke-width:.073; }
.arrow-head { fill:var(--path-color,#265c4d); stroke:#fffaea; stroke-width:.9; stroke-linejoin:round; paint-order:stroke fill; }
.hint-origin { fill:none; stroke:var(--path-color); stroke-width:.065; }
.hint-arrow.emphasized .hint-origin,.hint-arrow.rank-1 .hint-origin { stroke-width:.08; }
.hint-setup { margin-top: 8px; }
.moves li button { padding: 2px 6px; border: 0; border-radius: 4px; color: var(--paper-ink); background: transparent; cursor: pointer; text-align: left; font-weight: 650; }
.moves li button:hover,.moves li button[aria-current=step] { background: var(--paper-line); }

.chess-trend { min-width: 0; }
.trend-preview-banner { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 7px; padding: 7px 0; color: var(--paper-muted); }
.mate-samples { display: flex; gap: 5px; list-style: none; margin: 7px 0 0; padding: 0 0 3px; overflow-x: auto; }
.mate-samples button { white-space: nowrap; font-size: 12px; }
h1 { margin: 0; font: var(--section-title); letter-spacing: -.025em; }
.workspace { max-width: 1048px; margin: auto; display: grid; grid-template-columns: minmax(0, clamp(320px, calc(100dvh - 158px), 568px)) minmax(240px, 1fr); align-items: start; gap: clamp(26px, 6vw, 76px); }
.chessboard { position: relative; box-sizing: border-box; inline-size: 100%; aspect-ratio: 1; border: 2px solid #aa7e49; border-radius: 2px; overflow: hidden; box-shadow: 0 9px 26px #76562e32; }
.board-grid { position: absolute; inset: 0; display: grid; grid-template: repeat(8, minmax(0, 1fr)) / repeat(8, minmax(0, 1fr)); }
.square { position: relative; display: grid; place-items: center; min-width: 0; min-height: 0; background: #f1d8ad; border: 0; padding: 0; color: #173b30; cursor: pointer; }
.square.dark { background: #a87550; color: #291b13; }
.square.selected, .square.recent { box-shadow: inset 0 0 0 3px #d39137; }
.square.selected { z-index: 1; box-shadow: inset 0 0 0 3px #195d48; }
.square:focus-visible { outline: 2px solid #efba68; outline-offset: -2px; z-index: 2; }
.square.checked { background: #bb6559; }
.square.legal::after { content: ''; position: absolute; inset: 40%; pointer-events: none; border-radius: 50%; background: #173c2f99; }
.square.legal:has(.piece-icon)::after { inset: 11%; border: 3px solid #b35839; background: transparent; }
.rank-label,.file-label { position: absolute; font: 700 10px/1 ui-monospace, monospace; pointer-events: none; }
.rank-label { top: 4px; left: 4px; }.file-label { bottom: 4px; right: 4px; }
.chess-panel { display: grid; gap: 13px; min-width: 0; }
.turn-card { display: flex; gap: 9px; align-items: center; border-block: 1px solid var(--paper-line); padding-block: 10px; font: 650 18px var(--ui-font); }
.turn-dot { width: 12px; height: 12px; border-radius: 50%; background: #111c17; border: 1px solid var(--paper-muted); }
.turn-dot.w { background: #fff8e4; }
.field { display: grid; gap: 5px; color: var(--paper-muted); font-size: 13px; }
input:not([type=range]),select { border: 1px solid var(--paper-line); border-radius: 6px; background: var(--paper-surface); color: var(--paper-ink); padding: 8px; min-width: 0; }
.actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
.actions button,.text-btn { padding: 6px 11px; border: 1px solid var(--paper-line); border-radius: 6px; background: var(--paper-surface); color: var(--paper-ink); cursor: pointer; }
.actions button:nth-child(3) { background: var(--paper-accent); color: #fff; border-color: var(--paper-accent); }
.actions button:disabled { opacity: .45; cursor: default; }
.moves h2 { font-size: 15px; margin: 0 0 6px; }.moves small { font-weight: 400; color: var(--paper-muted); }
.moves ol { max-height: 205px; overflow: auto; margin: 0; padding: 0; list-style: none; font-variant-numeric: tabular-nums; }
.moves li { display: grid; grid-template-columns: 32px 1fr 1fr; padding: 3px 6px; }
.moves li:nth-child(odd) { background: var(--paper-wash); }
.hint { color: var(--paper-muted); font-size: 12px; margin-block: 4px; }.hint a { color: var(--paper-accent); }
.error { color: var(--paper-accent); font-size: 13px; margin: 0; }
@media (max-width: 720px) { .workspace { grid-template-columns: minmax(0, 1fr); } }
.analysis-panel { padding-top: 10px; border-top: 1px solid var(--paper-line); min-width: 0; }
.analysis-head { display: flex; flex-wrap: wrap; gap: 7px 11px; align-items: center; justify-content: space-between; }
.analysis-head h2 { margin: 0; font-size: 16px; }
.analysis-head small,.analysis-lines small { color: var(--paper-muted); font-size: 11px; font-weight: 500; }
.analysis-head button:disabled { opacity: .5; cursor: default; }
.analysis-lines { margin: 6px 0; padding: 0; list-style: none; }
.analysis-lines li { padding: 5px 8px; background: var(--paper-wash); margin: 3px 0; border-radius: 4px; display: grid; gap: 3px; overflow-wrap: anywhere; }
.analysis-lines span { font: 13px ui-monospace, monospace; }
.draw-claim .field { margin-top: 8px; }
.promotion-dialog {
  color: var(--paper-ink); background: var(--paper, #f5eee0);
  border: 1px solid #a67b49; border-top: 3px solid var(--paper-accent);
  border-radius: 7px; padding: clamp(14px, 5vw, 24px);
  inline-size: min(320px, calc(100vw - 28px)); box-sizing: border-box;
  box-shadow: 0 14px 55px #25160d55;
}
.promotion-dialog::backdrop { background: #34231677; }
.promotion-dialog h2 { font: 650 22px var(--ui-font); margin: 0; }
.promotion-dialog p { color: var(--paper-muted); font-size: 13px; margin: 6px 0 13px; }
.promotion-options { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; }
.promotion-options button {
  cursor: pointer; display: grid; justify-items: center; align-content: center; gap: 4px;
  min-block-size: 59px; padding: 3px 0; border: 1px solid var(--paper-line);
  border-radius: 4px; background: #f1d8ad; color: var(--paper-ink); font-weight: 700;
}
.promotion-options button:hover { background: #ebc98f; }
.promotion-options button:focus-visible { outline: 2px solid var(--paper-accent); outline-offset: 1px; }
.promotion-options .piece-icon { inline-size: min(77%, 35px); block-size: auto; aspect-ratio: 1; }
.promotion-cancel { display: block; margin: 12px 0 0 auto; }
</style>
