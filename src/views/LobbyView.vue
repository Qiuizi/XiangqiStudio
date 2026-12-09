<template>
  <section class="lobby">
    <div class="folio">
      <header class="hero">
        <span class="seal" aria-hidden="true">弈</span>
        <p class="index">本地棋室 / XIANGQI STUDIO</p>
        <h1>宣纸棋馆</h1>
        <p>展开一局，和朋友同桌下棋，或与电脑过招。</p>
      </header>
      <div class="rooms">
        <section aria-label="中国象棋">
          <h2>中国象棋</h2>
          <div class="modes">
            <button type="button" @click="startGame('pvp')">同屏对弈</button>
            <button type="button" @click="startGame('pve')">人机对战</button>
            <button type="button" @click="$emit('select-view','replay')">棋谱复盘</button>
            <button type="button" @click="$emit('select-view','study')">残局研究</button>
          </div>
        </section>
        <button v-for="entry in gameEntries.slice(1)" :key="entry.view" type="button" class="room" @click="$emit('select-view',entry.view)">
          <span class="room-mark" aria-hidden="true">{{ entry.mark }}</span>
          <span><strong>{{ entry.name }}</strong><small>{{ entry.detail }}</small></span><span class="arrow" aria-hidden="true">→</span>
        </button>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { gameEntries, type AppView } from '../core/appView';
import { useGameStore, type GameMode } from '../stores/gameStore';
const emit = defineEmits<{ 'select-view': [view: AppView] }>();
const gameStore=useGameStore();
function startGame(mode: GameMode){gameStore.newGame(mode,'red');emit('select-view','game');}
</script>
<style scoped>
.lobby{flex:1;min-width:0;overflow:auto;color:var(--paper-ink);color-scheme:light;background:var(--paper)}
.folio{max-width:1060px;margin:auto;display:grid;grid-template-columns:1fr 1.06fr;align-items:start;gap:clamp(40px,7vw,96px);padding:clamp(40px,10vh,96px) 28px}
.hero,.rooms{border-top:1px solid var(--paper-line);padding-top:22px}.seal{display:grid;place-items:center;background:var(--paper-accent);color:#fff6e5;width:42px;height:42px;font:700 25px var(--paper-serif);border-radius:2px}
h1{font:700 clamp(45px,6vw,82px)/1.17 var(--paper-serif);letter-spacing:.025em;margin:14px 0}.hero p{color:var(--paper-muted)}.index{font:11px ui-monospace,monospace;letter-spacing:.13em;margin-top:24px}
h2{font:700 22px var(--paper-serif);margin:0 0 12px}.modes{display:flex;flex-wrap:wrap;gap:8px;margin-bottom:20px}.modes button{border:1px solid var(--paper-line);background:none;border-radius:3px;padding:6px 12px;color:var(--paper-ink);cursor:pointer}.modes button:first-child{background:var(--paper-accent);border-color:var(--paper-accent);color:white}
.room{cursor:pointer;width:100%;padding:14px 2px;border:0;border-top:1px solid var(--paper-line);background:none;color:inherit;text-align:left;display:grid;grid-template-columns:40px 1fr auto;align-items:center;gap:14px}.room:hover,.modes button:not(:first-child):hover{background:var(--paper-wash)}
.room-mark{font:700 22px var(--paper-serif);color:var(--paper-accent);text-align:center}.room strong{display:block;font:700 19px var(--paper-serif)}.room small{color:var(--paper-muted)}.arrow{color:var(--paper-accent);padding-right:8px}
@media(max-width:680px){.folio{grid-template-columns:1fr;padding:24px 16px;gap:23px}.hero,.rooms{padding-top:16px}}
</style>
