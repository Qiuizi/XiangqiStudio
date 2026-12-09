<template>
  <section class="western-view">
    <div class="workspace">
      <div class="board-area">
        <div class="board-caption"><span>STANDARD CHESS</span><span>{{ flipped ? '黑方视角' : '白方视角' }}</span></div>
        <div ref="boardEl" class="chessboard" role="group" aria-label="国际象棋棋盘">
          <div class="board-grid">
            <button
              v-for="square in squares"
              :key="square.id"
              type="button"
              class="square"
              :class="{
                dark: square.dark, selected: selected === square.id, legal: targets.has(square.id),
                recent: lastMove?.from === square.id || lastMove?.to === square.id,
                checked: inCheck && square.piece?.type === 'k' && square.piece?.color === turn,
              }"
              :aria-label="square.label"
              :data-square="square.id"
              :aria-pressed="selected === square.id"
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
          <p class="eyebrow">宣纸棋馆 / 02</p>
          <h1>国际象棋</h1>
          <p class="hint">标准 8×8。可同屏对弈，或用 Stockfish 练棋。</p>
        </header>
        <div class="turn-card" aria-live="polite">
          <span class="turn-dot" :class="turn"></span><strong>{{ status }}</strong>
        </div>
        <label class="field">对局模式
          <select v-model="mode" @change="resetGame">
            <option value="local">同屏双人</option>
            <option value="engine" :disabled="!desktop">人机对弈（执白）</option>
          </select>
        </label>
        <details v-if="mode === 'engine'" class="engine-details" open>
          <summary>本地 Stockfish</summary>
          <label class="field">Stockfish 可执行文件
            <input v-model.trim="executable" :disabled="busy" placeholder="例如 D:\\Engines\\stockfish.exe" />
          </label>
          <label class="field">引擎强度：{{ skill }}
            <input v-model.number="skill" type="range" min="0" max="20" :disabled="busy" />
          </label>
          <p class="hint">先<a :href="STOCKFISH_RELEASES" target="_blank" rel="noopener noreferrer" @click.prevent="openStockfishReleases">下载官方发行包</a>并解压。选择的是可执行程序，不是 ZIP。</p>
          <button v-if="canRetry" class="text-btn" @click="playEngine">重试 AI 落子</button>
        </details>
        <p v-else-if="!desktop" class="hint">网页可同屏对弈。Stockfish 人机模式需在桌面端运行。</p>
        <p v-if="error" class="error" role="alert">{{ error }}</p>

        <div class="actions">
          <button :disabled="history.length === 0" @click="undo">悔棋</button>
          <button @click="flipped = !flipped">翻转</button>
          <button @click="resetGame">新局</button>
          <button :disabled="history.length === 0" @click="downloadPgn">导出 PGN</button>
        </div>
        <div v-if="canClaimDraw" class="draw-claim">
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
        <div class="moves">
          <h2>棋谱 <small>{{ history.length }} 步</small></h2>
          <p v-if="history.length === 0" class="hint">走出第一步后会显示在这里。</p>
          <ol v-else>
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
import { invoke, isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Chess, type Move, type Square } from 'chess.js';
import { applyUci, chessOutcome, drawClaimOptions, exportPgn, type DrawClaim, type DrawReason, PIECE_LABELS, promotionChoices, type Promotion, uciHistory, undoDecision } from '../core/westernChess/game';
import { sound } from '../core/sound';
import PieceIcon from '../components/westernChess/PieceIcon.vue';

const desktop = isTauri();
const STOCKFISH_RELEASES = 'https://github.com/official-stockfish/Stockfish/releases';
const game = shallowRef(new Chess());
const selected = ref<Square | null>(null);
const pendingPromotion = ref<{ from: Square; to: Square; choices: Promotion[] } | null>(null);
const promotionDialog = ref<HTMLDialogElement | null>(null);
const boardEl = ref<HTMLElement | null>(null);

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
const mode = ref<'local' | 'engine'>('local');
const SK = 'xiangqistudio.stockfish.path';
const executable = ref('');
try { executable.value = localStorage.getItem(SK) ?? ''; } catch {}
watch(executable, value => { try { localStorage.setItem(SK, value); } catch {} });
const skill = ref(8);
const busy = ref(false);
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
const lastMove = computed(() => fullHistory.value[fullHistory.value.length - 1]);
const turn = computed(() => game.value.turn());
const inCheck = computed(() => game.value.isCheck());
const outcome = computed(() => claimedDraw.value ? { draw: claimedDraw.value } : chessOutcome(game.value, fullHistory.value));
const over = computed(() => outcome.value !== null);
const drawOptions = computed(() => !over.value && !busy.value && !pendingPromotion.value &&
  (!enabledEngine.value || turn.value === 'w') ? drawClaimOptions(game.value, fullHistory.value) : { now: null, intended: [] });
const canClaimDraw = computed(() => Boolean(drawOptions.value.now || drawOptions.value.intended.length));
const turns = computed(() => Array.from({ length: Math.ceil(history.value.length / 2) }, (_, i) => history.value.slice(i*2, i*2+2)));
const enabledEngine = computed(() => mode.value === 'engine' && desktop);
const canRetry = computed(() => enabledEngine.value && turn.value === 'b' && !busy.value && !over.value && !!executable.value);
const boardLocked = computed(() => busy.value || over.value || !!pendingPromotion.value ||
  (enabledEngine.value && (turn.value === 'b' || !executable.value)));
const targets = computed(() => new Set(selected.value ? game.value.moves({ square: selected.value, verbose: true }).map(m => m.to) : []));
const squares = computed(() => {
  const board = game.value.board();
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
  const end = outcome.value;
  if (end && 'winner' in end) return `${end.winner === 'w' ? '白方' : '黑方'}将杀获胜`;
  if (end && 'draw' in end) return `和棋 · ${drawLabels[end.draw]}`;
  if (busy.value) return 'Stockfish 正在思考…';
  if (enabledEngine.value && !executable.value) return '请先填写 Stockfish 路径';
  return `${turn.value === 'w' ? '白方' : '黑方'}走棋${inCheck.value ? ' · 将军' : ''}`;
});

function invalidate() {
  epoch++;
  const id = pendingRequest;
  if (id !== null && desktop) void invoke('chess_stop_stockfish', { requestId: id }).catch(() => {});
}
onBeforeUnmount(invalidate);

function refresh(move?: Move) {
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
  claimedDraw.value = null;
  game.value.reset();
  error.value = '';
  refresh();
  sound.play('begin');
}
function undo() {
  invalidate();
  if (claimedDraw.value) claimedDraw.value = null;
  else undoDecision(game.value, enabledEngine.value);
  error.value = '';
  refresh();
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
async function playEngine() {
  if (!canRetry.value) return;
  const rev = ++epoch;
  const id = Date.now() * 1000 + (rev % 1000);
  pendingRequest = id;
  busy.value = true;
  error.value = '';
  try {
    const move = await invoke<string>('chess_stockfish_move', {
      executable: executable.value.replace(/^"|"$/g, ''), moves: uciHistory(game.value), skill: skill.value, requestId: id,
    });
    if (rev !== epoch || !enabledEngine.value || turn.value !== 'b') return;
    refresh(applyUci(game.value, move));
  } catch (err) {
    if (rev === epoch) error.value = String(err);
  } finally {
    if (id === pendingRequest) { pendingRequest = null; busy.value = false; }
  }
}
async function openStockfishReleases() {
  try { await openUrl(STOCKFISH_RELEASES); }
  catch { error.value = `无法打开浏览器。请手动访问 ${STOCKFISH_RELEASES}`; }
}
function downloadPgn() {
  const url = URL.createObjectURL(new Blob([exportPgn(game.value, claimedDraw.value)], { type: 'application/x-chess-pgn' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'xiangqistudio-chess.pgn';
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 15_000);
}
</script>

<style scoped>
.western-view { overflow: auto; flex: 1; padding: clamp(20px,5vh,44px) clamp(14px, 5vw, 84px) 34px; color-scheme: light; min-width: 0; color: var(--paper-ink); }
.western-header { padding-top: 16px; }
.eyebrow { margin: 0; color: var(--paper-muted); font-size: 11px; letter-spacing: .18em; }
h1 { margin: 2px 0 0; font: 700 clamp(38px,5vw,65px)/1.14 var(--paper-serif); margin: 7px 0; }
.workspace { max-width: 1048px; margin: auto; display: grid; grid-template-columns: minmax(0, clamp(320px, calc(100dvh - 158px), 568px)) minmax(240px, 1fr); align-items: start; gap: clamp(26px, 6vw, 76px); }
.board-caption { display: flex; justify-content: space-between; margin-bottom: 6px; font-size: 11px; letter-spacing: .12em; color: var(--paper-muted); }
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
.turn-card { display: flex; gap: 9px; align-items: center; border-block: 1px solid var(--paper-line); padding-block: 10px; font: 700 20px var(--paper-serif); }
.turn-dot { width: 12px; height: 12px; border-radius: 50%; background: #111c17; border: 1px solid var(--paper-muted); }
.turn-dot.w { background: #fff8e4; }
.field { display: grid; gap: 5px; color: var(--paper-muted); font-size: 13px; }
input:not([type=range]),select { border: 1px solid var(--paper-line); border-radius: 6px; background: #faf3e6; color: var(--paper-ink); padding: 8px; min-width: 0; }
input[type=range] { accent-color: var(--paper-accent); }
.engine-details { display: grid; padding: 10px; border: 1px solid var(--paper-line); border-radius: 8px; }
.engine-details > * + * { margin-top: 8px; }
summary { cursor: pointer; }
.actions { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
.actions button,.text-btn { padding: 6px 11px; border: 1px solid var(--paper-line); border-radius: 6px; background: #faf3e6; color: var(--paper-ink); cursor: pointer; }
.actions button:nth-child(3) { background: var(--paper-accent); color: #fff; border-color: var(--paper-accent); }
.actions button:disabled { opacity: .45; cursor: default; }
.moves h2 { font-size: 15px; margin: 0 0 6px; }.moves small { font-weight: 400; color: var(--paper-muted); }
.moves ol { max-height: 205px; overflow: auto; margin: 0; padding: 0; list-style: none; font-variant-numeric: tabular-nums; }
.moves li { display: grid; grid-template-columns: 32px 1fr 1fr; padding: 3px 6px; }
.moves li:nth-child(odd) { background: var(--paper-wash); }
.hint { color: var(--paper-muted); font-size: 12px; margin-block: 4px; }.hint a { color: var(--paper-accent); }
.error { color: var(--paper-accent); font-size: 13px; margin: 0; }
@media (max-width: 720px) { .workspace { grid-template-columns: minmax(0, 1fr); } }
.draw-claim .field { margin-top: 8px; }
.promotion-dialog {
  color: var(--paper-ink); background: var(--paper, #f5eee0);
  border: 1px solid #a67b49; border-top: 3px solid var(--paper-accent);
  border-radius: 7px; padding: clamp(14px, 5vw, 24px);
  inline-size: min(320px, calc(100vw - 28px)); box-sizing: border-box;
  box-shadow: 0 14px 55px #25160d55;
}
.promotion-dialog::backdrop { background: #34231677; }
.promotion-dialog h2 { font: 700 23px var(--paper-serif); margin: 0; }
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
