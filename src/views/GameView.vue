<template>
  <div class="game-view-container" :class="{ 'left-collapsed': isLeftCollapsed, 'right-collapsed': isRightCollapsed }">
    <header class="xiangqi-title"><h1>中国象棋</h1></header>
    <div class="move-guide">
      <button type="button" :aria-pressed="gameStore.moveGuideEnabled" @click="gameStore.toggleMoveGuide()">
        <Lightbulb :size="15" aria-hidden="true" />
        {{ gameStore.moveGuideEnabled ? '隐藏指引' : '走法指引' }}
      </button>
      <p v-if="gameStore.moveGuideEnabled" role="status">{{ guideMessage }}</p>
    </div>

    <!-- Left Column: Players and Match Controls (Top-aligned, Collapsible) -->
    <aside class="column-left" :class="{ collapsed: isLeftCollapsed }">
      <div v-show="!isLeftCollapsed" class="panel-wrapper">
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
          :grid="gameStore.grid"
          :selected-pos="gameStore.selectedPos"
          :legal-targets="gameStore.legalTargets"
          :last-move="gameStore.lastMove"
          :in-check-king-pos="gameStore.inCheckKingPos"
          :flipped="gameStore.flipped"
          :ai-arrow="analysisArrow ?? gameStore.moveGuide"
          :is-guide-arrow="!analysisArrow && !!gameStore.moveGuide"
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
      <div v-show="!isRightCollapsed" class="panel-wrapper">
        <RightTabPanel />
      </div>
    </aside>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, onMounted, onBeforeUnmount } from 'vue';
import { ChevronLeft, ChevronRight, Lightbulb } from 'lucide-vue-next';
import { useGameStore } from '../stores/gameStore';
import PlayerPanel from '../components/game/PlayerPanel.vue';
import ChessBoard from '../components/chess/ChessBoard.vue';
import EvalBar from '../components/chess/EvalBar.vue';
import RightTabPanel from '../components/game/RightTabPanel.vue';
import type { Position } from '../core/chess/types';

const gameStore = useGameStore();
const analysisArrow = computed(() => gameStore.activeAnalysisFen === gameStore.currentFen ? gameStore.aiArrow : null);
const guideMessage = computed(() => {
  if (analysisArrow.value) return '棋盘正显示分析线路，停止分析后可看走法指引。';
  if (gameStore.moveGuide) return `本地指引：${gameStore.moveGuide.notation}（合法示例）`;
  if (!gameStore.isUserTurn) return '请等待轮到你走棋。';
  if (gameStore.selectedPos) return '此棋子无合法落点，请改选。';
  return '当前没有可指引的走法。';
});

const isLeftCollapsed = ref(false);
const isRightCollapsed = ref(false);

function onSelectSquare(pos: Position) {
  gameStore.selectSquare(pos);
}

function onMakeMove(from: Position, to: Position) {
  gameStore.makeUserMove(from, to);
}

onBeforeUnmount(() => gameStore.cancelBrowserPositionAnalysis());

onMounted(() => {
  // If engine is not initialized yet, trigger initialization
  gameStore.initEngine();
  gameStore.resumeBrowserOpponent();
});
</script>

<style scoped>
.game-view-container{flex:1;min-width:0;overflow:auto;box-sizing:border-box;display:grid;
 grid-template-columns:minmax(0,min(600px,max(350px,calc(100dvh - 126px)))) minmax(225px,390px);
 grid-template-areas:"guide title" "board actions" "board analysis";grid-template-rows:auto auto 1fr;
 align-items:start;align-content:start;justify-content:center;column-gap:clamp(24px,5vw,70px);row-gap:12px;
 padding:clamp(17px,3vh,29px) clamp(12px,4vw,48px) 30px;color:var(--paper-ink)}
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
 .game-view-container{grid-template-columns:minmax(0,1fr);grid-template-areas:"title" "guide" "board" "actions" "analysis";grid-template-rows:auto auto auto auto auto;gap:8px}
 .xiangqi-title{padding-top:0}.xiangqi-title h1{font-size:27px}.column-center{height:clamp(352px,calc((100vw - 80px) * 1.105 + 36px),650px)}
}
</style>
