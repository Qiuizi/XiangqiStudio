<template>
  <header class="app-chrome">
    <WindowControls v-if="desktop" />
    <div class="app-header">
      <button class="brand" type="button" aria-label="返回棋类大厅" @click="$emit('change-view', 'lobby')">
        <img :src="brandIcon" width="24" height="24" alt="" /><span>CEL</span>
      </button>
      <nav class="game-tabs" aria-label="棋种">
        <button v-for="entry in gameEntries" :key="entry.view" type="button"
          :aria-current="(entry.view === 'game' ? isXiangqi : currentView === entry.view) ? 'page' : undefined"
          @click="$emit('change-view', entry.view)">{{ entry.name }}</button>
      </nav>
      <div class="toolbar">
        <button type="button" class="tool import-tool" aria-label="导入棋局图片" title="导入棋局图片" @click="$emit('open-image')"><ScanLine :size="17" /><span>识图</span></button>
        <button ref="gear" type="button" class="tool" aria-label="设置" title="设置" @click="openWorkspace(currentEngineTarget)">
          <Settings :size="17" />
        </button>
        <button class="tool" type="button" :aria-label="soundMuted ? '开启音效' : '静音'" :aria-pressed="soundMuted" @click="toggleSound">
          <VolumeX v-if="soundMuted" :size="18"/><Volume2 v-else :size="18"/>
        </button>
      </div>
    </div>
    <WorkspaceSettings v-if="showWorkspace" :desktop="desktop" :muted="soundMuted" :initial-engine="initialEngine" @close="closeWorkspace"
      @set-muted="setMuted" @open-pikafish="openNativeSettings"/>
    <EngineSettingsModal v-if="showSettingsModal" v-model="showSettingsModal"/>
  </header>
</template>
<script setup lang="ts">
import {computed, defineAsyncComponent, nextTick, ref, watch} from 'vue';
import {isTauri} from '@tauri-apps/api/core';
import {ScanLine, Settings, Volume2, VolumeX} from 'lucide-vue-next';
import {sound} from '../../core/sound';
import {engineSettingsRequest, type EngineGameId} from '../../stores/gameEnginePreferences';
import {gameEntries, type AppView} from '../../core/appView';
const brandIcon = `${import.meta.env.BASE_URL}xiangqi.svg`;
const props=defineProps<{currentView:AppView}>();
const emit=defineEmits<{ 'change-view':[view:AppView]; 'open-image':[] }>();
const isXiangqi=computed(()=>['game','replay','study'].includes(props.currentView));
const desktop=isTauri();
const currentEngineTarget=computed<EngineGameId|null>(()=>isXiangqi.value?"game":gameEntries.find(e=>e.view===props.currentView)?.view??null);
import WindowControls from './WindowControls.vue';
const showWorkspace=ref(false);
const initialEngine=ref<EngineGameId|null>(null);
function openWorkspace(target:EngineGameId|null=null){initialEngine.value=target;showWorkspace.value=true;}
watch(engineSettingsRequest, target=>{if(target){openWorkspace(target);engineSettingsRequest.value=null;}});

const gear=ref<HTMLButtonElement>();
const soundMuted=ref(!sound.isEnabled());
const showSettingsModal=ref(false);
const WorkspaceSettings=defineAsyncComponent(()=>import("./WorkspaceSettings.vue"));
const EngineSettingsModal=defineAsyncComponent(()=>import('../game/EngineSettingsModal.vue'));
function setMuted(value:boolean){soundMuted.value=value;sound.setEnabled(!value);}
function toggleSound(){setMuted(!soundMuted.value);}
function closeWorkspace(){showWorkspace.value=false;initialEngine.value=null;void nextTick(()=>gear.value?.focus());}
function openNativeSettings(){showWorkspace.value=false;showSettingsModal.value=true;}
</script>
<style scoped>
.app-chrome {
  --chrome-fill: #f6f5f1;
  --chrome-toolbar: #fcfbf8;
  flex: none;
  background: var(--chrome-fill);
  border-bottom: 1px solid var(--paper-line);
}
.app-header {
  flex: none; display: grid; grid-template-columns: 1fr auto 1fr; gap: 18px;
  align-items: stretch; min-width: 0; padding: 0 max(24px, calc((100vw - 1160px) / 2));
  background: var(--chrome-toolbar);
}
.brand,.tool,.game-tabs button {
  cursor: pointer; border: 0; color: var(--paper-ink); background: none;
}
.brand { display: flex; align-items: center; justify-self: start; gap: 10px; padding: 0; min-height: 52px;
  font-size: 16px; font-weight: 650; letter-spacing: .025em; white-space: nowrap; }
.app-chrome:has(.desktop-titlebar) .brand { min-height: 44px; }
.brand img { display: block; width: 24px; height: 24px; flex: none; }
.game-tabs { display: flex; gap: clamp(2px, .5vw, 8px); align-items:center; padding: 4px; }
.game-tabs button { position: relative; padding: 0 10px; font: inherit; font-size: 13px; white-space: nowrap;
  align-self: center; color: var(--paper-muted); min-height: 34px; border-radius: 8px; }
.game-tabs button:hover { color: var(--paper-ink); background: #f1f1eb; }
.game-tabs button[aria-current="page"] { color: var(--paper-ink); background: #e8ebe4; font-weight: 650; }
.toolbar { display: flex; gap: 3px; align-items: center; justify-self: end; }
.tool { display: grid; place-items: center; width: 37px; height: 36px; border-radius: 8px; }
.tool:hover { background: var(--paper-wash); }
.import-tool { width:auto; display:flex; gap:5px; padding:0 8px; color:var(--paper-accent); font:650 13px var(--ui-font); }
.game-tabs button:focus-visible,.tool:focus-visible { outline:2px solid var(--paper-accent); outline-offset:1px; }
@media(max-width:720px) {
  .app-header { grid-template-columns: 1fr auto; padding: 0 16px; gap: 0 8px; }
  .brand { min-height: 54px; }
  .toolbar { grid-column: 2; grid-row: 1; }
  .game-tabs { grid-column: 1/-1; grid-row: 2; display: grid; grid-template-columns: repeat(5,minmax(0,1fr)); gap: 3px; }
  .game-tabs { margin-bottom: 6px; }
  .game-tabs button { min-height: 36px; padding-inline: 2px; }
}
</style>
