<template>
  <section class="western-view">
    <div class="workspace">
      <div class="board-area">
        <div class="board-caption"><span>STANDARD CHESS</span><span>{{ flipped ? '黑方视角' : '白方视角' }}</span></div>
        <div class="chessboard" role="group" aria-label="国际象棋棋盘">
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

        <div v-if="promotionTo" class="promotion" role="group" aria-label="兵升变">
          <span>兵升变为</span>
          <button v-for="piece in PROMOTIONS" :key="piece" @click="promote(piece)">{{ PIECE_LABELS[piece] }}</button>
          <button @click="promotionTo = null">取消</button>
        </div>

        <div class="actions">
          <button :disabled="history.length === 0" @click="undo">悔棋</button>
          <button @click="flipped = !flipped">翻转</button>
          <button @click="resetGame">新局</button>
          <button :disabled="history.length === 0" @click="downloadPgn">导出 PGN</button>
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
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, triggerRef, watch } from 'vue';
import { invoke, isTauri } from '@tauri-apps/api/core';
import { openUrl } from '@tauri-apps/plugin-opener';
import { Chess, type Move, type Square } from 'chess.js';
import { applyUci, exportPgn, PIECE_LABELS, PROMOTIONS, type Promotion, uciHistory, undoDecision } from '../core/westernChess/game';
import { sound } from '../core/sound';
import PieceIcon from '../components/westernChess/PieceIcon.vue';

const desktop = isTauri();
const STOCKFISH_RELEASES = 'https://github.com/official-stockfish/Stockfish/releases';
const game = shallowRef(new Chess());
const selected = ref<Square | null>(null);
const promotionTo = ref<Square | null>(null);
const flipped = ref(false);
const mode = ref<'local' | 'engine'>('local');
const SK = 'xiangqistudio.stockfish.path';
const executable = ref('');
try { executable.value = localStorage.getItem(SK) ?? ''; } catch {}
watch(executable, value => { try { localStorage.setItem(SK, value); } catch {} });
const skill = ref(8);
const busy = ref(false);
const error = ref('');
let pendingRequest: number | null = null;
let epoch = 0;
const fullHistory = computed(() => game.value.history({ verbose: true }));
const history = computed(() => fullHistory.value.map(move => move.san));
const lastMove = computed(() => fullHistory.value[fullHistory.value.length - 1]);
const turn = computed(() => game.value.turn());
const inCheck = computed(() => game.value.isCheck());
const over = computed(() => game.value.isGameOver());
const turns = computed(() => Array.from({ length: Math.ceil(history.value.length / 2) }, (_, i) => history.value.slice(i*2, i*2+2)));
const enabledEngine = computed(() => mode.value === 'engine' && desktop);
const canRetry = computed(() => enabledEngine.value && turn.value === 'b' && !busy.value && !over.value && !!executable.value);
const boardLocked = computed(() => busy.value || over.value || !!promotionTo.value ||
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
  if (game.value.isCheckmate()) return `${turn.value === 'w' ? '黑方' : '白方'}将杀获胜`;
  if (game.value.isStalemate()) return '逼和';
  if (game.value.isDraw()) return '和棋';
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
  promotionTo.value = null;
  triggerRef(game);
  if (move) {
    sound.play(move.captured ? 'eat' : 'move');
    if (game.value.isCheck()) sound.play('check');
    if (game.value.isGameOver()) sound.play('end');
  }
}
function resetGame() {
  invalidate();
  game.value.reset();
  error.value = '';
  refresh();
  sound.play('begin');
}
function undo() {
  invalidate();
  undoDecision(game.value, enabledEngine.value);
  error.value = '';
  refresh();
  sound.play('undo');
}
function selectSquare(id: Square) {
  if (boardLocked.value) return;
  if (selected.value && targets.value.has(id)) {
    const legal = game.value.moves({ square: selected.value, verbose: true }).find(m => m.to === id);
    if (legal?.promotion) { promotionTo.value = id; return; }
    makePlayerMove(selected.value, id);
    return;
  }
  const piece = game.value.get(id);
  const next = selected.value !== id && piece?.color === turn.value ? id : null;
  selected.value = next;
  if (next) sound.play('pick');
}
function promote(piece: Promotion) {
  if (selected.value && promotionTo.value) makePlayerMove(selected.value, promotionTo.value, piece);
}
function makePlayerMove(from: Square, to: Square, promotion?: Promotion) {
  try {
    error.value = '';
    refresh(game.value.move({ from, to, promotion }));
    if (enabledEngine.value && !over.value) void playEngine();
  } catch (err) {
    error.value = String(err);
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
  const url = URL.createObjectURL(new Blob([exportPgn(game.value)], { type: 'application/x-chess-pgn' }));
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
.actions,.promotion { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; }
.actions button,.promotion button,.text-btn { padding: 6px 11px; border: 1px solid var(--paper-line); border-radius: 6px; background: #faf3e6; color: var(--paper-ink); cursor: pointer; }
.actions button:nth-child(3) { background: var(--paper-accent); color: #fff; border-color: var(--paper-accent); }
.actions button:disabled { opacity: .45; cursor: default; }
.moves h2 { font-size: 15px; margin: 0 0 6px; }.moves small { font-weight: 400; color: var(--paper-muted); }
.moves ol { max-height: 205px; overflow: auto; margin: 0; padding: 0; list-style: none; font-variant-numeric: tabular-nums; }
.moves li { display: grid; grid-template-columns: 32px 1fr 1fr; padding: 3px 6px; }
.moves li:nth-child(odd) { background: var(--paper-wash); }
.hint { color: var(--paper-muted); font-size: 12px; margin-block: 4px; }.hint a { color: var(--paper-accent); }
.error { color: var(--paper-accent); font-size: 13px; margin: 0; }
@media (max-width: 720px) { .workspace { grid-template-columns: minmax(0, 1fr); } }
</style>
