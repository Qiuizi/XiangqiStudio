<template>
  <header class="app-header">
    <button class="brand" type="button" aria-label="返回棋类大厅" @click="$emit('change-view', 'lobby')">
      <img :src="brandIcon" width="30" height="30" alt="" /><span>象棋研究室</span>
    </button>
    <nav class="game-tabs" aria-label="棋种">
      <button v-for="entry in gameEntries" :key="entry.view" type="button"
        :aria-current="(entry.view === 'game' ? isXiangqi : currentView === entry.view) ? 'page' : undefined"
        @click="$emit('change-view', entry.view)">{{ entry.name }}</button>
    </nav>
    <div class="toolbar">
      <button v-if="isXiangqi || currentView === 'lobby'" type="button" class="tool" aria-label="皮卡鱼引擎设置"
        :title="gameStore.isEngineReady ? '皮卡鱼已就绪 · 引擎设置' : '皮卡鱼引擎设置'"
        @click="showSettingsModal = true"><Settings :size="17" /></button>
      <button class="tool" type="button" :aria-label="soundMuted ? '开启音效' : '静音'" :aria-pressed="soundMuted" @click="toggleSound">
        <VolumeX v-if="soundMuted" :size="18"/><Volume2 v-else :size="18"/>
      </button>
    </div>
    <EngineSettingsModal v-if="showSettingsModal" v-model="showSettingsModal"/>
  </header>
</template>
<script setup lang="ts">
import {computed, defineAsyncComponent, ref} from 'vue';
import {Settings, Volume2, VolumeX} from 'lucide-vue-next';
import {useGameStore} from '../../stores/gameStore';
import {sound} from '../../core/sound';
import {gameEntries, type AppView} from '../../core/appView';
const brandIcon = `${import.meta.env.BASE_URL}xiangqi.svg`;
const props=defineProps<{currentView:AppView}>();
defineEmits<{ 'change-view':[view:AppView] }>();
const isXiangqi=computed(()=>['game','replay','study'].includes(props.currentView));
const gameStore=useGameStore();
const soundMuted=ref(!sound.isEnabled());
const showSettingsModal=ref(false);
const EngineSettingsModal=defineAsyncComponent(()=>import('../game/EngineSettingsModal.vue'));
function toggleSound(){soundMuted.value=!soundMuted.value;sound.setEnabled(!soundMuted.value);}
</script>
<style scoped>
.app-header {
  flex: none; display: grid; grid-template-columns: 1fr auto 1fr; gap: 18px;
  align-items: stretch; min-width: 0; padding: 0 max(24px, calc((100vw - 1160px) / 2));
  border-bottom: 1px solid var(--paper-line); background: var(--paper-surface);
}
.brand,.tool,.game-tabs button {
  cursor: pointer; border: 0; color: var(--paper-ink); background: none;
}
.brand { display: flex; align-items: center; justify-self: start; gap: 10px; padding: 0; min-height: 60px;
  font-size: 16px; font-weight: 650; letter-spacing: .025em; white-space: nowrap; }
.brand img { display: block; }
.game-tabs { display: flex; gap: clamp(18px, 3vw, 34px); }
.game-tabs button { position: relative; padding: 0 2px; font: inherit; font-size: 14px; white-space: nowrap;
  color: var(--paper-muted); min-height: 44px; }
.game-tabs button:hover { color: var(--paper-ink); }
.game-tabs button[aria-current="page"] { color: var(--paper-ink); font-weight: 650; }
.game-tabs button[aria-current="page"]::after { content: ''; position: absolute; left: 1px; right: 1px; bottom: -1px;
  height: 2px; background: var(--paper-accent); border-radius: 1px 1px 0 0; }
.toolbar { display: flex; gap: 3px; align-items: center; justify-self: end; }
.tool { display: grid; place-items: center; width: 40px; height: 42px; border-radius: 7px; }
.tool:hover { background: var(--paper-wash); }
@media(max-width:720px) {
  .app-header { grid-template-columns: 1fr auto; padding: 0 16px; gap: 0 8px; }
  .brand { min-height: 54px; }
  .toolbar { grid-column: 2; grid-row: 1; }
  .game-tabs { grid-column: 1/-1; grid-row: 2; display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 3px; }
  .game-tabs button { min-height: 42px; }
  .game-tabs button[aria-current="page"]::after { left: 10%; right: 10%; }
}
</style>
