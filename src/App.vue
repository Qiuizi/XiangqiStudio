<template>
  <div class="app-root">
    <AppHeader 
      :current-view="currentView"
      @change-view="onHeaderChangeView"
      @open-image="imageOpen = true"
    />
    <BoardImageImport v-if="imageOpen" :game="importGame" @close="imageOpen=false" @apply="applyImageBoard" />

    <nav v-if="isXiangqi" class="xiangqi-subnav" aria-label="中国象棋模式">
      <button
        v-for="mode in xiangqiModes"
        :key="mode.id"
        type="button"
        :aria-current="currentView === mode.id ? 'page' : undefined"
        @click="onHeaderChangeView(mode.id)"
      >{{ mode.label }}</button>
    </nav>

    <main class="app-body">
      <LobbyView 
        v-if="currentView === 'lobby'" 
        @select-view="onLobbySelectView"
      />

      <GameView 
        v-else-if="currentView === 'game'" 
      />

      <ReplayView class="analysis-surface"
        v-else-if="currentView === 'replay'" 
        @change-view="onHeaderChangeView"
      />

      <WesternChessView v-else-if="currentView === 'westernChess'" />

      <StudyView class="analysis-surface"
        v-else-if="currentView === 'study'" 
        @change-view="onHeaderChangeView"
      />
      <KeepAlive>
        <ReversiView v-if="currentView === 'reversi'" />
        <StoneGameView v-else-if="currentView === 'gomoku' || currentView === 'go'" :key="currentView" :kind="currentView" />
      </KeepAlive>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, defineAsyncComponent, onMounted } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import type { AppView } from './core/appView';
import { useGameStore } from './stores/gameStore';
import AppHeader from './components/layout/AppHeader.vue';
import { importedBoard, validateImportedBoard, type BoardImageGame, type ImportedBoard } from './core/importedBoard';
import { validatePositionBeforeEngine } from './core/chess/validation';
const BoardImageImport = defineAsyncComponent(() => import('./components/layout/BoardImageImport.vue'));
import LobbyView from './views/LobbyView.vue';
const GameView = defineAsyncComponent(() => import('./views/GameView.vue'));

const WesternChessView = defineAsyncComponent(() => import('./views/WesternChessView.vue'));
const ReplayView = defineAsyncComponent(() => import('./views/ReplayView.vue'));
const StudyView = defineAsyncComponent(() => import('./views/StudyView.vue'));

const ReversiView = defineAsyncComponent(() => import('./views/ReversiView.vue'));
const StoneGameView = defineAsyncComponent(() => import('./views/StoneGameView.vue'));

const entry = new URLSearchParams(window.location.search).get('game');
const directViews = new Map<string, AppView>([['xiangqi','game'],['chess','westernChess'],['gomoku','gomoku'],['go','go'],['reversi','reversi'],['othello','reversi']]);
const currentView = ref<AppView>(directViews.get(entry ?? '') ?? 'lobby');
const xiangqiModes = [
  { id: 'game', label: '对战' },
  { id: 'replay', label: '复盘' },
  { id: 'study', label: '残局' },
] as const;
const isXiangqi = computed(() => xiangqiModes.some(mode => mode.id === currentView.value));
const gameStore = useGameStore();
const imageOpen=ref(false);
const targets:Record<BoardImageGame,AppView>={xiangqi:'study',western:'westernChess',gomoku:'gomoku',go:'go',reversi:'reversi'};
const importGame=computed<BoardImageGame>(()=>currentView.value==='westernChess'?'western':currentView.value==='go'||currentView.value==='gomoku'||currentView.value==='reversi'?currentView.value:'xiangqi');
async function applyImageBoard(position:ImportedBoard, done:(problem?:string)=>void){
  try {
    if(position.game==='xiangqi'){
      const layout=position.cells.map(row=>row.map(p=>p??'.').join('').replace(/\.+/g, run=>String(run.length))).join('/');
      const fen=layout+(position.turn==='light'?' w':' b')+' - - 0 1';
      const result=validatePositionBeforeEngine(fen);
      if(!result.valid){done(result.reason??'请检查棋盘。');return;}
      await gameStore.enterStudyMode('manual');
      currentView.value='study';
      await gameStore.importNewPosition(fen);
    }else{
      const problem=validateImportedBoard(position);
      if(problem){done(problem);return;}
      onHeaderChangeView(targets[position.game]);
      importedBoard.value=position;
    }
    done();imageOpen.value=false;
  }catch(e){done(e instanceof Error?e.message:'导入失败，请检查局面。');}
}

function onHeaderChangeView(view: AppView) {
  currentView.value = view;
  if (view === 'study') gameStore.enterStudyMode('manual');
  else if (view === 'game' && gameStore.gameMode === 'study') gameStore.exitStudyMode();
}

const onLobbySelectView = onHeaderChangeView;

onMounted(() => {
  if (!isTauri()) void gameStore.newGame('pvp', 'red');
  void gameStore.initEngine();
});
</script>

<style scoped>
.app-root {
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100dvh;
  overflow: hidden;
  background: var(--paper);
}

.xiangqi-subnav {
  display: flex; gap: 7px; justify-content: flex-end;
  padding: 6px max(24px, calc((100vw - 1160px) / 2));
  border-bottom: 1px solid var(--paper-line); background: var(--paper-surface);
}
.xiangqi-subnav button {
  color: var(--paper-muted); background: none; border: 0; min-height: 30px;
  border-radius: 5px; min-width: 52px; padding: 0 9px; font-size: 13px; cursor: pointer;
}
.xiangqi-subnav button:hover { color: var(--paper-ink); }
.xiangqi-subnav button[aria-current="page"] { background: var(--paper-wash); color: var(--paper-accent); font-weight: 650; }
@media (max-width:720px) {
  .xiangqi-subnav { justify-content: flex-start; padding-inline: 16px; }
  .xiangqi-subnav button { min-height: 36px; }
}
.analysis-surface { background: var(--paper); }
.app-body {
  flex: 1;
  display: flex;
  overflow: hidden;
  position: relative;
}
</style>