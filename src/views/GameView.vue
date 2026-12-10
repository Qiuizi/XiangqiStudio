<template>
  <div class="game-view-container" :class="{ 'left-collapsed': isLeftCollapsed, 'right-collapsed': isRightCollapsed }">
    <header class="xiangqi-title"><h1>中国象棋</h1></header>
    <div class="move-guide">
      <ReviewBranchButton :source="reviewSource" :flipped="gameStore.flipped" />
      <button type="button" :aria-pressed="gameStore.moveGuideEnabled" @click="toggleAiHints">
        <Lightbulb :size="15" aria-hidden="true" />
        {{ gameStore.moveGuideEnabled ? '隐藏提示' : 'AI 提示' }}
      </button>
      <p v-if="gameStore.moveGuideEnabled && !gameStore.moveGuideCandidates.length" role="status">{{ gameStore.moveGuideStatus }}</p>
      <RankedGuideList :picks="gameStore.moveGuideCandidates" />
    </div>

    <PositionTrend class="xiangqi-trend" :points="gameStore.trendPoints"
      :step="previewStep ?? gameStore.history.length" :total="gameStore.history.length" top-label="红方优" bottom-label="黑方优"
      live :pending="gameStore.liveTrendPending" empty="等待引擎评估" @select="showTrendStep">
      <button v-if="previewStep!==null" type="button" class="trend-return" @click="previewStep=null">返回当前对局</button>
    </PositionTrend>

    <!-- Left Column: Players and Match Controls (Top-aligned, Collapsible) -->
    <aside class="column-left" :class="{ collapsed: isLeftCollapsed }">
      <div v-show="!isLeftCollapsed" :inert="previewStep!==null" class="panel-wrapper">
        <PlayerPanel />
      </div>
      <button 
        class="sidebar-toggle-btn left-toggle"
        :aria-expanded="!isLeftCollapsed"
        :title="isLeftCollapsed ? '展开对局控制面板' : '折叠对局控制面板'"
        @click="isLeftCollapsed = !isLeftCollapsed"
      >
        <ChevronLeft v-if="!isLeftCollapsed" :size="14" />
        <ChevronRight v-else :size="14" />
        <span class="vertical-tag">对局面板</span>
      </button>
    </aside>

    <!-- Center Column: Master Board and Evaluation Bar (Top-aligned, Priority Space) -->
    <section class="column-center" aria-label="中国象棋对局">
      <div class="board-arena">
        <EvalBar 
          :score-cp="gameStore.engineInfo.scoreCp" 
          :score-mate="gameStore.engineInfo.scoreMate" 
        />
        <ChessBoard
          :grid="previewBoard?.grid ?? gameStore.grid"
          :selected-pos="previewBoard ? null : gameStore.selectedPos"
          :legal-targets="previewBoard ? [] : gameStore.legalTargets"
          :last-move="previewStep===null ? gameStore.lastMove : (gameStore.history[previewStep-1]??null)"
          :in-check-king-pos="previewBoard ? null : gameStore.inCheckKingPos"
          :flipped="gameStore.flipped"
          :ai-arrow="gameStore.moveGuideEnabled || previewBoard ? null : analysisArrow"
          :ranked-hints="gameStore.moveGuideCandidates"
          @select="onSelectSquare"
          @move="onMakeMove"
        />
      </div>
    </section>

    <!-- Right Column: Notation History & AI Engine Stats (Top-aligned, Collapsible) -->
    <aside class="column-right" :class="{ collapsed: isRightCollapsed }">
      <button 
        class="sidebar-toggle-btn right-toggle"
        :aria-expanded="!isRightCollapsed"
        :title="isRightCollapsed ? '展开棋谱与分析' : '折叠棋谱与分析'"
        @click="isRightCollapsed = !isRightCollapsed"
      >
        <ChevronRight v-if="!isRightCollapsed" :size="14" />
        <ChevronLeft v-else :size="14" />
        <span class="vertical-tag">棋谱分析</span>
      </button>
      <div v-show="!isRightCollapsed" :inert="previewStep!==null" class="panel-wrapper">
        <RightTabPanel />
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import ReviewBranchButton from '../components/layout/ReviewBranchButton.vue';
import type { ReviewSource } from '../core/reviewBranches';

import { isTauri } from '@tauri-apps/api/core';
import { requestEngineSettings } from '../stores/gameEnginePreferences';
import RankedGuideList from '../components/chess/RankedGuideList.vue';
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { ChevronLeft, ChevronRight, Lightbulb } from 'lucide-vue-next';
import { useGameStore } from '../stores/gameStore';
import PlayerPanel from '../components/game/PlayerPanel.vue';
import ChessBoard from '../components/chess/ChessBoard.vue';
import EvalBar from '../components/chess/EvalBar.vue';
import RightTabPanel from '../components/game/RightTabPanel.vue';
import PositionTrend from '../components/chess/PositionTrend.vue';
import { XiangqiBoard } from '../core/chess/board';
import type { Position } from '../core/chess/types';

const gameStore = useGameStore();
function toggleAiHints(){
  if(isTauri()&&!gameStore.isEngineReady&&!gameStore.moveGuideEnabled){requestEngineSettings('game');return;}
  gameStore.toggleMoveGuide(previewFen.value);
}
const analysisArrow = computed(() => gameStore.activeAnalysisFen === gameStore.currentFen ? gameStore.aiArrow : null);
const isLeftCollapsed = ref(false);
const isRightCollapsed = ref(false);
const previewStep=ref<number|null>(null);
const previewFen=computed(()=>previewStep.value===null ? null : gameStore.trendFrames[previewStep.value] ?? null);
const reviewSource=computed<ReviewSource>(()=>{const ply=previewStep.value??gameStore.history.length;
  return {game:'xiangqi',fen:previewFen.value??gameStore.currentFen,ply,following:gameStore.history.slice(ply).map(m=>m.uci)};
});
const previewBoard=computed(()=>previewFen.value ? new XiangqiBoard(previewFen.value) : null);
watch(previewFen,gameStore.setMoveGuidePosition);
function showTrendStep(step:number){
  previewStep.value=step===gameStore.history.length ? null : step;
}
watch(()=>previewStep.value!==null && gameStore.trendPoints.some(p=>p.step===previewStep.value),exists=>{
  if(!exists)previewStep.value=null;
});


function onSelectSquare(pos: Position) {
  if(!previewBoard.value) gameStore.selectSquare(pos);
}

function onMakeMove(from: Position, to: Position) {
  if(!previewBoard.value) gameStore.makeUserMove(from, to);
}

onBeforeUnmount(() => {
  gameStore.setLiveTrend(false);
  gameStore.suspendMoveGuide();
  gameStore.cancelBrowserPositionAnalysis();
});

onMounted(() => {
  gameStore.setLiveTrend(true);
  gameStore.activateMoveGuide(previewFen.value);
  // If engine is not initialized yet, trigger initialization
  gameStore.initEngine();
  gameStore.resumeBrowserOpponent();
});
</script>

<style scoped>
.game-view-container{flex:1;min-width:0;overflow:auto;box-sizing:border-box;display:grid;
 grid-template-columns:minmax(0,min(600px,max(350px,calc(100dvh - 126px)))) minmax(225px,390px);
 grid-template-areas:"guide title" "board trend" "board actions" "board analysis";grid-template-rows:auto auto auto 1fr;
 align-items:start;align-content:start;justify-content:center;column-gap:clamp(24px,5vw,70px);row-gap:12px;
 padding:clamp(17px,3vh,29px) clamp(12px,4vw,48px) 30px;color:var(--paper-ink)}
.xiangqi-trend{grid-area:trend}.trend-return{margin-top:9px;border:1px solid var(--paper-line);border-radius:5px;background:var(--paper-wash);color:var(--paper-ink);min-height:32px;padding:2px 8px;cursor:pointer}
.move-guide{grid-area:guide;display:flex;align-items:center;align-self:end;justify-content:flex-start;gap:8px;min-width:0}
.move-guide button{flex-shrink:0;display:inline-flex;align-items:center;gap:4px;padding:5px 8px;border:1px solid var(--paper-line);border-radius:3px;background:transparent;color:var(--paper-ink);cursor:pointer}
.move-guide button[aria-pressed=true]{background:#f0ded3;border-color:#af7768;color:var(--paper-accent)}
.move-guide p{font-size:12px;color:var(--paper-muted);margin:0}
.xiangqi-title{grid-area:title;padding-top:14px;border-bottom:1px solid var(--paper-line);padding-bottom:12px}
.xiangqi-title h1{margin:0;font:var(--section-title);letter-spacing:-.025em}
.column-center{grid-area:board;min-width:0;width:100%;height:clamp(370px,calc(100dvh - 165px),740px);display:flex;align-items:flex-start;justify-content:center}
.board-arena{display:flex;align-items:stretch;justify-content:center;position:relative}
.board-arena :deep(.eval-bar-container){padding-bottom:22px}
.board-arena :deep(.eval-bar-track){height:auto;min-height:0;flex:1;box-shadow:none}
.board-arena :deep(.eval-score-badge){bottom:0}
.column-left,.column-right{min-width:0;display:flex;flex-direction:column;gap:7px}.column-left{grid-area:actions}.column-right{grid-area:analysis}
.panel-wrapper{min-width:0}.column-right .panel-wrapper{min-height:265px}.column-right :deep(.right-tab-panel){min-height:265px;max-height:420px}
.sidebar-toggle-btn{order:-1;display:flex;align-items:center;justify-content:center;gap:5px;cursor:pointer;
 align-self:start;color:var(--paper-muted);background:none;border:1px solid var(--paper-line);border-radius:3px;
 padding:4px 8px;font-size:13px}.sidebar-toggle-btn:hover{background:var(--paper-wash)}
@media(max-width:720px){
 .game-view-container{grid-template-columns:minmax(0,1fr);grid-template-areas:"title" "guide" "trend" "board" "actions" "analysis";grid-template-rows:auto auto auto auto auto auto;gap:8px}
 .xiangqi-title{padding-top:0}.xiangqi-title h1{font-size:27px}.column-center{height:clamp(352px,calc((100vw - 80px) * 1.105 + 36px),650px)}
}
</style>
