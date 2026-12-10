<template>
  <section class="western-view">
    <div class="workspace">
      <div ref="boardArea" class="board-area">
        <div v-if="previewStep !== null" class="trend-preview-banner">
          <span role="status">{{ stepLabel(previewStep) }} · 只读回看</span>
          <button class="text-btn" type="button" @click="previewStep = null">返回当前对局</button>
        </div>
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
              :aria-label="square.label"
              :data-square="square.id"
              :aria-pressed="previewStep === null && selected === square.id"
              :disabled="boardLocked"
              @click="selectSquare(square.id)"
            >
              <span v-if="square.rankLabel" class="rank-label" aria-hidden="true">{{ square.rankLabel }}</span>
              <span v-if="square.fileLabel" class="file-label" aria-hidden="true">{{ square.fileLabel }}</span>
              <PieceIcon v-if="square.piece" :kind="square.piece.type" :side="square.piece.color" />
            </button>
          </div>
        </div>
      </div>

      <aside class="chess-panel">
        <header class="western-header">

          <h1>国际象棋</h1>
        </header>
        <div class="turn-card" aria-live="polite">
          <span class="turn-dot" :class="displayedTurn"></span><strong>{{ status }}</strong>
          <small v-if="previewStep === null && nativeEngine && busy && nativePlayingDepth">深度 {{ nativePlayingDepth }}</small>
        </div>
        <section class="chess-trend" aria-label="局势趋势">
          <div class="trend-heading">
            <label v-if="desktop">评分来源
              <select v-model="trendSource" aria-label="趋势评分来源">
                <option value="native">Stockfish 完整版</option>
                <option value="web">Stockfish Lite</option>
              </select>
            </label>
            <small v-else>Stockfish Lite</small>
          </div>
          <PositionTrend :points="trendPoints" :step="previewStep ?? history.length" :total="history.length"
            top-label="白方占优" bottom-label="黑方占优" live :pending="livePending" :empty="trendEmpty" @select="previewAt" />
          <ul v-if="mateSamples.length" class="mate-samples" aria-label="将杀记录">
            <li v-for="sample in mateSamples" :key="sample.step">
              <button class="text-btn" type="button" @click="previewAt(sample.step)">
                {{ stepLabel(sample.step) }} · {{ formatAnalysisScore(sample.line.score, sample.side) }}
              </button>
            </li>
          </ul>
        </section>
        <label class="field">对局模式
          <select v-model="mode" :disabled="previewStep !== null" @change="resetGame">
            <option value="local">同屏双人</option>
            <option value="web">人机对弈（浏览器 Stockfish Lite，执白）</option>
            <option v-if="desktop" value="engine">人机对弈（桌面 Stockfish 完整版，执白）</option>
          </select>
        </label>
        <div v-if="mode === 'web'" class="engine-details">
          <label class="field">浏览器引擎强度：{{ skill }}
            <input v-model.number="skill" type="range" min="0" max="20" :disabled="busy" />
          </label>
        </div>
        <p v-if="nativeEngine" class="hint">完整棋力 · {{ nativePlayLimit === 'manual' ? '持续搜索，手动令电脑落子' : `每步搜索 ${nativePlaySeconds || '—'} 秒，可提前落子` }}。</p>
        <details v-if="showNativeSettings" class="engine-details" open>
          <summary>桌面 Stockfish 设置</summary>
          <label class="field">Stockfish 可执行文件
            <input v-model.trim="executable" :disabled="busy || analyzing" placeholder="已解压的 Stockfish 19 可执行文件绝对路径" />
          </label>
          <p class="hint">请先<a :href="STOCKFISH_NATIVE_RELEASE" target="_blank" rel="noopener noreferrer" @click.prevent="openStockfishReleases">下载官方 Stockfish 19 完整版</a>，解压后填写可执行文件的绝对路径。此版本没有附带桌面引擎，也不会自动改用 Lite。</p>
          <div class="native-settings">
            <label class="field">线程数（留空自动）
              <input v-model.number="threads" type="number" inputmode="numeric" min="1" max="1024" step="1" :disabled="busy || analyzing" />
            </label>
            <label class="field">Hash（MiB）
              <input v-model.number="hashMb" type="number" inputmode="numeric" min="1" step="1" :disabled="busy || analyzing" />
            </label>
          </div>
          <template v-if="nativeEngine">
            <label class="field">电脑如何决定落子
              <select v-model="nativePlayLimit" :disabled="busy">
                <option value="manual">持续搜索，手动令电脑落子</option>
                <option value="timed">按设定时长落子</option>
              </select>
            </label>
            <label v-if="nativePlayLimit === 'timed'" class="field">每步用时（秒）
              <input v-model.number="nativePlaySeconds" type="number" min="0.1" step="0.1" :disabled="busy"/>
            </label>
          </template>
        </details>
        <div v-if="canRetry || nativeEngine && busy" class="actions">
          <button v-if="canRetry" class="text-btn" type="button" :disabled="previewStep !== null" @click="playEngine">重试 AI 落子</button>
          <button v-if="nativeEngine && busy" class="text-btn" type="button"
            :disabled="finishPending" @click="finishEngineMove">用当前最佳走法落子</button>
        </div>
        <p v-if="error" class="error" role="alert">{{ error }}</p>

        <div class="actions">
          <button :disabled="history.length === 0 || previewStep !== null" @click="undo">悔棋</button>
          <button @click="flipped = !flipped">翻转</button>
          <button :disabled="previewStep !== null" @click="resetGame">新局</button>
          <button :disabled="history.length === 0" @click="downloadPgn">导出 PGN</button>
        </div>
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
        <section class="analysis-panel" aria-label="Stockfish 局面分析">
          <div class="analysis-head">
            <h2>局面分析 <small>{{ usingNativeAnalysis ? STOCKFISH_NATIVE_NAME : 'Stockfish 19 Lite' }}</small></h2>
            <button v-if="analyzing" class="text-btn" type="button" :disabled="finishPending" @click="stopAnalysis">停止分析</button>
            <button v-else class="text-btn" type="button" :disabled="busy || over || !!pendingPromotion || previewStep !== null || (usingNativeAnalysis && !executable)"
              @click="analyzePosition">分析当前局面</button>
          </div>
          <div v-if="desktop" class="native-settings">
            <label class="field">分析引擎
              <select v-model="analysisEngine" :disabled="busy || analyzing" @change="clearAnalysis">
                <option value="native">桌面 Stockfish 19 完整版</option>
                <option value="web">浏览器 Stockfish 19 Lite</option>
              </select>
            </label>
            <label v-if="usingNativeAnalysis" class="field">候选线路数
              <input v-model.number="analysisMultiPv" type="number" min="1" max="12" step="1" :disabled="analyzing" />
            </label>
          </div>
          <div aria-live="polite">
            <p v-if="analyzing && usingNativeAnalysis" class="hint">持续分析，直至你按停止。</p>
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
          <a class="hint analysis-source" :href="usingNativeAnalysis ? STOCKFISH_NATIVE_RELEASE : stockfishNotice" target="_blank" rel="noopener noreferrer">引擎许可证与对应源代码</a>
        </section>
        <div v-if="history.length" class="moves">
          <h2>棋谱 <small>{{ history.length }} 步</small></h2>
          <ol>
            <li v-for="(pair, index) in turns" :key="index"><span>{{ index + 1 }}.</span><strong>{{ pair[0] }}</strong><strong>{{ pair[1] }}</strong></li>
          </ol>
        </div>
      </aside>
    </div>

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
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, triggerRef, watch } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Chess, type Move, type Square } from 'chess.js';
import { applyUci, chessOutcome, drawClaimOptions, exportPgn, type DrawClaim, type DrawReason, PIECE_LABELS, promotionChoices, type Promotion, uciHistory, undoDecision } from '../core/westernChess/game';
import { sound } from '../core/sound';
import { analysisSan, formatAnalysisScore, parseUciAnalysis, searchStockfish, STOCKFISH_WEB_FILES, type AnalysisLine, type StockfishResult } from '../core/westernChess/stockfishWeb';
import { cancelNativeStockfish, finishNativeStockfish, newStockfishLineBatch, newStockfishRequestId, searchNativeStockfish,
  STOCKFISH_NATIVE_NAME, STOCKFISH_NATIVE_RELEASE, type NativeSearchOptions } from '../core/westernChess/stockfishNative';
import PositionTrend from '../components/chess/PositionTrend.vue';
import PieceIcon from '../components/westernChess/PieceIcon.vue';

const desktop = isTauri();
const game = shallowRef(new Chess());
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
const mode = ref<'local' | 'web' | 'engine'>('local');
const SK = 'xiangqistudio.stockfish.path';
const executable = ref('');
try { executable.value = localStorage.getItem(SK) ?? ''; } catch {}
watch(executable, value => { try { localStorage.setItem(SK, value); } catch {} });
const skill = ref(8); // Browser Lite only.
const threads = ref<number | ''>(Math.max(1, Math.min(8, (navigator.hardwareConcurrency || 2) - 2)));
const hashMb = ref<number | ''>(256);
const nativePlayLimit = ref<'manual' | 'timed'>('timed');
const nativePlaySeconds = ref<number | ''>(10);
const nativePlayingDepth = ref(0);
type TrendSource = 'native' | 'web';
type Snapshot = { step:number; fen:string; side:'w' | 'b' };
type TrendSample = Snapshot & { line:AnalysisLine };
const analysisEngine = ref<TrendSource>(desktop ? 'native' : 'web');
const trendSource = ref<TrendSource>(analysisEngine.value);
const previewStep = ref<number | null>(null);
const trendSamples = shallowRef<Record<TrendSource, ReadonlyMap<number, TrendSample>>>({ native:new Map(), web:new Map() });
watch(analysisEngine, source => { trendSource.value = source; });
const analysisMultiPv = ref<number | ''>(3);
const usingNativeAnalysis = computed(() => desktop && analysisEngine.value === 'native');
const finishPending = ref(false);
const busy = ref(false);
const analyzing = ref(false);
const analysisError = ref('');
const analysis = shallowRef<{ result: StockfishResult; fen: string; side: 'w' | 'b' } | null>(null);
const stockfishNotice = new URL(`${import.meta.env.BASE_URL}${STOCKFISH_WEB_FILES.notices}`, window.location.href).href;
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
const nativeEngine = computed(() => mode.value === 'engine' && desktop);
const enabledEngine = computed(() => mode.value === 'web' || nativeEngine.value);
const showNativeSettings = computed(() => desktop && (nativeEngine.value || usingNativeAnalysis.value));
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
  if (busy.value) return 'Stockfish 正在思考…';
  if (nativeEngine.value && !executable.value) return '请先配置官方 Stockfish 19 可执行文件';
  return `${turn.value === 'w' ? '白方' : '黑方'}走棋${inCheck.value ? ' · 将军' : ''}`;
});

function stepLabel(step: number): string { return step === 0 ? '开局' : `第 ${step} 步`; }
function fenAtStep(step: number): string | undefined {
  return step === 0 ? (fullHistory.value[0]?.before ?? game.value.fen()) : fullHistory.value[step-1]?.after;
}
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
onBeforeUnmount(invalidate);

function refresh(move?: Move) {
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
function resetGame() {
  invalidate();
  previewStep.value = null;
  liveAttempted.clear();
  trendSamples.value = { native:new Map(), web:new Map() };
  trendSource.value = mode.value === 'engine' ? 'native' : mode.value === 'web' ? 'web' : analysisEngine.value;
  claimedDraw.value = null;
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
  clearAnalysis();
  cancelLive();
  const controller = new AbortController();
  analysisAbort = controller;
  analyzing.value = true;
  const at = snapshot(), { fen, side } = at, moves = uciHistory(game.value);
  const native = usingNativeAnalysis.value;
  trendSource.value = native ? 'native' : 'web';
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
      const result = await searchStockfish({ moves, ms: 1050, variationCount: 3, signal: controller.signal });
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
  if (!canRetry.value) return;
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
      const result = await searchStockfish({ moves, ms: 420, skill: skill.value, signal: controller?.signal });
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
  const source=trendSource.value;
  if(busy.value||analyzing.value||(source==='native'&&(!desktop||!executable.value))){
    cancelLive();return;
  }
  if(liveRequest && liveFen!==game.value.fen())cancelLive();
  if(liveRequest)return;
  liveTimer=setTimeout(()=>void analyzeNextStep(),70);
}
async function analyzeNextStep(){
  const source=trendSource.value;
  const total=history.value.length;
  if(busy.value||analyzing.value||liveRequest||(source==='native'&&(!desktop||!executable.value)))return;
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
      const result=await searchStockfish({moves:moves.slice(0,at.step),ms:420,skill:20,signal:controller.signal});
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
watch([game,busy,analyzing,over],scheduleLive,{immediate:true,flush:'post'});

async function openStockfishReleases() {
  try { await openUrl(STOCKFISH_NATIVE_RELEASE); }
  catch { error.value = `无法打开浏览器。请手动访问 ${STOCKFISH_NATIVE_RELEASE}`; }
}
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
.chess-trend { min-width: 0; }
.trend-heading { display: flex; justify-content: flex-end; margin: 0 0 6px; color: var(--paper-muted); font-size: 12px; }
.trend-heading select { padding: 3px 5px; }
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
input[type=range] { accent-color: var(--paper-accent); }
.engine-details { display: grid; padding: 10px; border: 1px solid var(--paper-line); border-radius: 8px; }
.engine-details > * + * { margin-top: 8px; }
.native-settings { display: grid; grid-template-columns: repeat(auto-fit,minmax(120px,1fr)); gap: 8px; margin-top: 8px; min-width: 0; }
summary { cursor: pointer; }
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
.analysis-source { display: block; margin-top: 7px; }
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
