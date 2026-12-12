<template>
  <div class="replay-view-container">
    <!-- Center Board Area -->
    <div class="replay-board-area">
      <ChessBoard
        :grid="replayStore.grid"
        :selected-pos="replayStore.selectedPos"
        :legal-targets="replayStore.legalTargets"
        :last-move="replayStore.lastMove"
        :in-check-king-pos="replayStore.inCheckKingPos"
        :flipped="isFlipped"
        :ranked-hints="gameStore.moveGuideCandidates"
        @select="onSelectSquare"
        @move="onMakeMove"
      />
    </div>

    <!-- Right Column: Replay & Study Controls -->
    <div class="replay-controls-panel">
      <div class="panel-card">
        <!-- Header & Mode Switcher -->
        <div class="panel-header">
          <div class="header-title-box">
            <h3 class="panel-title">复盘</h3>

          </div>

          <!-- 双模式切换按钮组 -->
          <div class="mode-tab-group">
            <button 
              class="mode-tab-btn" 
              :class="{ active: replayStore.mode === 'replay' }"
              title="只读浏览每一步棋，点击棋盘不会修改棋谱"
              @click="replayStore.setMode('replay')"
            >
              <Eye :size="13" />
              <span>棋谱回放</span>
            </button>
            <button 
              class="mode-tab-btn" 
              :class="{ active: replayStore.mode === 'manual' }"
              title="自由走子排局，红黑交替，可从任意历史局面创建变化分支"
              @click="replayStore.setMode('manual')"
            >
              <Edit3 :size="13" />
              <span>手动打谱</span>
            </button>
          </div>
        </div>


        <div class="replay-hints">
        <ReviewBranchButton :source="reviewSource" :flipped="isFlipped" />
        <button type="button" :aria-pressed="gameStore.moveGuideEnabled" @click="gameStore.toggleMoveGuide(replayFen)">
          <Lightbulb :size="15" aria-hidden="true" />{{ gameStore.moveGuideEnabled ? '隐藏提示' : 'AI 提示' }}
        </button>
        <span v-if="gameStore.moveGuideEnabled && !gameStore.moveGuideCandidates.length" role="status">{{ gameStore.moveGuideStatus }}</span>
      <RankedGuideList :picks="gameStore.moveGuideCandidates" />
      </div>
        <PositionTrend :source="gameStore.isBrowserAnalysis ? '本地估算' : '已记录评估'" :points="replayStore.replayTrend" :step="replayStore.isCurrentOnMainline ? replayStore.currentNode?.stepIndex ?? 0 : -1"
          :total="mainlineSteps" top-label="红方优" bottom-label="黑方优"
          empty="同步带有评估的对局后，即可回看走势" @select="jumpTrendStep" />

        <!-- Current Step Info & Branch Indicator -->
        <div class="step-summary-box">
          <div class="step-left">
            <div class="step-num-badge">
              第 {{ replayStore.currentNode?.stepIndex || 0 }} 步
            </div>
            <div class="step-notation-text">
              {{ replayStore.lastMove ? replayStore.lastMove.notation : '初始局面 (红先)' }}
            </div>
          </div>

          <div class="branch-status-tag">
            <span v-if="replayStore.isCurrentOnMainline" class="mainline-tag">主线</span>
            <span v-else class="variation-tag">变化分支</span>
            <button 
              v-if="!replayStore.isCurrentOnMainline" 
              class="return-mainline-btn" 
              title="返回原始主线在同一步数的节点"
              @click="replayStore.returnToMainline()"
            >
              <CornerUpLeft :size="12" />
              <span>回主线</span>
            </button>
          </div>
        </div>

        <!-- 候选分支切换栏 (当父节点有多个变化走法时呈现) -->
        <div v-if="replayStore.siblingVariations.length > 1" class="variation-selector-box">
          <div class="variation-selector-title">
            <span>该局面存在 {{ replayStore.siblingVariations.length }} 种应对变化：</span>
          </div>
          <div class="variation-pill-list">
            <button 
              v-for="(item, idx) in replayStore.siblingVariations" 
              :key="item.node.id"
              class="variation-pill"
              :class="{ active: item.isActive, isMain: item.isMain }"
              @click="replayStore.switchVariation(item.node.id)"
            >
              <span class="pill-prefix">{{ item.isMain ? '主' : `变${idx}` }}:</span>
              <span class="pill-notation">{{ item.node.move?.notation }}</span>
            </button>
          </div>
        </div>

        <!-- Navigation Buttons -->
        <div class="nav-btn-row">
          <button 
            class="nav-control-btn" 
            :disabled="!replayStore.currentNode?.parentId" 
            title="回到起点 (快捷键 Home)"
            @click="replayStore.goToFirst()"
          >
            <ChevronsLeft :size="16" />
            <span>起点</span>
          </button>
          <button 
            class="nav-control-btn" 
            :disabled="!replayStore.currentNode?.parentId" 
            title="上一步 (快捷键 ←)"
            @click="replayStore.goToPrev()"
          >
            <ChevronLeft :size="16" />
            <span>上一步</span>
          </button>
          <button 
            class="nav-control-btn" 
            :disabled="!replayStore.currentNode || replayStore.currentNode.childrenIds.length === 0" 
            title="下一步 (快捷键 →)"
            @click="replayStore.goToNext()"
          >
            <ChevronRight :size="16" />
            <span>下一步</span>
          </button>
          <button 
            class="nav-control-btn" 
            :disabled="!replayStore.currentNode || replayStore.currentNode.childrenIds.length === 0" 
            title="走至终点 (快捷键 End)"
            @click="replayStore.goToLast()"
          >
            <ChevronsRight :size="16" />
            <span>终点</span>
          </button>
        </div>

        <!-- Utility Action Bar (打谱辅助工具) -->
        <div class="study-action-bar">
          <button 
            v-if="replayStore.mode === 'manual'"
            class="study-tool-btn" 
            :disabled="!replayStore.currentNode?.parentId" 
            title="撤销最后一步打谱"
            @click="replayStore.undoCurrentMove()"
          >
            <Undo2 :size="13" />
            <span>撤销一步</span>
          </button>

          <button 
            class="study-tool-btn" 
            title="清空当前打谱树，回到标准初始局面重新打谱"
            @click="onResetStudy"
          >
            <FilePlus2 :size="13" />
            <span>新建打谱</span>
          </button>

          <button 
            v-if="gameStore.history.length > 0"
            class="study-tool-btn" 
            title="载入对弈模式中的最新棋谱"
            @click="onSyncFromBattle"
          >
            <RefreshCw :size="13" />
            <span>同步对战</span>
          </button>

          <button 
            class="study-tool-btn" 
            title="翻转黑红方视角"
            @click="isFlipped = !isFlipped"
          >
            <RotateCw :size="13" />
            <span>翻转</span>
          </button>
        </div>

        <!-- Moves List Table -->
        <div class="replay-list-container">
          <div class="replay-list-header">
            <span>当前线路着法记录 ({{ replayStore.activeMovePath.length }} 步)</span>
            <span class="active-side-indicator">
              轮到: <strong :class="replayStore.activeColor">{{ replayStore.activeColor === 'red' ? '红先' : '黑方' }}</strong>
            </span>
          </div>

          <div class="replay-list-box">
            <div 
              v-for="(node, idx) in replayStore.activeMovePath" 
              :key="node.id"
              class="replay-item"
              :class="{ 
                active: replayStore.currentNodeId === node.id,
                'is-variation': node.parentId && replayStore.treeNodes[node.parentId]?.childrenIds[0] !== node.id
              }"
              @click="replayStore.jumpToNode(node.id)"
            >
              <span class="rep-idx">{{ idx + 1 }}.</span>
              <span class="rep-side" :class="node.move?.piece.color">
                {{ node.move?.piece.color === 'red' ? '红' : '黑' }}
              </span>
              <span class="rep-notation">{{ node.move?.notation || '-' }}</span>
              <span v-if="node.parentId && replayStore.treeNodes[node.parentId]?.childrenIds.length > 1" class="rep-branch-badge" title="该步节点存在多个候选分支">
                分支
              </span>
              <span class="rep-uci">({{ node.move?.uci || '' }})</span>
            </div>

            <!-- 空状态提示与快捷开始入口 -->
            <div v-if="replayStore.activeMovePath.length === 0" class="empty-hint-card">
              <div class="empty-icon-wrap">
                <BookOpen :size="28" />
              </div>
              <p class="empty-text">当前暂无走子记录</p>
              <p class="empty-subtext">已为您准备好标准初始盘面，切换至【手动打谱】即可直接排局推演！</p>
              <button 
                v-if="replayStore.mode !== 'manual'" 
                class="start-manual-btn" 
                @click="replayStore.setMode('manual')"
              >
                <Edit3 :size="14" />
                <span>立即开始手动打谱</span>
              </button>
            </div>
          </div>
        </div>

        <!-- 底部状态消息条 -->
        <div v-if="replayStore.statusMessage" class="status-msg-footer">
          <span class="msg-dot" />
          <span class="msg-text">{{ replayStore.statusMessage }}</span>
        </div>
      </div>
    </div>

  </div>
</template>

<script setup lang="ts">
import ReviewBranchButton from '../components/layout/ReviewBranchButton.vue';
import type { ReviewSource } from '../core/reviewBranches';

import RankedGuideList from '../components/chess/RankedGuideList.vue';
import { computed, ref, onMounted, onBeforeUnmount, watch } from 'vue';
import { 
  ChevronLeft, 
  ChevronRight, 
  ChevronsLeft, 
  ChevronsRight, 
  Eye, 
  Edit3, 
  Undo2, 
  RotateCw, 
  CornerUpLeft, 
  BookOpen, 
  FilePlus2, 
  RefreshCw, Lightbulb
} from 'lucide-vue-next';
import { useGameStore } from '../stores/gameStore';
import { useReplayStore } from '../stores/replayStore';
import ChessBoard from '../components/chess/ChessBoard.vue';
import PositionTrend from '../components/chess/PositionTrend.vue';
import type { Position } from '../core/chess/types';

const gameStore = useGameStore();
const replayStore = useReplayStore();
const reviewSource=computed<ReviewSource>(()=>{
  const node=replayStore.currentNode,following:string[]=[];
  if(replayStore.isCurrentOnMainline){
    let next=node?.childrenIds[0];
    while(next&&following.length<512){const turn=replayStore.treeNodes[next];if(!turn?.move)break;following.push(turn.move.uci);next=turn.childrenIds[0];}
  }
  return {game:'xiangqi',fen:node?.fen??replayStore.board.getFen(),ply:node?.stepIndex??0,following};
});
const replayFen = computed(()=>replayStore.currentNode?.fen ?? null);
watch(replayFen,gameStore.setMoveGuidePosition);
onMounted(()=>gameStore.activateMoveGuide(replayFen.value));
onBeforeUnmount(gameStore.suspendMoveGuide);

const isFlipped = ref<boolean>(false);
const mainlineSteps=computed(()=>{let step=0;let node=replayStore.treeNodes[replayStore.rootId];while(node?.childrenIds[0]){step++;node=replayStore.treeNodes[node.childrenIds[0]];}return step;});
function jumpTrendStep(step:number){replayStore.jumpToNode(step===0?replayStore.rootId:'node_'+step);}

function onSelectSquare(pos: Position) {
  replayStore.selectSquare(pos);
}

function onMakeMove(from: Position, to: Position) {
  replayStore.makeMove(from, to);
}

function onResetStudy() {
  replayStore.initEmptyGame();
  replayStore.setMode('manual');
}

function onSyncFromBattle() {
  if (gameStore.history.length === 0) return;
  replayStore.loadHistory(gameStore.history,gameStore.trendInitialFen,gameStore.trendPoints);
  replayStore.setMode('replay');
}

onMounted(() => {
  void gameStore.initEngine();
  // 首次挂载时如果复盘没有数据：
  // 1. 若对战有历史，自动载入对战历史并设为回放模式；
  // 2. 若对战也没有历史，默认直接开启手动打谱模式，免去用户额外操作！
  if (!replayStore.hasAnyHistory) {
    if (gameStore.history.length > 0) {
      replayStore.loadHistory(gameStore.history,gameStore.trendInitialFen,gameStore.trendPoints);
      replayStore.setMode('replay');
    } else {
      replayStore.initEmptyGame();
      replayStore.setMode('manual');
    }
  }
});
</script>

<style scoped>
.replay-hints{display:flex;align-items:center;gap:8px;margin:0 0 8px;font-size:12px;color:var(--paper-muted)}
.replay-hints button{display:inline-flex;align-items:center;gap:5px;white-space:nowrap;background:var(--paper-surface);border:1px solid var(--paper-line);border-radius:7px;padding:5px 8px;color:var(--paper-ink);cursor:pointer}
.replay-hints button[aria-pressed=true]{background:#e3ede6;border-color:#7da18e}.replay-hints span{background:var(--paper-surface);border-radius:4px;padding:3px 5px}
.replay-view-container {
  display: flex;
  flex: 1;
  align-items: flex-start;
  justify-content: center;
  gap: 20px;
  padding: 12px 16px;
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  color-scheme: light;
  color: var(--paper-ink);
  overflow: hidden;
}

.replay-board-area {
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: flex-start;
  justify-content: center;
  overflow: hidden;
}

.replay-controls-panel {
  width: 330px;
  height: 100%;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
}

.panel-card {
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  border-radius: 10px;
  padding: 16px;
  display: flex;
  flex-direction: column;
  gap: 12px;
  height: auto;
  min-height: 100%;
  flex: none;
  box-sizing: border-box;
  box-shadow: none;
  overflow: auto;
}

.panel-header {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.header-title-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.panel-title {
  margin: 0;
  font-size: 16px;
  color: var(--paper-ink);
  font-weight: 600;
  font-family: 'Kaiti', serif;
  letter-spacing: 1px;
}

.active-mode-badge {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 4px;
  border: 1px solid transparent;
}

.active-mode-badge.manual {
  background: var(--paper-surface);
  color: var(--paper-ink);
  border-color: var(--paper-line);
}

.active-mode-badge.replay {
  background: var(--paper-surface);
  color: var(--paper-muted);
  border-color: var(--paper-line);
}

/* 模式切换双按钮 */
.mode-tab-group {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
  background: var(--paper);
  padding: 3px;
  border-radius: 6px;
  border: 1px solid var(--paper-line);
}

.mode-tab-btn {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 4px;
  border: 1px solid transparent;
  background: transparent;
  color: var(--paper-muted);
  font-size: 12px;
  cursor: pointer;
  transition: all 0.2s ease;
}

.mode-tab-btn:hover {
  color: var(--paper-accent);
  background: var(--paper-wash);
}

.mode-tab-btn.active {
  background: var(--paper-wash);
  border-color: #819782;
  color: var(--paper-accent);
  font-weight: bold;
  box-shadow: none;
}

.panel-desc {
  margin: 0;
  font-size: 11px;
  color: var(--paper-muted);
  line-height: 1.5;
  background: var(--paper-surface);
  padding: 8px 10px;
  border-radius: 5px;
  border-left: 3px solid var(--paper-line);
}

/* 步数概览与分支指示 */
.step-summary-box {
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  border-radius: 8px;
  padding: 10px 12px;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.step-left {
  display: flex;
  align-items: center;
  gap: 10px;
}

.step-num-badge {
  padding: 3px 8px;
  border-radius: 4px;
  background: var(--paper);
  color: var(--paper-ink);
  font-size: 11px;
  font-weight: bold;
}

.step-notation-text {
  font-family: 'Kaiti', serif;
  font-size: 16px;
  color: var(--paper-ink);
  font-weight: bold;
}

.branch-status-tag {
  display: flex;
  align-items: center;
  gap: 6px;
}

.mainline-tag {
  font-size: 11px;
  color: var(--paper-ink);
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  padding: 2px 6px;
  border-radius: 4px;
}

.variation-tag {
  font-size: 11px;
  color: #695421;
  background: #f4ebd6;
  border: 1px solid var(--paper-line);
  padding: 2px 6px;
  border-radius: 4px;
}

.return-mainline-btn {
  display: flex;
  align-items: center;
  gap: 3px;
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  color: var(--paper-ink);
  font-size: 10px;
  padding: 2px 6px;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.2s;
}

.return-mainline-btn:hover {
  background: var(--paper-wash);
  border-color: #819782;
  color: var(--paper-accent);
}

/* 分支候选胶囊栏 */
.variation-selector-box {
  background: var(--paper-surface);
  border: 1px dashed var(--paper-line);
  border-radius: 6px;
  padding: 8px 10px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.variation-selector-title {
  font-size: 10px;
  color: var(--paper-muted);
}

.variation-pill-list {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
}

.variation-pill {
  display: flex;
  align-items: center;
  gap: 4px;
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  border-radius: 4px;
  padding: 3px 6px;
  font-size: 11px;
  color: var(--paper-ink);
  cursor: pointer;
  transition: all 0.2s;
}

.variation-pill:hover {
  border-color: #819782;
}

.variation-pill.active {
  background: var(--paper-wash);
  border-color: #819782;
  color: var(--paper-accent);
  font-weight: bold;
}

.pill-prefix {
  font-size: 9px;
  color: var(--paper-muted);
}

.pill-notation {
  font-family: 'Kaiti', serif;
}

/* 导航按键 */
.nav-btn-row {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 6px;
}

.nav-control-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 7px 4px;
  border-radius: 6px;
  border: 1px solid var(--paper-line);
  background: var(--paper-surface);
  color: var(--paper-ink);
  font-size: 10px;
  cursor: pointer;
  transition: all 0.2s;
}

.nav-control-btn:hover:not(:disabled) {
  border-color: #819782;
  color: var(--paper-accent);
  background: var(--paper-wash);
}

.nav-control-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

/* 打谱辅助工具条 */
.study-action-bar {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.study-tool-btn {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 5px 6px;
  background: var(--paper-surface);
  border: 1px solid var(--paper-line);
  border-radius: 5px;
  color: var(--paper-muted);
  font-size: 11px;
  cursor: pointer;
  transition: all 0.2s;
  white-space: nowrap;
}

.study-tool-btn:hover:not(:disabled) {
  border-color: #819782;
  color: var(--paper-accent);
  background: var(--paper-wash);
}

.study-tool-btn:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}

/* 着法列表容器 */
.replay-list-container {
  display: flex;
  flex-direction: column;
  flex: 1 0 170px;
  min-height: 170px;
  max-height: 40vh;
  border: 1px solid var(--paper-line);
  border-radius: 6px;
  background: var(--paper-surface);
  overflow: hidden;
}

.replay-list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 6px 10px;
  background: var(--paper-surface);
  border-bottom: 1px solid var(--paper-line);
  font-size: 11px;
  color: var(--paper-muted);
}

.active-side-indicator strong.red {
  color: #91372b;
}

.active-side-indicator strong.black {
  color: #3b5366;
}

.replay-list-box {
  flex: 1;
  overflow-y: auto;
  padding: 4px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.replay-list-box::-webkit-scrollbar {
  width: 4px;
}
.replay-list-box::-webkit-scrollbar-thumb {
  background: #9aa298;
  border-radius: 2px;
}

.replay-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 4px;
  font-size: 12px;
  cursor: pointer;
  transition: all 0.15s;
}

.replay-item:hover {
  background: var(--paper-wash);
}

.replay-item.active {
  background: var(--paper-wash);
  color: var(--paper-accent);
  font-weight: bold;
}

.replay-item.is-variation {
  border-left: 2px solid var(--paper-line);
  background: #f4ebd6;
}

.rep-idx {
  color: var(--paper-muted);
  width: 24px;
}

.rep-side.red {
  color: #91372b;
}

.rep-side.black {
  color: #3b5366;
}

.rep-notation {
  font-family: 'Kaiti', serif;
  font-size: 13px;
  flex-grow: 1;
}

.rep-branch-badge {
  font-size: 9px;
  color: #695421;
  background: #f4ebd6;
  padding: 1px 4px;
  border-radius: 3px;
}

.rep-uci {
  color: var(--paper-muted);
  font-size: 10px;
}

/* 空状态卡片 */
.empty-hint-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 30px 16px;
  text-align: center;
  gap: 8px;
}

.empty-icon-wrap {
  color: var(--paper-ink);
  margin-bottom: 4px;
}

.empty-text {
  margin: 0;
  font-size: 13px;
  color: var(--paper-ink);
  font-weight: bold;
}

.empty-subtext {
  margin: 0;
  font-size: 11px;
  color: var(--paper-muted);
  line-height: 1.5;
}

.start-manual-btn {
  margin-top: 8px;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  background: var(--paper-accent);
  border: 1px solid var(--paper-accent);
  border-radius: 6px;
  color: #fff;
  font-size: 12px;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.2s;
  box-shadow: none;
}

.start-manual-btn:hover {
  background: var(--paper-accent);
  transform: translateY(-1px);
}

/* 底部状态消息 */
.status-msg-footer {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 6px 8px;
  border-radius: 4px;
  background: var(--paper);
  border: 1px solid var(--paper-line);
  font-size: 11px;
  color: var(--paper-muted);
}

.msg-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--paper-accent);
}

.msg-text {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}


@media(max-width:720px){
  .replay-view-container{flex-direction:column;align-items:stretch;justify-content:flex-start;overflow:auto;gap:15px}
  .replay-board-area{flex:none;height:clamp(350px,calc(100vw * 1.1),620px);width:100%}
  .replay-controls-panel{width:100%;height:auto;overflow:visible}
}

/* Let the board and the tool panel remain separate surfaces. */
</style>
