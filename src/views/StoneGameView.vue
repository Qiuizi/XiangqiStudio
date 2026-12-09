<template>
  <section class="stone-view">
    <div class="folio">
      <div class="board-leaf">
        <div class="above"><span>{{ isGo ? `${size} 路` : '15 路自由规则' }}</span><span>第 {{ records.length + (state.winner === null ? 1 : 0) }} 手</span></div>
        <div class="board" :style="{'--size':size}" :aria-label="`${title}棋盘`" role="group">
          <svg :viewBox="`0 0 ${size} ${size}`" aria-hidden="true">
            <path :d="lines" fill="none" stroke="#674725" stroke-width="1" vector-effect="non-scaling-stroke"/>
            <circle v-for="p in stars" :key="`${p.x},${p.y}`" :cx="p.x+.5" :cy="p.y+.5" r=".088" fill="#674725"/>
          </svg>
          <div class="points" @keydown="navigate">
            <button v-for="p in points" :key="p.index" type="button" class="point"
              :class="{empty:!p.color, winning: winning.has(p.index), latest:state.lastMove?.x===p.x && state.lastMove?.y===p.y}"
              :data-point="`${p.x},${p.y}`" :tabindex="focusIndex===p.index ? 0 : -1"
              :aria-label="`${labelPoint(p.x,p.y)} ${p.color ? p.color===1 ? '黑子' : '白子' : '空点'}${dead.has(p.index) ? '，死子' : ''}`"
              :aria-disabled="!canPress(p.color)" @focus="focusIndex=p.index" @click="onPoint(p.x,p.y)">
              <span v-if="p.color" class="stone" :class="[p.color===1 ? 'black' : 'white', {dead: dead.has(p.index)}]"></span>
            </button>
          </div>
        </div>
        <div class="actions">
          <button type="button" :disabled="!records.length" @click="undo">悔棋</button>
          <button v-if="isGo" type="button" :disabled="!canPlay" @click="playPass">停一手</button>
          <button type="button" @click="startOver">新局</button>
        </div>
      </div>

      <aside class="notes">
        <header class="hero"><p class="eyebrow">宣纸棋馆 / {{ isGo ? '04' : '03' }}</p><h1>{{ title }}</h1>
          <p>{{ isGo ? '黑先，白贴 7.5。连续两次停一手后，确认死子并数子。' : '黑先，无禁手，横、竖、斜连成五颗或更多即获胜。' }}</p>
        </header>
        <div class="status" role="status">
          <div class="eyebrow">{{ state.winner === null ? '当前回合' : '终局' }}</div><strong>{{ statusText }}</strong>
          <span v-if="session.kind==='go'">提子：黑 {{ session.game.captures[1] }} · 白 {{ session.game.captures[2] }}</span>
          <span v-if="notice" class="notice">{{ notice }}</span>
        </div>
        <div v-if="score" class="result">
          <strong>黑 {{ score.black }} · 白 {{ score.white }}</strong><small>面积计分，白方已计贴子</small>
          <p v-if="!scoreConfirmed">点棋盘可标记或恢复整组死子。双方核对后确认。</p>
          <button type="button" @click="scoreConfirmed=!scoreConfirmed">{{ scoreConfirmed ? '重新核对' : '确认结果' }}</button>
        </div>
        <div class="config">
          <label>对局模式<select aria-label="对局模式" v-model="mode" @change="changeMode"><option value="local">同屏双人</option><option value="bot">本地人机（执黑）</option></select></label>
          <label v-if="isGo">棋盘<select aria-label="棋盘" :value="goSize" @change="changeSize"><option :value="9">9 路</option><option :value="13">13 路</option><option :value="19">19 路</option></select></label>
        </div>
        <div class="record">
          <h2>棋谱 <small>{{ records.length }} 手</small></h2>
          <p v-if="!records.length">落子后在这里记录。</p>
          <ol v-else ref="recordList">
            <li v-for="(r,i) in records" :key="i"><span>{{ i+1 }}</span><span>{{ i%2===0?'黑':'白' }}</span><strong>{{ r }}</strong></li>
          </ol>
        </div>
      </aside>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef } from 'vue';
import { newGo, playGo, passGo, scoreGo, groupAt } from '../core/go';
import { newGomoku, playGomoku } from '../core/gomoku';
import { sound } from '../core/sound';
import type { BotReply, BotRequest, StoneSession } from '../core/stoneBot.worker';

const props=defineProps<{kind:'go'|'gomoku'}>();
const isGo=computed(()=>props.kind==='go');
const title=computed(()=>isGo.value?'围棋':'五子棋');
const goSize=ref<9|13|19>(9);
const makeSession=():StoneSession=>props.kind==='go'?{kind:'go',game:newGo(goSize.value)}:{kind:'gomoku',game:newGomoku()};
const session=shallowRef<StoneSession>(makeSession());
const state=computed(()=>session.value.game);
const size=computed(()=>state.value.grid.length);
const history=shallowRef<{session:StoneSession;notation:string}[]>([]);
const records=computed(()=>history.value.map(r=>r.notation));
const mode=ref<'local'|'bot'>('local');
const focusIndex=ref(Math.floor(size.value*size.value/2));
const dead=shallowRef(new Set<number>());
const scoreConfirmed=ref(false);
const notice=ref('');
const busy=ref(false);
const recordList=ref<HTMLOListElement>();
let worker:Worker|null=null, id=0, active=true;
const canPlay=computed(()=>state.value.winner===null && !busy.value && (mode.value==='local'||state.value.turn===1));
const score=computed(()=>{
  const s=session.value;
  if(s.kind!=='go'||!s.game.score)return null;
  if(!dead.value.size)return s.game.score;
  const grid=s.game.grid.map((row,y)=>row.map((stone,x)=>dead.value.has(y*size.value+x)?0:stone));
  return scoreGo(grid,s.game.score.komi);
});
const statusText=computed(()=>{
  if(score.value){
    if(!scoreConfirmed.value)return '核对死子';
    return score.value.black===score.value.white?'和棋':(score.value.black>score.value.white?'黑方':'白方')+'获胜';
  }
  if(state.value.winner!==null)return state.value.winner===0?'和棋':(state.value.winner===1?'黑方':'白方')+'获胜';
  if(busy.value)return '电脑正在思考';
  return state.value.turn===1?'黑方落子':'白方落子';
});
const winning=computed(()=>new Set(session.value.kind==='gomoku'?session.value.game.winningLine.map(p=>p.y*size.value+p.x):[]));
const points=computed(()=>state.value.grid.flatMap((row,y)=>row.map((color,x)=>({color,x,y,index:y*size.value+x}))));
const lines=computed(()=>Array.from({length:size.value},(_,i)=>`M.5 ${i+.5}H${size.value-.5}M${i+.5} .5V${size.value-.5}`).join(' '));
const stars=computed(()=>{
  const s=size.value,mid=(s-1)/2,e=s===9?2:3;
  if(!isGo.value)return [ {x:mid,y:mid}, ...[3,11].flatMap(y=>[3,11].map(x=>({x,y}))) ];
  const xy=[e,mid,s-1-e];
  return s===9||s===13?[{x:mid,y:mid}, ...[xy[0],xy[2]].flatMap(y=>[xy[0],xy[2]].map(x=>({x,y})))]:xy.flatMap(y=>xy.map(x=>({x,y})));
});
function labelPoint(x:number,y:number){return 'ABCDEFGHJKLMNOPQRST'[x]+(size.value-y);}
function canPress(color:number){return !!(score.value&&!scoreConfirmed.value&&color)||(!color&&canPlay.value);}
function commit(next:StoneSession,notation:string,sfx:string){
  history.value=[...history.value,{session:session.value,notation}];
  session.value=next;notice.value='';
  sound.play(sfx);
  void nextTick(()=>{if(recordList.value) recordList.value.scrollTop=recordList.value.scrollHeight;});
}
function place(x:number,y:number):boolean{
  const s=session.value;
  if(s.kind==='go'){
    const next=playGo(s.game,x,y);
    if(!next)return false;
    commit({kind:'go',game:next},labelPoint(x,y),next.captures[s.game.turn]>s.game.captures[s.game.turn]?'eat':'move');
  }else {
    const next=playGomoku(s.game,x,y);
    if(!next)return false;
    commit({kind:'gomoku',game:next},labelPoint(x,y),next.winner===null?'move':'end');
  }
  return true;
}
function onPoint(x:number,y:number){
  const s=session.value;
  if(s.kind==='go'&&score.value&&!scoreConfirmed.value){
    const group=groupAt(s.game.grid,x,y);
    if(!group.length)return;
    const next=new Set(dead.value),remove=next.has(y*size.value+x);
    for(const p of group){const n=p.y*size.value+p.x; if(remove)next.delete(n);else next.add(n);}
    dead.value=next;return;
  }
  if(!canPlay.value||state.value.grid[y][x])return;
  if(place(x,y))requestBot();
  else notice.value='这里不能落子：请检查自杀或全局同形。';
}
function pass(){
  const s=session.value;
  if(s.kind!=='go')return;
  const next=passGo(s.game);
  if(next)commit({kind:'go',game:next},'停一手',next.winner===null?'move':'end');
}
function playPass(){if(canPlay.value){pass();requestBot();}}
function cancelBot(){ id++;worker?.terminate();worker=null;busy.value=false; }
function requestBot(){
  if(!active||busy.value||mode.value!=='bot'||state.value.turn!==2||state.value.winner!==null)return;
  const requestId=++id;
  busy.value=true;
  const fail=()=>{if(requestId!==id)return;cancelBot();mode.value='local';notice.value='电脑未能走棋，已切回同屏对弈。';};
  try {
    worker??=new Worker(new URL('../core/stoneBot.worker.ts',import.meta.url),{type:'module'});
    worker.onerror=fail;
    worker.onmessage=(event:MessageEvent<BotReply>)=>{
      if(event.data.id!==id)return;
      busy.value=false;
      if(event.data.failed){fail();return;}
      if(event.data.move){if(!place(event.data.move.x,event.data.move.y))fail();}
      else if(isGo.value)pass();else fail();
    };
    worker.postMessage({id:requestId,session:session.value} satisfies BotRequest);
  } catch {fail();}
}
function undo(){
  if(!history.value.length)return;
  cancelBot();
  let n=history.value.length-1;
  if(mode.value==='bot'&&history.value[n].session.game.turn===2&&n>0)n--;
  session.value=history.value[n].session;history.value=history.value.slice(0,n);dead.value=new Set();scoreConfirmed.value=false;notice.value='';sound.play('undo');requestBot();
}
function changeSize(event:Event){
  const input=event.target as HTMLSelectElement;
  const requested=Number(input.value);
  if(requested!==9&&requested!==13&&requested!==19)return;
  if(records.value.length&&!window.confirm('更换棋盘大小会开始新局，继续吗？')){input.value=String(goSize.value);return;}
  goSize.value=requested;restart();
}
function restart(){
  cancelBot();session.value=makeSession();history.value=[];dead.value=new Set();scoreConfirmed.value=false;notice.value='';
  focusIndex.value=Math.floor(size.value*size.value/2);sound.play('begin');
}
function startOver(){if(!records.value.length||window.confirm('确定清空当前棋局，开始新局？'))restart();}
function changeMode(){cancelBot();notice.value='';requestBot();}
function navigate(e:KeyboardEvent){
  const deltas:Record<string,readonly [number,number]>={ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowRight:[1,0],ArrowDown:[0,1]};
  const delta=deltas[e.key];if(!delta)return;
  e.preventDefault();
  const n=size.value,x=Math.min(n-1,Math.max(0,focusIndex.value%n+delta[0])),y=Math.min(n-1,Math.max(0,Math.floor(focusIndex.value/n)+delta[1]));
  (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`[data-point="${x},${y}"]`)?.focus();
}
onActivated(()=>{active=true;requestBot();});
onDeactivated(()=>{active=false;cancelBot();});
onBeforeUnmount(cancelBot);
</script>
<style scoped>
.stone-view{flex:1;min-width:0;overflow:auto;color:var(--paper-ink);color-scheme:light;background:var(--paper)}
.folio{width:min(100%,1130px);box-sizing:border-box;margin:auto;display:grid;grid-template-columns:minmax(0,min(570px,max(345px,calc(100dvh - 158px)))) minmax(200px,1fr);gap:clamp(26px,6vw,76px);align-items:start;padding:clamp(20px,5vh,44px) clamp(14px,4vw,46px) 34px}
.board-leaf,.notes{min-width:0}.above{display:flex;justify-content:space-between;color:var(--paper-muted);font-size:12px;margin-bottom:7px}
.board{position:relative;width:100%;aspect-ratio:1;border:1px solid #aa7e49;border-radius:2px;background:repeating-linear-gradient(2deg,#fff2d317 0 1px,transparent 1px 17px),linear-gradient(135deg,#efd2a0,var(--paper-wood));box-shadow:0 9px 26px #76562e32;box-sizing:border-box}
.board svg,.points{position:absolute;inset:0;width:100%;height:100%}.points{display:grid;grid-template:repeat(var(--size),minmax(0,1fr))/repeat(var(--size),minmax(0,1fr))}
.point{display:grid;place-items:center;padding:0;border:0;background:none;min-width:0;min-height:0;position:relative}.point:not([aria-disabled=true]){cursor:pointer}.point:focus-visible{z-index:1;outline:2px solid #97362c;outline-offset:-2px}
.stone,.point.empty:not([aria-disabled=true]):hover::before{width:83%;aspect-ratio:1;display:block;border-radius:50%;pointer-events:none}.point.empty:not([aria-disabled=true]):hover::before{content:'';background:#4e32242b}
.stone{box-sizing:border-box;border:1px solid var(--rim);box-shadow:inset 0 1px 1px var(--shine),inset 0 -1.5px 1px var(--edge),0 2px 3px #2f1d165c}
.black{--rim:#221b17;--shine:#b9a99b67;--edge:#080604; background:radial-gradient(ellipse at 34% 23%,#7b6f61,#43382f 32%,#211a16 66%,#160f0d 90%)}
.white{--rim:#aa916c;--shine:#fff;--edge:#9c856756; background:radial-gradient(ellipse at 34% 22%,#fffef8,#f5ecd8 47%,#dbc8a5 76%,#a58c6b)}
.stone.dead{opacity:.36}
.winning .stone{outline:2px solid #9e352a;outline-offset:-1px}.latest .stone{animation:place .15s ease-out}.latest:after{content:'';position:absolute;width:17%;aspect-ratio:1;border-radius:50%;background:#d85b43;pointer-events:none}
@keyframes place{from{transform:scale(.80)}to{transform:scale(1)}}@media(prefers-reduced-motion:reduce){.latest .stone{animation:none}}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:15px}.actions button,.result button,select{border:1px solid var(--paper-line);background:#faf3e6;color:var(--paper-ink);border-radius:3px;padding:6px 12px;font:inherit}.actions button,.result button{cursor:pointer}.actions button:last-child{color:white;background:var(--paper-accent);border-color:var(--paper-accent)}button:disabled{opacity:.5;cursor:not-allowed}
.hero{padding-top:16px}.eyebrow{font:11px ui-monospace,monospace;letter-spacing:.13em;color:var(--paper-muted);margin:0}.hero h1{font:700 clamp(38px,5vw,65px)/1.14 var(--paper-serif);letter-spacing:.025em;margin:7px 0}.hero p:not(.eyebrow),.record p,.result p,.result small{color:var(--paper-muted);font-size:13px}
.status,.config,.record,.result{border-top:1px solid var(--paper-line);padding-top:13px;margin-top:14px}.status strong{display:block;font:700 23px var(--paper-serif);margin:4px 0}.status span,.config label{display:block;color:var(--paper-muted);font-size:12px}.notice{margin-top:6px;color:var(--paper-accent)!important}
.result strong,.result small{display:block}.config{display:flex;gap:8px;flex-wrap:wrap}.config label{display:grid;gap:3px}
.record h2{font:700 17px var(--paper-serif);margin:0}.record small{font:11px ui-monospace,monospace;color:var(--paper-muted)}.record ol{list-style:none;padding:0;margin:5px 0;max-height:128px;overflow:auto}.record li{display:grid;grid-template-columns:38px 40px 1fr;gap:8px;padding:3px 1px;border-bottom:1px solid var(--paper-line);font-size:13px}
@media(max-width:670px){.folio{display:flex;flex-direction:column;gap:14px}.board-leaf,.notes{width:100%}.hero{padding-top:0}.hero h1{font-size:35px}.hero p:not(.eyebrow){margin:3px 0 8px}}
</style>
