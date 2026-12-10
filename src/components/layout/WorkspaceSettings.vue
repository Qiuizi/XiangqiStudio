<template>
  <dialog ref="dialog" class="settings" aria-labelledby="workspace-settings-title" @cancel.prevent="$emit('close')">
    <header class="settings-header">
      <h2 id="workspace-settings-title">设置</h2>
      <button type="button" class="close" aria-label="关闭设置" autofocus @click="$emit('close')"><X :size="18" /></button>
    </header>
    <div class="settings-body">
      <section aria-labelledby="workspace-sound-title">
        <h3 id="workspace-sound-title">音效</h3>
        <label class="setting-line"><span>落子和对局音效</span><input type="checkbox" :checked="!muted" @change="setAudio"/></label>
      </section>
      <section aria-labelledby="workspace-engine-title">
        <h3 id="workspace-engine-title">棋类引擎</h3>
        <ul>
          <li v-for="row in rows" :key="row.view">
            <div><strong>{{ row.name }}</strong><span>{{ row.engine }}</span></div>
            <button v-if="row.view === 'game' && desktop" type="button" @click="$emit('open-pikafish')">引擎设置</button>
            <button v-else type="button" :aria-label="`打开${row.name}`" @click="$emit('open-game', row.view)">打开 <ArrowUpRight :size="14" /></button>
          </li>
        </ul>
      </section>
    </div>
  </dialog>
</template>
<script setup lang="ts">
import {computed, onMounted, onBeforeUnmount, ref} from 'vue';
import {X, ArrowUpRight} from 'lucide-vue-next';
import {gameEntries, type AppView} from '../../core/appView';
const props=defineProps<{muted:boolean;desktop:boolean}>();
const emit=defineEmits<{close:[];'set-muted':[muted:boolean];'open-pikafish':[];'open-game':[view:AppView]}>();
const dialog=ref<HTMLDialogElement>();
const rows=computed(()=>{
  const labels=props.desktop?['Pikafish', 'Stockfish（可用本地程序）', '内置分析 / 本地 Rapfi', '内置分析 / 本地 KataGo', 'Egaroucid（可用本地程序）']
    :['浏览器内置搜索', 'Stockfish（浏览器）', '浏览器内置搜索', '浏览器内置分析', '浏览器内置搜索'];
  return gameEntries.map((row,i)=>({...row,engine:labels[i]}));
});
function setAudio(event:Event){emit('set-muted',!(event.target as HTMLInputElement).checked);}
onMounted(()=>dialog.value?.showModal());
onBeforeUnmount(()=>dialog.value?.close());
</script>
<style scoped>
.settings{inline-size:min(490px,calc(100% - 26px));max-block-size:calc(100dvh - 28px);box-sizing:border-box;padding:0;border:1px solid var(--paper-line);border-radius:10px;background:var(--paper-surface);color:var(--paper-ink);box-shadow:0 14px 50px #20252128}
.settings::backdrop{background:#20252169}
.settings-header{display:flex;justify-content:space-between;align-items:center;padding:13px 20px;border-bottom:1px solid var(--paper-line)}
.settings-header h2,.settings-body h3{margin:0;font-weight:650}
.settings-header h2{font-size:22px}.settings-body h3{font-size:17px;margin-bottom:6px}
.settings-body{padding:18px 20px;display:grid;gap:19px}
.setting-line,.settings li{display:flex;align-items:center;justify-content:space-between;gap:12px;min-height:49px;border-bottom:1px solid var(--paper-line)}
.settings ul{margin:0;padding:0;list-style:none}.settings li{padding:6px 0}.settings li strong,.settings li span{display:block}.settings li span{color:var(--paper-muted);font-size:13px}
.settings button{display:flex;align-items:center;gap:4px;min-height:38px;padding:0 10px;cursor:pointer;color:var(--paper-accent);background:transparent;border:1px solid var(--paper-line);border-radius:5px;white-space:nowrap}
.settings button:hover{background:var(--paper-wash)}.settings .close{width:38px;padding:0;justify-content:center;border-color:transparent}
.setting-line input{appearance:none;width:38px;height:22px;box-sizing:border-box;border:1px solid #778278;border-radius:12px;background:#e2e4df;position:relative;cursor:pointer;margin:0}
.setting-line input::before{content:'';position:absolute;width:14px;height:14px;left:3px;top:3px;border-radius:50%;background:#677069}
.setting-line input:checked{background:var(--paper-accent);border-color:var(--paper-accent)}.setting-line input:checked::before{left:19px;background:#fff}
.setting-line input:focus-visible{outline:2px solid var(--paper-accent);outline-offset:2px}
</style>
