<template>
  <div class="app-root" :class="{ 'in-room': currentView !== 'lobby', focused: focused && canFocus }" :data-view="currentView">
    <AppHeader 
      :current-view="currentView"
      :focused="focused && canFocus"
      :can-focus="canFocus"
      @toggle-focus="focused = !focused"
      @change-view="onHeaderChangeView"
      @open-image="imageOpen = true"
    />
    <BoardImageImport v-if="imageOpen" :game="importGame" @close="imageOpen=false" @apply="applyImageBoard" />

    <main class="app-body">
      <LobbyView 
        v-if="currentView === 'lobby'" 
        :last-view="lastView" @select-view="onLobbySelectView"
      />

      <GameView 
        v-else-if="currentView === 'game'" 
      />

      <ReplayView class="analysis-surface"
        v-else-if="currentView === 'replay'" 
        @change-view="onHeaderChangeView"
      />

      <StudyView class="analysis-surface"
        v-else-if="currentView === 'study'" 
        @change-view="onHeaderChangeView"
      />
      <KeepAlive>
        <WesternChessView v-if="currentView === 'westernChess'" />
        <UltimateView v-else-if="currentView === 'ultimate'" />
        <ReversiView v-else-if="currentView === 'reversi'" />
        <StoneGameView v-else-if="currentView === 'gomoku' || currentView === 'go'" :key="currentView" :kind="currentView" />
      </KeepAlive>
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, defineAsyncComponent, onMounted, onBeforeUnmount } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { gameEntries, type AppView } from './core/appView';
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

const UltimateView = defineAsyncComponent(() => import('./views/UltimateView.vue'));
const ReversiView = defineAsyncComponent(() => import('./views/ReversiView.vue'));
const StoneGameView = defineAsyncComponent(() => import('./views/StoneGameView.vue'));

const entry = new URLSearchParams(window.location.search).get('game');
const directViews = new Map<string, AppView>([['xiangqi','game'],['chess','westernChess'],['gomoku','gomoku'],['go','go'],['reversi','reversi'],['othello','reversi'],['ultimate','ultimate'],['uttt','ultimate'],['ultimate-tic-tac-toe','ultimate']]);
const currentView = ref<AppView>(directViews.get(entry ?? '') ?? 'lobby');
const focused = ref(false);
const canFocus = computed(() => gameEntries.some(item => item.view === currentView.value));
const lastView = ref<AppView>('game');
try {
  const saved = localStorage.getItem('cel.studio.last');
  lastView.value = gameEntries.find(e => e.view === saved)?.view ?? 'game';
} catch { /* A private profile can still open the board. */ }
function onShortcut(event: KeyboardEvent) {
  if (event.defaultPrevented || event.repeat || imageOpen.value || document.querySelector('dialog[open],[aria-modal="true"],.modal-backdrop,.settings-modal-overlay')) return;
  if (event.key === 'Escape' && focused.value) { focused.value=false; return; }
  if (event.target instanceof HTMLElement && event.target.closest('input,textarea,select,[contenteditable=true]')) return;
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const entry = gameEntries[Number(event.key)-1];
  if (entry) { event.preventDefault(); onHeaderChangeView(entry.view); }
}
onBeforeUnmount(() => window.removeEventListener('keydown', onShortcut));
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
  if (view === currentView.value) return;
  focused.value = false;
  currentView.value = view;
  const game = gameEntries.find(item => item.view === view);
  if (game) {
    lastView.value = game.view;
    try { localStorage.setItem('cel.studio.last',game.view); } catch { /* optional preference */ }
  }
  if (view === 'study') gameStore.enterStudyMode('manual');
  else if (view === 'game' && gameStore.gameMode === 'study') gameStore.exitStudyMode();
}

const onLobbySelectView = onHeaderChangeView;

onMounted(() => {
  window.addEventListener('keydown', onShortcut);
  if (!isTauri()) void gameStore.newGame('pvp', 'red');
  void gameStore.initEngine();
});
</script>

<style scoped>
.app-root { display:grid; grid-template-rows:auto minmax(0,1fr); width:100%; height:100dvh; overflow:hidden; background:var(--paper); }
.app-body { min-width:0; min-height:0; display:flex; overflow:hidden; position:relative; }
@media(min-width:940px) {
  .app-root.in-room { grid-template-columns:90px minmax(0,1fr); }
  .in-room .app-body { grid-column:2; grid-row:2; }
}
</style>
