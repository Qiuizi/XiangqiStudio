<template>
  <BoardRoom title="中国象棋" portrait :status="boardStatus" :step="previewStep ?? gameStore.history.length"
    :total="gameStore.history.length" @select="showTrendStep">
    <template #tools>
      <button v-if="previewStep!==null" type="button" class="return-live" @click="previewStep=null">返回对局</button>
      <ReviewBranchButton :source="reviewSource" :flipped="gameStore.flipped"/>
      <button type="button" :aria-pressed="gameStore.moveGuideEnabled" @click="toggleAiHints">
        <Lightbulb :size="15" aria-hidden="true"/>AI 提示
      </button>
    </template>
    <section class="column-center" aria-label="中国象棋对局">
      <div class="board-arena">
        <EvalBar v-if="!previewBoard && gameStore.activeAnalysisFen === gameStore.currentFen && (gameStore.engineInfo.scoreCp != null || gameStore.engineInfo.scoreMate != null)"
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
    <template #header><span class="step-text">{{previewStep === null ? (gameStore.gameMode==='pve'?'人机对弈':'同屏双人') : '只读回看'}}</span></template>
    <template #panel>
      <div v-if="previewStep===null" class="match-controls"><PlayerPanel/></div>
      <section v-if="gameStore.moveGuideEnabled" class="suggestions" aria-label="推荐走法">
        <p v-if="!gameStore.moveGuideCandidates.length" role="status">{{gameStore.moveGuideStatus}}</p>
        <RankedGuideList :picks="gameStore.moveGuideCandidates"/>
      </section>
      <PositionTrend :source="gameStore.isBrowserAnalysis ? '本地估算' : 'Pikafish'" :points="gameStore.trendPoints" :step="previewStep ?? gameStore.history.length" :total="gameStore.history.length"
        top-label="红方优" bottom-label="黑方优" live :pending="gameStore.liveTrendPending" empty="等待引擎评估" @select="showTrendStep"/>
      <RightTabPanel :preview-step="previewStep" @preview="showTrendStep"/>
    </template>
  </BoardRoom>
</template>

<script setup lang="ts">
import BoardRoom from '../components/layout/BoardRoom.vue';
import ReviewBranchButton from '../components/layout/ReviewBranchButton.vue';
import type { ReviewSource } from '../core/reviewBranches';

import { isTauri } from '@tauri-apps/api/core';
import { requestEngineSettings } from '../stores/gameEnginePreferences';
import RankedGuideList from '../components/chess/RankedGuideList.vue';
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue';
import { Lightbulb } from 'lucide-vue-next';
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
const boardStatus = computed(() => {
  if (gameStore.matchStatus === 'game_over') return '对局结束';
  if (gameStore.matchStatus === 'engine_error') return 'AI 暂停';
  if (gameStore.isAiThinking) return 'AI 思考中';
  return gameStore.activeColor === 'red' ? '红方行棋' : '黑方行棋';
});
const previewStep=ref<number|null>(null);
const previewFen=computed(()=>previewStep.value===null ? null : gameStore.trendFrames[previewStep.value] ?? null);
const reviewSource=computed<ReviewSource>(()=>{const ply=previewStep.value??gameStore.history.length;
  return {game:'xiangqi',fen:previewFen.value??gameStore.currentFen,ply,following:gameStore.history.slice(ply).map(m=>m.uci)};
});
const previewBoard=computed(()=>previewFen.value ? new XiangqiBoard(previewFen.value) : null);
watch(previewFen,gameStore.setMoveGuidePosition);
function showTrendStep(step:number){
  if (gameStore.trendFrames[step]) previewStep.value=step===gameStore.history.length ? null : step;
}
watch(()=>previewStep.value!==null && Boolean(gameStore.trendFrames[previewStep.value]),exists=>{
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
.column-center{min-width:0;display:flex;align-items:center;justify-content:center}
.board-arena{display:flex;align-items:stretch;justify-content:center;position:relative}
.board-arena :deep(.eval-bar-container){padding-bottom:22px}
.board-arena :deep(.eval-bar-track){height:auto;min-height:0;flex:1;box-shadow:none}
.board-arena :deep(.eval-score-badge){bottom:0}
.step-text,.suggestions p{margin:0;color:var(--paper-muted);font-size:13px}
.suggestions :deep(.guide-picks){display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:5px}
.suggestions :deep(.guide-pick){background:var(--paper);border:none;justify-content:start;flex-wrap:wrap;white-space:normal;padding:8px;font-size:12px}
</style>
