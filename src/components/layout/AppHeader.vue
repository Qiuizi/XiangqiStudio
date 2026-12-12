<template>
  <header class="app-chrome">
    <WindowControls v-if="desktop" />
    <div class="app-header">
      <button type="button" class="brand" aria-label="返回棋类大厅" title="棋类大厅" @click="$emit('change-view', 'lobby')">
        <img :src="brandIcon" width="25" height="25" alt=""><span>CEL</span>
      </button>
      <div class="view-heading">
        <strong>{{ currentName }}</strong>
        <div v-if="isXiangqi" class="modes" role="group" aria-label="中国象棋模式">
          <button v-for="mode in modes" :key="mode.id" type="button" :aria-pressed="currentView===mode.id"
            @click="$emit('change-view',mode.id)">{{mode.label}}</button>
        </div>
      </div>
      <div class="toolbar">
        <button v-if="canFocus" type="button" class="tool focus" :aria-label="focused?'显示分析栏':'专注棋盘'" :title="focused?'显示分析栏':'专注棋盘'" :aria-pressed="focused" @click="$emit('toggle-focus')">
          <PanelRightOpen v-if="focused" :size="18"/><PanelRightClose v-else :size="18"/>
        </button>
        <button v-if="currentView!=='ultimate'" type="button" class="tool scan" aria-label="导入棋局图片" title="导入棋局图片" @click="$emit('open-image')"><ScanLine :size="18"/><span>识图</span></button>
        <button class="tool" type="button" :title="soundMuted?'开启音效':'静音'" :aria-label="soundMuted?'开启音效':'静音'" :aria-pressed="soundMuted" @click="toggleSound">
          <VolumeX v-if="soundMuted" :size="18"/><Volume2 v-else :size="18"/>
        </button>
        <button ref="gear" type="button" class="tool" aria-label="设置" title="设置" @click="openWorkspace(currentEngineTarget)"><Settings :size="18"/></button>
      </div>
    </div>
    <nav v-if="currentView!=='lobby'" class="game-tabs" aria-label="棋种">
      <button v-for="(item,index) in gameEntries" :key="item.view" type="button" :title="item.name+' · Alt+'+(index+1)"
        :aria-current="(item.view === 'game' ? isXiangqi : currentView === item.view) ? 'page' : undefined"
        @click="$emit('change-view',item.view)">
        <GameMark :kind="item.view" /><span>{{item.name}}</span>
      </button>
      <button type="button" class="hall" title="返回棋类大厅" @click="$emit('change-view','lobby')"><LayoutGrid :size="19"/><span>棋馆</span></button>
    </nav>
    <WorkspaceSettings v-if="showWorkspace" :desktop="desktop" :muted="soundMuted" :initial-engine="initialEngine" @close="closeWorkspace"
      @set-muted="setMuted" @open-pikafish="openNativeSettings"/>
    <EngineSettingsModal v-if="showSettingsModal" v-model="showSettingsModal"/>
  </header>
</template>
<script setup lang="ts">
import {computed, defineAsyncComponent, nextTick, ref, watch} from 'vue';
import {isTauri} from '@tauri-apps/api/core';
import {ScanLine, Settings, Volume2, VolumeX, LayoutGrid, PanelRightClose, PanelRightOpen} from 'lucide-vue-next';
import {sound} from '../../core/sound';
import {engineSettingsRequest, type EngineGameId} from '../../stores/gameEnginePreferences';
import {gameEntries, type AppView} from '../../core/appView';
import GameMark from './GameMark.vue';
const modes = [{id:'game',label:'对局'},{id:'replay',label:'复盘'},{id:'study',label:'残局'}] as const;
const brandIcon = `${import.meta.env.BASE_URL}xiangqi.svg`;
const props=defineProps<{currentView:AppView;focused:boolean;canFocus:boolean}>();
const emit=defineEmits<{ 'change-view':[view:AppView]; 'open-image':[]; 'toggle-focus':[] }>();
const isXiangqi=computed(()=>['game','replay','study'].includes(props.currentView));
const currentName = computed(() => isXiangqi.value ? '中国象棋' : gameEntries.find(e => e.view === props.currentView)?.name ?? '棋馆');
const desktop=isTauri();
const currentEngineTarget=computed<EngineGameId|'ultimate'|null>(()=>isXiangqi.value?"game":gameEntries.find(e=>e.view===props.currentView)?.view??null);
import WindowControls from './WindowControls.vue';
const showWorkspace=ref(false);
const initialEngine=ref<EngineGameId|'ultimate'|null>(null);
function openWorkspace(target:EngineGameId|'ultimate'|null=null){initialEngine.value=target;showWorkspace.value=true;}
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
.app-chrome {display:contents;--chrome-fill:var(--paper-surface)}
.app-header {display:flex;align-items:center;min-width:0;gap:20px;min-height:56px;padding:0 16px;grid-row:1;grid-column:1/-1;border-bottom:1px solid var(--paper-line);background:var(--paper-surface)}
.app-chrome :deep(.desktop-titlebar){grid-column:1/-1;grid-row:1;align-self:start;z-index:2;padding:0 11px;min-height:56px;background:transparent;pointer-events:none}
.app-chrome :deep(.window-actions),.app-chrome :deep(.titlebar-drag){pointer-events:auto}
.app-chrome :deep(.titlebar-drag){inset:0 230px 0 490px}
.app-chrome :deep(.window-title){display:none}
.app-chrome:has(.desktop-titlebar) .app-header{padding-left:93px}
.app-chrome :deep(.window-error){position:fixed;top:54px;left:16px;padding:6px 15px;z-index:99;background:white;color:#ae3927}
button{border:0;background:none;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;color:inherit}
.brand{gap:8px;font-size:18px;letter-spacing:-.6px;font-weight:720;padding:0;height:38px}
.brand img{display:block}
.view-heading,.toolbar,.modes {display:flex;align-items:center}
.view-heading{gap:22px;flex:1;min-width:0}
.view-heading::before{content:'';height:19px;width:1px;background:var(--paper-line)}
.view-heading strong{font-size:16px;white-space:nowrap;font-weight:650}
.modes{gap:3px;border-radius:10px;background:var(--paper);padding:3px}
.modes button{border-radius:8px;padding:0 16px;font-size:13px;min-height:29px;color:var(--paper-muted);white-space:nowrap}
.modes button[aria-pressed=true]{background:white;color:var(--paper-ink);box-shadow:0 1px 4px #172d201a;font-weight:650}
.toolbar{gap:4px}
.tool{gap:6px;font-size:13px;border-radius:9px;color:#46534e;padding:0 9px;min-height:35px}
.tool:hover,.tool[aria-pressed=true],.modes button:not([aria-pressed=true]):hover{background:var(--paper-wash);color:var(--paper-accent)}
.game-tabs{display:flex;flex-direction:column;grid-column:1;grid-row:2;gap:8px;padding:18px 8px 14px;min-height:0;overflow:auto;border-right:1px solid var(--paper-line);background:var(--paper-surface)}
.game-tabs button{--mark-base:var(--paper-surface);flex:none;flex-direction:column;gap:5px;min-height:64px;font-size:12px;border-radius:13px;color:var(--paper-muted);font-weight:530;white-space:nowrap;transition:color .15s,background .15s}
.game-tabs button svg{width:25px;height:25px;flex:none}
.game-tabs button:hover{--mark-base:var(--paper);background:var(--paper);color:var(--paper-ink)}
.game-tabs button[aria-current=page]{--mark-base:var(--paper-accent);background:var(--paper-accent);color:#fff;font-weight:670}
.game-tabs .hall{margin-top:auto}
.game-tabs .hall svg{width:20px;height:20px}
@media(max-width:939px){
  .app-header{align-self:start;min-height:50px;gap:14px}
  .app-chrome:has(.game-tabs) .app-header{margin-bottom:47px}
  .game-tabs{align-self:end;display:grid;grid-column:1/-1;grid-row:1;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;min-height:0;border:0;padding:4px 8px 5px;border-bottom:1px solid var(--paper-line)}
  .game-tabs .hall{display:none}
  .game-tabs button{flex-direction:row;min-height:37px;gap:7px;border-radius:9px;font-size:13px}
  .game-tabs button svg{width:20px;height:20px}
  .app-chrome :deep(.desktop-titlebar){min-height:50px}
}
@media(max-width:639px){.tool.focus{display:none}}
@media(max-width:760px){
  .app-chrome :deep(.titlebar-drag){left:320px;right:160px}
  .view-heading{gap:7px}.view-heading strong,.view-heading::before,.tool span,.brand span{display:none}
  .tool{padding-inline:6px}.toolbar{gap:1px}.modes button{padding-inline:10px}.app-header{padding-inline:12px;gap:10px}
  .game-tabs button svg{display:none}
}
@media(max-width:375px){.modes button{padding-inline:6px}.app-header{gap:6px;padding-inline:8px}.game-tabs button{font-size:12px;padding-inline:2px}}
@media(min-width:940px) and (max-height:610px){.game-tabs{padding-block:7px;gap:3px}.game-tabs button{min-height:clamp(46px,10.8vh,58px);gap:2px;padding-inline:1px}.game-tabs button svg{width:20px;height:20px}}
@media(max-width:639px){.game-tabs{grid-template-columns:1fr 1fr .86fr .68fr .86fr 1.22fr;gap:2px;padding-inline:3px}.game-tabs button{padding-inline:0;font-size:clamp(10px,3.1vw,13px)}}
</style>
