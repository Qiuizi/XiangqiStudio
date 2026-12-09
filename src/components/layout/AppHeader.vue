<template>
  <header class="app-header">
    <button class="brand" type="button" aria-label="返回棋类大厅" @click="$emit('change-view', 'lobby')">
      <span class="mark">象</span><span class="wordmark"><strong>象棋研究室</strong><small>XIANGQI STUDIO</small></span>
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
.app-header{flex:none;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;min-width:0;gap:20px;padding:13px max(20px,calc((100vw - 1140px)/2));border-bottom:1px solid var(--paper-line);background:var(--paper)}
.brand,.game-tabs button,.tool{cursor:pointer;background:none;border:0;color:var(--paper-ink)}
.brand{padding:0;display:flex;align-items:center;gap:10px;text-align:left;justify-self:start;white-space:nowrap}
.mark{display:grid;place-items:center;width:33px;height:33px;border-radius:3px;background:var(--paper-accent);color:#fff7ea;font:700 20px var(--paper-serif)}
.wordmark strong{display:block;font:700 17px var(--paper-serif)}.wordmark small{display:block;letter-spacing:.15em;font:9px ui-monospace,monospace;color:var(--paper-muted)}
.game-tabs,.toolbar{display:flex;align-items:center;gap:5px}.toolbar{justify-self:end}
.game-tabs button{padding:7px 12px;white-space:nowrap;border-bottom:2px solid transparent;font-size:14px}
.game-tabs button:hover,.tool:hover{background:var(--paper-wash)}.game-tabs button[aria-current]{color:var(--paper-accent);border-color:var(--paper-accent);font-weight:700}
.tool{display:grid;place-items:center;width:34px;height:34px;border-radius:4px}
@media(max-width:720px){.app-header{grid-template-columns:1fr auto;padding:8px 12px 0;gap:3px 10px}.game-tabs{grid-column:1/-1;grid-row:2;justify-content:space-between;gap:0}.game-tabs button{flex:1;padding:8px 2px;font-size:13px}.toolbar{grid-column:2;grid-row:1}}
</style>
