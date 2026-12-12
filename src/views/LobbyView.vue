<template>
  <section class="lobby" aria-label="棋类大厅">
    <div class="gallery">
      <section class="shelf">
        <h1>选择棋种</h1>
        <div class="rooms" aria-label="选择棋种" @keydown="cycle">
          <button v-for="(entry,i) in gameEntries" :key="entry.view" type="button" class="room" :aria-label="entry.name"
            :aria-current="active===entry.view?'true':undefined" @focus="active=entry.view" @pointerenter="active=entry.view"
            @click="$emit('select-view',entry.view)">
            <GameMark :kind="entry.view"/>
            <span class="label"><strong>{{entry.name}}</strong><span>{{editions[entry.view].title}}</span></span>
            <span class="shortcut" aria-hidden="true">Alt {{i+1}}</span>
            <ArrowUpRight :size="18" aria-hidden="true"/>
          </button>
        </div>
      </section>
      <article class="exhibit" :data-kind="active">
        <div class="exhibit-top"><span>CEL</span><span>{{editions[active].size}}</span></div>
        <div class="art" aria-hidden="true">
          <Transition name="float" mode="out-in">
            <BoardMotif class="board-preview" :key="active" :kind="active"/>
          </Transition>
        </div>
        <div class="caption">
          <div><h2>{{activeLabel}}</h2><span>{{editions[active].detail}}</span></div>
          <button class="enter" type="button" @click="$emit('select-view',active)">进入棋局 <ArrowRight :size="17"/></button>
        </div>
      </article>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowRight, ArrowUpRight } from 'lucide-vue-next';
import { gameEntries, type AppView } from '../core/appView';
import BoardMotif from '../components/layout/BoardMotif.vue';
import GameMark from '../components/layout/GameMark.vue';
const props=defineProps<{lastView:AppView}>();
defineEmits<{ 'select-view': [view: AppView] }>();
const editions={
  game:{title:'Xiangqi',size:'9 × 10',detail:'对局、复盘与残局推演'},
  westernChess:{title:'Chess',size:'8 × 8',detail:'对局、复盘与分支试走'},
  gomoku:{title:'Gomoku',size:'15 × 15',detail:'黑先，五子连线获胜'},
  go:{title:'Go',size:'9 / 13 / 19 路',detail:'提子、停一手与终局计分'},
  ultimate:{title:'Ultimate Tic-Tac-Toe',size:'3 × 3 · 9 盘',detail:'一格定去向，三盘连线获胜'},
  reversi:{title:'Reversi',size:'8 × 8',detail:'夹住对方棋子，翻转颜色'},
} as const;
const active=ref(gameEntries.find(e=>e.view===props.lastView)?.view ?? 'game');
const activeLabel=computed(()=>gameEntries.find(e=>e.view===active.value)?.name);
function cycle(event: KeyboardEvent) {
  if (!(event.currentTarget instanceof HTMLElement)) return;
  const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
  const index = buttons.findIndex(b=>b===event.target);
  if(index<0) return;
  const delta=event.key==='ArrowDown'?1:event.key==='ArrowUp'?-1:0;
  if(!delta)return;
  event.preventDefault();
  buttons[(index+delta+buttons.length)%buttons.length]?.focus();
}
</script>
<style scoped>
.lobby{flex:1;min-width:0;overflow:auto;display:grid;background:var(--paper)}
.gallery{margin:auto;width:min(1150px,100%);padding:clamp(20px,5vh,66px) clamp(20px,5vw,72px);box-sizing:border-box;display:grid;grid-template-columns:minmax(270px,.73fr) minmax(0,1.27fr);align-items:stretch;gap:clamp(26px,6vw,95px)}
.shelf{display:grid;align-content:center;gap:24px;padding:18px 0}
h1,h2{margin:0;letter-spacing:-.04em}
h1{font:680 clamp(29px,3.1vw,42px)/1.23 var(--ui-font);padding-left:14px}
.rooms{display:grid;gap:5px}
.room{border:1px solid transparent;cursor:pointer;min-width:0;min-height:74px;border-radius:15px;display:flex;align-items:center;gap:18px;padding:11px 15px;background:transparent;color:var(--paper-ink);text-align:left;transition:background .18s,color .18s,box-shadow .18s}
.room[aria-current=true]{background:var(--paper-surface);border-color:#d7dcd3;box-shadow:0 3px 12px #1a332209;color:var(--paper-accent)}
.room svg:first-child{width:29px;height:29px;--mark-base:var(--paper);flex:none}
.room[aria-current=true] svg:first-child{--mark-base:var(--paper-surface)}
.room svg:last-child{display:none}
.room[aria-current=true] svg:last-child{display:block}
.room[aria-current=true] .shortcut{display:none}
.label{display:grid;gap:3px;flex:1}
.label strong{font-size:17px;font-weight:620}
.label span,.shortcut{font-size:12px;color:var(--paper-muted)}
.shortcut{font-variant-numeric:tabular-nums}
.exhibit{--bg:#1e483d;position:relative;isolation:isolate;overflow:hidden;display:grid;grid-template-rows:auto minmax(0,1fr) auto;min-height:clamp(455px,69vh,650px);border-radius:24px;box-shadow:0 16px 42px -20px #1d392b45;transition:background-color .25s;background-color:var(--bg);color:#fdfbf4}
.exhibit[data-kind=westernChess]{--bg:#44372f}
.exhibit[data-kind=go]{--bg:#293a45}
.exhibit[data-kind=gomoku]{--bg:#524034}
.exhibit[data-kind=ultimate]{--bg:#254939}
.exhibit[data-kind=reversi]{--bg:#153b32}
.exhibit::before{content:'';position:absolute;inset:0;background:radial-gradient(ellipse at 15% 0%,#ffffff16,transparent 75%),linear-gradient(135deg,transparent 50%,#0002);z-index:-1}
.exhibit-top,.caption{display:flex;align-items:center;justify-content:space-between;gap:16px;padding:26px 30px}
.exhibit-top{color:#f5f2e4bd;font-size:12px;font-weight:620;letter-spacing:.11em}
.art{display:grid;position:relative;place-items:center;width:100%;min-height:300px;perspective:940px}
.art .board-preview{width:100%;position:absolute;height:100%;transform:rotateX(12deg) rotateZ(-8deg);filter:drop-shadow(0 3px 0 #805d40) drop-shadow(0 12px 8px #0004)}
.art .board-preview :deep(.xiangqi-piece circle){filter:drop-shadow(0 .45px .18px #4d332898)}
.caption{padding-top:18px;flex-wrap:wrap}
.caption h2{font:620 26px/1.25 var(--ui-font);margin-bottom:4px}
.caption span{font-size:13px;color:#fdfbf4c7}
.enter{border:0;border-radius:12px;min-height:42px;padding:0 17px;font-size:14px;display:inline-flex;align-items:center;gap:12px;background:#fdfbf3;color:#153c31;cursor:pointer;font-weight:650}
.enter:hover{background:white;box-shadow:0 4px 14px #0002}
.enter:focus-visible{outline-color:#fff}
.float-enter-active,.float-leave-active{transition:opacity .1s,translate .13s}
.float-enter-from,.float-leave-to{opacity:0;translate:0 4px}
@media(max-width:890px){.gallery{gap:24px}.caption,.exhibit-top{padding:18px}.art{min-height:225px}.room{min-height:68px}}
@media(max-width:720px){.gallery{grid-template-columns:1fr;max-width:540px;gap:12px;margin-block:0 auto;padding:24px 14px}.shelf{padding:0;gap:17px}.exhibit{min-height:255px;grid-template-rows:1fr auto}.exhibit-top{display:none}.art{min-height:160px}.caption{padding-top:4px}.caption h2{font-size:20px}.caption span{font-size:12px}.enter{min-height:37px;padding:0 12px}.room{gap:15px;min-height:60px;padding:7px 15px;background:var(--paper-surface)}.shortcut{display:none}.room svg:last-child{display:block}.room svg:first-child{width:25px;height:25px}.label{display:flex;align-items:baseline;gap:12px}.label strong{font-size:16px}}

@media(min-width:640px) and (max-height:630px){
 .gallery{max-width:1000px;grid-template-columns:minmax(215px,.75fr) minmax(0,1.25fr);gap:22px;margin:auto;padding:12px clamp(16px,3vw,40px)}
 .shelf{gap:11px;padding:7px 0}
 .rooms{gap:3px}
 h1{font-size:25px}
 .room{min-height:clamp(53px,11vh,64px);padding:5px 13px;gap:12px}
 .label{display:grid;gap:0}.label strong{font-size:15px}
 .exhibit{min-height:unset;grid-template-rows:minmax(0,1fr) auto}
 .exhibit-top{display:none}.art{min-height:0}.caption{padding:6px 16px 14px}.caption h2{font-size:20px}.caption span{font-size:12px}
 .enter{min-height:35px;padding:0 10px}
}
@media(min-width:721px) and (max-height:760px){.gallery{padding-block:17px}.room{min-height:61px;padding-block:6px}.shelf{gap:15px;padding-block:5px}}
@media(min-width:640px) and (max-height:560px){.room{min-height:42px;padding-block:3px}.shelf{gap:6px}.room .label span{display:none}}
@media(max-width:440px){.room .label span{font-size:11px}.room{gap:10px;padding-inline:10px}.room .label{gap:6px}}
</style>
