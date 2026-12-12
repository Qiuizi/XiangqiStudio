<template>
  <div class="right-tab-panel" :class="{previewing:previewStep!=null}">
    <!-- 顶部标签页导航 -->
    <div class="tabs-header" :inert="previewStep!=null">
      <button 
        class="tab-btn" 
        :class="{ active: activeTab === 'history' }"
        @click="activeTab = 'history'"
      >
        <ListOrdered :size="14" />
        <span>对局棋谱</span>
      </button>

      <button 
        class="tab-btn" :disabled="previewStep!=null"
        :class="{ active: activeTab === 'engine' }"
        @click="activeTab = 'engine'"
      >
        <Cpu :size="14" />
        <span>AI 分析</span>
      </button>

      <button 
        class="tab-btn" :disabled="previewStep!=null"
        :class="{ active: activeTab === 'fen' }"
        @click="activeTab = 'fen'"
      >
        <FileCode :size="14" />
        <span>FEN 工具</span>
      </button>
    </div>

    <!-- 标签 1：对局棋谱与着法记录 -->
    <div v-show="activeTab === 'history'" class="tab-content history-content">
      <div class="history-table-container">
        <table class="history-table">
          <thead>
            <tr>
              <th width="36">步</th>
              <th>红方着法</th>
              <th>黑方着法</th>
            </tr>
          </thead>
          <tbody>
            <tr 
              v-for="(row, idx) in moveRows" 
              :key="'row_' + idx"
              :class="{ 'is-current-row': isCurrentRow(idx) }"
            >
              <td class="col-idx">{{ idx + 1 }}</td>
              <td 
                class="col-move red-move"
                :class="{ active: isMoveActive(idx * 2) }"
                @click="jumpTo(idx * 2 + 1)"
              >
                {{ row.red?.notation || '-' }}
              </td>
              <td 
                class="col-move black-move"
                :class="{ active: isMoveActive(idx * 2 + 1) }"
                @click="row.black && jumpTo(idx * 2 + 2)"
              >
                {{ row.black?.notation || '-' }}
              </td>
            </tr>
            <tr v-if="moveRows.length === 0">
              <td colspan="3" class="empty-hint">暂无走子记录，点击棋子开始对弈</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- 棋谱历史步数步进条（底部吸底） -->
      <div v-if="previewStep===undefined" class="history-nav-bar">
        <button class="nav-icon-btn" :disabled="gameStore.currentStep === 0" title="回到起点" @click="jumpTo(0)">
          <ChevronsLeft :size="15" />
        </button>
        <button class="nav-icon-btn" :disabled="gameStore.currentStep === 0" title="上一步" @click="jumpTo(gameStore.currentStep - 1)">
          <ChevronLeft :size="15" />
        </button>
        <span class="nav-step-text">{{ gameStore.currentStep }} / {{ gameStore.history.length }} 步</span>
        <button class="nav-icon-btn" :disabled="gameStore.currentStep >= gameStore.history.length" title="下一步" @click="jumpTo(gameStore.currentStep + 1)">
          <ChevronRight :size="15" />
        </button>
        <button class="nav-icon-btn" :disabled="gameStore.currentStep >= gameStore.history.length" title="最新局面" @click="jumpTo(gameStore.history.length)">
          <ChevronsRight :size="15" />
        </button>
      </div>
    </div>

    <!-- 局面分析结果 -->
    <div v-show="activeTab === 'engine'" class="tab-content engine-content" :inert="previewStep!=null">
      <div class="engine-info-card">
        <div class="engine-card-header">
          <div class="engine-title-box">
            <span class="engine-title">局面分析</span>
          </div>
          <div class="engine-header-right">
            <span class="engine-status-pill" :class="{ running: gameStore.isAiThinking || gameStore.isAnalyzing, error: gameStore.isEngineError }">
              {{ gameStore.isEngineError ? '引擎异常' : gameStore.isAiThinking ? 'AI 思考中' : gameStore.isAnalyzing ? '实时解算中' : '计算就绪' }}
            </span>
          </div>
        </div>

        <p v-if="gameStore.browserAnalysisStatus" class="browser-analysis-note browser-analysis-status" role="status">{{ gameStore.browserAnalysisStatus }}</p>

        <!-- 分数和推荐走法 -->
        <div class="engine-scroll-body">
          <!-- 专业搜索数据仪表盘 (自适应 2 列卡片，指标数值完整展示) -->
          <div class="stats-grid">
            <div class="stat-item">
              <span class="stat-label">搜索深度</span>
              <span class="stat-val">
                {{ gameStore.engineInfo.depth }}{{ gameStore.engineInfo.seldepth ? ` / ${gameStore.engineInfo.seldepth}` : '' }} 层
              </span>
            </div>
            <div class="stat-item">
              <span class="stat-label">红方视角评分</span>
              <span class="stat-val highlight" :class="scoreClass">
                {{ formattedScore }}
              </span>
            </div>
          </div>

          <!-- 多候选变化 (MultiPV) 列表 -->
          <div class="multipv-section">
            <div class="multipv-header">
              <span>候选走法</span>
              <span class="multipv-sub">{{ candidateLines.length }} 条路线</span>
            </div>

            <div class="multipv-list">
              <div 
                v-for="line in candidateLines" 
                :key="'pv_' + line.multipv"
                class="multipv-item"
                :class="{ selected: gameStore.selectedMultiPv === line.multipv }"
                @click="gameStore.selectMultiPvLine(line.multipv)"
              >
                <div class="multipv-rank-col">
                  <span class="rank-badge">#{{ line.multipv }}</span>
                </div>
                <div class="multipv-main-col">
                  <div class="multipv-move-row">
                    <span class="first-move-uci">{{ line.bestMove || (line.pv[0] || '-') }}</span>
                    <span class="move-score" :class="getLineScoreClass(line)">
                      {{ formatLineScore(line) }}
                    </span>
                  </div>
                  <div class="pv-chain-text" :title="line.pv.join(' ')">
                    {{ line.pv.slice(0, 6).join('  ') || '计算中...' }}
                  </div>
                </div>
              </div>

              <div v-if="candidateLines.length === 0" class="no-pv-hint">
                {{ gameStore.isAiThinking ? 'AI 思考中…' : gameStore.isAnalyzing ? '正在分析…' : '点「开始分析」查看走法' }}
              </div>
            </div>
          </div>
        </div>

        <!-- 底部控制动作条 -->
        <div class="engine-action-row">
          <template v-if="gameStore.isAiThinking">
            <button class="analysis-toggle-btn is-ai-busy" disabled>
              <Pause :size="14" />
              <span>AI 思考行棋中...</span>
            </button>
          </template>
          <template v-else>
            <button 
              class="analysis-toggle-btn" 
              :class="{ 'is-stopping': gameStore.isAnalyzing }"
              :disabled="gameStore.isAiThinking"
              :title="gameStore.isAiThinking ? 'AI 正在对弈计算中，不可开启辅助分析' : ''"
              @click="toggleLiveAnalysis"
            >
              <Pause v-if="gameStore.isAnalyzing" :size="14" />
              <Play v-else :size="14" />
              <span>{{ gameStore.isAnalyzing ? '停止分析' : '开始分析' }}</span>
            </button>

            <button 
              v-if="gameStore.isAnalyzing" 
              class="restart-analysis-btn" 
              title="以当前参数重新解算" 
              @click="restartAnalysis"
            >
              <RotateCcw :size="13" />
              <span>重算</span>
            </button>
          </template>

          <button v-if="gameStore.isBrowserAnalysis && !gameStore.isAnalyzing && gameStore.engineInfo.depth > 0"
            class="restart-analysis-btn" @click="gameStore.stopAnalysis()">清除分析</button>
        </div>
      </div>
    </div>

    <!-- 标签 3：FEN 串与工具 -->
    <div v-show="activeTab === 'fen'" class="tab-content fen-content" :inert="previewStep!=null">
      <div class="fen-box">
        <label>当前局面 FEN 串</label>
        <textarea :value="currentFen" rows="3" readonly class="fen-textarea"></textarea>
        <div class="fen-tools-row">
          <button class="tool-btn" @click="copyFen">
            <Copy :size="13" />
            <span>复制 FEN</span>
          </button>
        </div>
      </div>

      <div class="fen-box">
        <label>载入指定 FEN 局面</label>
        <textarea v-model="customFenInput" rows="3" placeholder="在此粘贴标准象棋 FEN 字符串..." class="fen-textarea"></textarea>
        <div class="fen-tools-row">
          <button class="tool-btn primary-tool" @click="loadCustomFen">
            <Upload :size="13" />
            <span>加载局面并复位</span>
          </button>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
const props=defineProps<{previewStep?:number|null}>();
const emit=defineEmits<{preview:[step:number]}>();
import { ref, computed, watch } from 'vue';
import { 
  ListOrdered, Cpu, FileCode, ChevronLeft, ChevronRight, 
  ChevronsLeft, ChevronsRight, Copy, Upload,
  Play, Pause, RotateCcw
} from 'lucide-vue-next';
import { useGameStore, type MultiPvLine } from '../../stores/gameStore';
import type { Move } from '../../core/chess/types';

const gameStore = useGameStore();
const activeTab = ref<'history' | 'engine' | 'fen'>('history');
const customFenInput = ref('');

// Group history moves into pairs (Red, Black)
interface MoveRow {
  red: Move;
  black?: Move;
}

const moveRows = computed<MoveRow[]>(() => {
  const rows: MoveRow[] = [];
  const hist = gameStore.history;
  for (let i = 0; i < hist.length; i += 2) {
    rows.push({
      red: hist[i],
      black: hist[i + 1] || undefined,
    });
  }
  return rows;
});

function isCurrentRow(rowIdx: number): boolean {
  const step = props.previewStep ?? gameStore.currentStep;
  return Math.floor((step - 1) / 2) === rowIdx;
}

function isMoveActive(moveIndex: number): boolean {
  return (props.previewStep ?? gameStore.currentStep) === moveIndex + 1;
}

function jumpTo(step: number) {
  if (props.previewStep!==undefined) emit("preview",step);
  else gameStore.jumpToStep(step);
}

// Normalized score from Red's perspective
const formattedScore = computed(() => {
  const info = gameStore.engineInfo;
  const isRedTurn = gameStore.activeColor === 'red';

  if (info.scoreMate !== null) {
    const mateFromRed = isRedTurn ? info.scoreMate : -info.scoreMate;
    return `M${mateFromRed > 0 ? '+' : ''}${mateFromRed}`;
  }
  if (info.scoreCp === null) return '0.00';
  const cpFromRed = isRedTurn ? info.scoreCp : -info.scoreCp;
  const pawns = cpFromRed / 100;
  return (pawns > 0 ? '+' : '') + pawns.toFixed(2);
});

const scoreClass = computed(() => {
  const info = gameStore.engineInfo;
  const isRedTurn = gameStore.activeColor === 'red';

  if (info.scoreMate !== null) {
    const mateFromRed = isRedTurn ? info.scoreMate : -info.scoreMate;
    return mateFromRed > 0 ? 'text-red' : 'text-blue';
  }
  if (info.scoreCp === null) return '';
  const cpFromRed = isRedTurn ? info.scoreCp : -info.scoreCp;
  return cpFromRed > 50 ? 'text-red' : cpFromRed < -50 ? 'text-blue' : '';
});

// Unit-aware formatting for nodes and nps
function restartAnalysis() {
  gameStore.triggerAnalysis(false);
}

// MultiPV candidate lines
const candidateLines = computed<MultiPvLine[]>(() => {
  const lines = gameStore.engineInfo.multipvLines;
  if (lines.length > 0) {
    return lines;
  }
  // Fallback single line if multipv was 1
  if (gameStore.engineInfo.bestMove || gameStore.engineInfo.pv.length > 0) {
    return [{
      multipv: 1,
      depth: gameStore.engineInfo.depth,
      scoreCp: gameStore.engineInfo.scoreCp,
      scoreMate: gameStore.engineInfo.scoreMate,
      nodes: gameStore.engineInfo.nodes,
      nps: gameStore.engineInfo.nps,
      pv: gameStore.engineInfo.pv,
      bestMove: gameStore.engineInfo.bestMove || (gameStore.engineInfo.pv[0] || ''),
    }];
  }
  return [];
});

function formatLineScore(line: MultiPvLine): string {
  const isRedTurn = gameStore.activeColor === 'red';
  if (line.scoreMate !== null && line.scoreMate !== undefined) {
    const m = isRedTurn ? line.scoreMate : -line.scoreMate;
    return `M${m > 0 ? '+' : ''}${m}`;
  }
  if (line.scoreCp === null || line.scoreCp === undefined) return '0.00';
  const cp = isRedTurn ? line.scoreCp : -line.scoreCp;
  return (cp > 0 ? '+' : '') + (cp / 100).toFixed(2);
}

function getLineScoreClass(line: MultiPvLine): string {
  const isRedTurn = gameStore.activeColor === 'red';
  if (line.scoreMate !== null && line.scoreMate !== undefined) {
    const m = isRedTurn ? line.scoreMate : -line.scoreMate;
    return m > 0 ? 'text-red' : 'text-blue';
  }
  if (line.scoreCp === null || line.scoreCp === undefined) return '';
  const cp = isRedTurn ? line.scoreCp : -line.scoreCp;
  return cp > 50 ? 'text-red' : cp < -50 ? 'text-blue' : '';
}

function toggleLiveAnalysis() {
  if (gameStore.isAnalyzing) {
    gameStore.stopAnalysis();
  } else {
    gameStore.triggerAnalysis(false);
  }
}

const currentFen = computed(() => gameStore.board.getFen());

async function copyFen() {
  try {
    await navigator.clipboard.writeText(currentFen.value);
    alert('已复制当前局面 FEN 到剪贴板');
  } catch {
    alert(currentFen.value);
  }
}

function loadCustomFen() {
  if (!customFenInput.value.trim()) return;
  try {
    gameStore.board.reset(customFenInput.value.trim());
    gameStore.history.length = 0;
    gameStore.currentStep = 0;
    if (gameStore.autoAnalysis || gameStore.isAnalyzing) {
      gameStore.triggerAnalysis(false);
    }
  } catch (e) {
    alert('无效的 FEN 字符串');
  }
}

watch(() => props.previewStep, step => { if (step != null) activeTab.value='history'; });
</script>

<style scoped>
.right-tab-panel {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  background: var(--paper-surface);
  border-radius: 4px;
  border: 1px solid var(--paper-line);
  box-shadow: none;
  overflow: hidden;
  color: var(--paper-ink);
  user-select: none;
  box-sizing: border-box;
}

.tabs-header {
  display: flex;
  background: var(--paper);
  border-bottom: 1px solid var(--paper-line);
  flex-shrink: 0;
}

.tab-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  padding: 10px 4px;
  border: none;
  background: transparent;
  color: var(--paper-muted);
  font-size: 11px;
  font-weight: 500;
  cursor: pointer;
  border-bottom: 2px solid transparent;
  transition: all 0.2s ease;
}

.tab-btn:hover {
  color: var(--paper-accent);
}

.tab-btn.active {
  color: var(--paper-accent);
  border-bottom-color: #819782;
  background: var(--paper-wash);
}

.tab-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  padding: 10px;
  min-height: 0;
}

/* 棋谱历史表格容器 */
.history-table-container {
  flex: 1;
  overflow-y: auto;
  border: 1px solid var(--paper-line);
  border-radius: 6px;
  background: var(--paper-surface);
  min-height: 120px;
}

.history-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 12px;
}

.history-table th {
  background: var(--paper);
  color: var(--paper-muted);
  padding: 6px;
  font-weight: 500;
  border-bottom: 1px solid var(--paper-line);
  position: sticky;
  top: 0;
  z-index: 2;
}

.history-table td {
  padding: 6px 8px;
  text-align: center;
  border-bottom: 1px solid var(--paper-line);
}

.col-idx {
  color: var(--paper-muted);
  font-size: 11px;
}

.col-move {
  cursor: pointer;
  font-family: 'Kaiti', 'STKaiti', serif;
  font-size: 13px;
  border-radius: 4px;
  transition: all 0.15s ease;
}

.col-move.red-move {
  color: #91372b;
}

.col-move.black-move {
  color: #3b5366;
}

.col-move:hover {
  background: var(--paper-wash);
}

.col-move.active {
  background: var(--paper-wash);
  color: var(--paper-accent);
  font-weight: bold;
}

.empty-hint {
  color: var(--paper-muted);
  padding: 40px 10px;
  font-size: 12px;
}

.history-nav-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-top: 8px;
  padding: 6px 10px;
  border-radius: 6px;
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  flex-shrink: 0;
}

.nav-icon-btn {
  background: transparent;
  border: none;
  color: var(--paper-ink);
  cursor: pointer;
  display: flex;
  align-items: center;
  padding: 4px;
  border-radius: 4px;
}

.nav-icon-btn:hover:not(:disabled) {
  background: var(--paper-wash);
  color: var(--paper-accent);
}

.nav-icon-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.nav-step-text {
  font-size: 11px;
  color: var(--paper-muted);
}

/* Engine Tab */
.engine-info-card {
  display: flex;
  flex-direction: column;
  gap: 8px;
  height: 100%;
  min-height: 0;
  overflow: hidden;
}

.engine-card-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding-bottom: 6px;
  border-bottom: 1px solid var(--paper-line);
  flex-shrink: 0;
}

.engine-title-box {
  display: flex;
  flex-direction: column;
}

.engine-label {
  font-size: 10px;
  color: var(--paper-muted);
}

.engine-title {
  font-size: 13px;
  font-weight: bold;
  color: var(--paper-ink);
}

.engine-header-right {
  display: flex;
  align-items: center;
  gap: 8px;
}

.engine-status-pill {
  font-size: 10px;
  padding: 2px 7px;
  border-radius: 10px;
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  color: var(--paper-accent);
}

.engine-status-pill.running {
  background: var(--paper-wash);
  border-color: #819782;
  color: var(--paper-accent);
  animation: pulseGold 1.5s infinite;
}

/* 纵向滚动内容区 (包含快捷控制、统计指标、候选走法) */
.engine-scroll-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
  overflow-x: hidden;
  min-height: 0;
  padding-right: 2px;
}

.browser-analysis-note { margin: 0 0 8px; font-size: 12px; color: var(--paper-muted); }
.browser-analysis-status { margin: 0; flex-shrink: 0; }

.engine-scroll-body::-webkit-scrollbar {
  width: 4px;
}

.engine-scroll-body::-webkit-scrollbar-thumb {
  background: #9aa298;
  border-radius: 2px;
}

/* Quick Engine Controls (重构为独立分区布局) */

/* 独立四列按钮组：支持窄屏自动两列折行 */

@media (max-width: 240px) {
}

/* 搜索限制参数区 */

/* 专业搜索数据仪表盘 (自适应 2 列卡片，数值完全展示) */
.stats-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 6px;
  flex-shrink: 0;
}

.stat-item {
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  padding: 6px 8px;
  border-radius: 6px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 3px;
  min-width: 0;
  box-sizing: border-box;
  transition: border-color 0.15s;
}

.stat-item:hover {
  border-color: #819782;
}

.stat-label {
  font-size: 10px;
  color: var(--paper-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.stat-val {
  font-size: 12px;
  font-weight: 700;
  color: var(--paper-ink);
  font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, monospace;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.25;
}

.stat-val.highlight {
  color: var(--paper-accent);
}

.stat-val.text-red {
  color: #91372b;
}

.stat-val.text-blue {
  color: #3b5366;
}

/* MultiPV Section */
.multipv-section {
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 120px;
  flex: 1;
}

.multipv-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 11px;
  color: var(--paper-muted);
  flex-shrink: 0;
}

.multipv-sub {
  color: var(--paper-ink);
  font-size: 10px;
}

.multipv-list {
  flex: 1;
  overflow-y: auto;
  border: 1px solid var(--paper-line);
  border-radius: 6px;
  background: var(--paper-surface);
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-height: 80px;
}

.multipv-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 8px;
  border-radius: 5px;
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  cursor: pointer;
  transition: all 0.2s;
}

.multipv-item:hover {
  background: var(--paper-wash);
  border-color: #819782;
}

.multipv-item.selected {
  border-color: #819782;
  background: var(--paper-wash);
  box-shadow: none;
}

.rank-badge {
  font-size: 10px;
  font-weight: bold;
  padding: 1px 5px;
  border-radius: 3px;
  background: var(--paper);
  color: var(--paper-ink);
  border: 1px solid var(--paper-line);
}

.multipv-main-col {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.multipv-move-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.first-move-uci {
  font-family: monospace;
  font-weight: bold;
  font-size: 12px;
  color: var(--paper-ink);
}

.move-score {
  font-size: 11px;
  font-weight: bold;
}

.pv-chain-text {
  font-size: 10px;
  color: var(--paper-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-family: monospace;
}

.no-pv-hint {
  color: var(--paper-muted);
  font-size: 11px;
  text-align: center;
  padding: 30px 10px;
}

.engine-action-row {
  display: flex;
  justify-content: space-between;
  gap: 8px;
  flex-shrink: 0;
}

.analysis-toggle-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 7px 12px;
  border-radius: 6px;
  border: 1px solid var(--paper-accent);
  background: var(--paper-accent);
  color: #fff;
  font-size: 11px;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.2s;
}

.analysis-toggle-btn:hover {
  filter: brightness(1.1);
  transform: translateY(-1px);
}

.analysis-toggle-btn.is-stopping {
  background: var(--paper-wash);
  border-color: #819782;
  color: var(--paper-accent);
}

.analysis-toggle-btn.is-ai-busy {
  background: var(--paper-wash);
  border-color: #819782;
  color: var(--paper-accent);
  cursor: not-allowed;
  opacity: 0.85;
}

.restart-analysis-btn {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 7px 9px;
  border-radius: 6px;
  border: 1px solid var(--paper-line);
  background: var(--paper-surface);
  color: var(--paper-ink);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
}

.restart-analysis-btn:hover {
  border-color: #819782;
  color: var(--paper-accent);
  background: var(--paper-wash);
}

/* FEN tab */
.fen-box {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.fen-box label {
  font-size: 11px;
  color: var(--paper-muted);
}

.fen-textarea {
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  border-radius: 6px;
  padding: 8px;
  font-size: 11px;
  color: var(--paper-ink);
  font-family: monospace;
  resize: none;
}

.fen-tools-row {
  display: flex;
  justify-content: flex-end;
}

.tool-btn {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 5px 10px;
  border-radius: 6px;
  border: 1px solid var(--paper-line);
  background: var(--paper-surface);
  color: var(--paper-ink);
  font-size: 11px;
  cursor: pointer;
}

.tool-btn.primary-tool {
  background: var(--paper-accent);
  border-color: var(--paper-accent);
  color: #fff;
}

@keyframes pulseGold {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.6; }
}

.engine-status-pill.error {
  background: #f5e7e0;
  color: #91372b;
  border-color: #ca9083;
}
</style>
