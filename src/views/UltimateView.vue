<template>
  <section class="ultimate-view studio-game">
    <BoardRoom title="终极井字棋" :status="status" :step="step" :total="total" @select="preview">
      <template #tools>
        <button v-if="reviewing" type="button" class="return-live" @click="preview(total)">返回对局</button>
        <button type="button" :aria-pressed="hints.enabled" @click="hints.enabled=!hints.enabled">
          <Lightbulb :size="15"/> AI 提示
        </button>
      </template>
      <div class="ultimate-board" ref="board" role="group" aria-label="终极井字棋棋盘" :class="{free:active.forced===null}">
        <div v-for="(owner,b) in active.owners" :key="b" class="micro"
          :class="[owner,{target:active.forced===b,claimed:owner,won:active.macro?.includes(b),full:active.fill[b]===9}]"
          role="group" :aria-label="names[b]+'盘，'+(owner?owner+' 已占领':'未占领')">
          <button v-for="m in squares[b]" :key="m" :data-ultimate="m" type="button" class="tile"
            :aria-label="label(m)" :aria-disabled="!canPlay||!legal(active,m)" :tabindex="focus===m?0:-1"
            :class="[active.cells[m],{last:m===active.last,line:active.lines[b]?.includes(m%9),playable:canPlay&&legal(active,m)}]"
            @focus="focus=m" @click="place(m)" @keydown="navigate($event,m)">
            <svg v-if="active.cells[m]" class="glyph" viewBox="0 0 32 32" aria-hidden="true">
              <path v-if="active.cells[m]==='X'" d="M6 6 26 26M26 6 6 26"/><circle v-else cx="16" cy="16" r="11"/>
            </svg>
            <span v-else-if="rank.has(m)" aria-hidden="true" class="rank" :class="{first:rank.get(m)===1}">{{rank.get(m)}}</span>
            <span v-else-if="active.forced===b" aria-hidden="true" class="dot"/>
          </button>
          <span v-if="owner" class="seal" aria-hidden="true">{{owner}}</span>
        </div>
      </div>
      <template #header>
        <div class="match" role="group" aria-label="对弈方式">
          <button type="button" :aria-pressed="mode==='local'" @click="mode='local'">双人</button>
          <button type="button" :aria-pressed="mode==='computer'" @click="mode='computer'">人机</button>
        </div>
      </template>
      <template #panel>
        <div class="config" v-if="mode==='computer'">
          <select v-model="human" aria-label="你的执棋方">
            <option value="X">我执 X · 先手</option><option value="O">我执 O · 后手</option>
          </select>
          <select v-model="difficulty" aria-label="AI 难度">
            <option v-for="item in levels" :key="item.id" :value="item.id">{{item.label}}</option>
          </select>
        </div>
        <div class="players" aria-label="本局已占小盘">
          <div v-for="mark in marks" :key="mark" :class="[mark,{current:!active.result&&active.turn===mark}]">
            <b>{{mark}}</b><span>{{mode==='computer'?(human===mark?'我方':'电脑'):'已占'}}</span>
            <strong>{{count(active,mark)}}<small> 盘</small></strong>
          </div>
        </div>
        <div class="board-actions">
          <button type="button" :disabled="reviewing||undoTo===total" @click="undo"><Undo2 :size="15"/> 悔棋</button>
          <button type="button" :disabled="reviewing" @click="restart"><RotateCcw :size="15"/> 重新开局</button>
        </div>
        <div v-if="notice||problem" class="notice" role="alert">{{problem||notice}}
          <button type="button" v-if="problem" @click="retry">重试</button>
        </div>
        <details class="guide">
          <summary>怎么玩？</summary>
          <p>首步任选一格。落在小盘的右上格，对手就必须去右上盘。目标盘下满才可以自由选盘。</p>
          <p>小盘里三连就占一盘。已占的盘仍能落子，归属不再变。大盘上连成三个就赢，81 格填满仍无人获胜则和棋。</p>
          <p>A 到 I 表示从左到右、从上到下的九个小盘，1 到 9 同理表示格子。例如 E5 是中心盘的中心格。</p>
        </details>
        <PositionTrend :points="trend" :step="step" :total="total" source="已占盘差" top-label="X 多" bottom-label="O 多"
          :min="-range" :max="range" live @select="preview"/>
        <section class="engine-analysis" :aria-busy="busy">
          <div class="engine-line">
            <strong>{{desktop?'Ninefold · Rust':'浏览器搜索'}}</strong>
            <button type="button" :disabled="busy||!!active.result||bot" @click="manual=true;retry()">
              <ScanLine :size="14"/> {{busy?'分析中':'分析局面'}}
            </button>
          </div>
          <template v-if="visibleReport">
            <p>{{visibleReport.depth}} 层 · {{visibleReport.nodes.toLocaleString()}} 节点 · {{visibleReport.elapsedMs}} ms</p>
            <ol class="candidates">
              <li v-for="(candidate,i) in visibleReport.candidates" :key="candidate.square">
                <b>{{i+1}}</b><span>{{pointName(candidate.square)}}</span><strong>{{displayScore(candidate.score*(active.turn==='X'?1:-1))}}</strong>
              </li>
            </ol>
          </template>
        </section>
        <details class="scores">
          <summary>累计比分 <span>X {{scores.X}} · O {{scores.O}} · 和 {{scores.draw}}</span></summary>
          <button type="button" @click="clearScores">清空累计比分</button>
        </details>
        <section class="studio-record">
          <h2>棋谱 <small>{{total}} 步</small></h2>
          <div class="record-tools">
            <button type="button" @click="picker?.click()">导入棋谱</button>
            <input ref="picker" type="file" hidden accept="application/json,.json" @change="importFile"/>
            <button type="button" :disabled="!total" @click="exportFile">导出 JSON</button>
          </div>
          <div class="disc-moves">
            <button v-for="(p,i) in history.slice(1)" :key="i" type="button" :aria-current="step===i+1?'step':undefined"
              :title="pointName(p.last!)" :aria-label="'回看第 '+(i+1)+' 步，'+pointName(p.last!)" @click="preview(i+1)">
              <span>{{i+1}}.</span> {{i%2?'O':'X'}} {{pointCode(p.last!)}}
            </button>
          </div>
        </section>
      </template>
    </BoardRoom>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, watch, onActivated, onDeactivated, onBeforeUnmount, nextTick } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { Lightbulb, RotateCcw, ScanLine, Undo2 } from 'lucide-vue-next';
import BoardRoom from '../components/layout/BoardRoom.vue';
import PositionTrend from '../components/chess/PositionTrend.vue';
import { useAiHintsStore } from '../stores/aiHintsStore';
import { sound } from '../core/sound';
import { analyze } from '../core/ultimate/search';
import { difficulty, levels } from '../core/ultimate/preferences';
import {
  available, decodeRecord, displayScore, globalStep, historyFrom, initial, legal, movesOf, names, play, pointCode, pointName,
  recordVersion, scoresOf, undoStep, zero, type Mark, type MatchMode, type Outcome, type Position, type Report,
} from '../core/ultimate/rules';

const desktop=isTauri(), hints=useAiHintsStore(), marks=['X','O'] as const;
const squares=Array.from({length:9},(_,b)=>Array.from({length:9},(_,i)=>b*9+i));
const stateKey='cel.ultimate.match.v1';
function restore(){
  const blank={history:[initial()],scores:zero(),scored:null as Outcome|null};
  try{
    const data=JSON.parse(localStorage.getItem(stateKey)??'null');
    if(data?.format!==recordVersion)return blank;
    const history=historyFrom(data.moves);
    const result=history[history.length-1].result;
    return {history,scores:scoresOf(data.scores),scored:result&&data.scored===result?result:null};
  }catch{return blank}
}
const saved=restore();
const history=shallowRef<Position[]>(saved.history);
const scores=ref(saved.scores);
let scored=saved.scored;
const notice=ref(''),problem=ref('');
function persist(){
  try{
    localStorage.setItem(stateKey,JSON.stringify({format:recordVersion,moves:movesOf(history.value),scores:scores.value,scored}));
  }catch{notice.value='本机存储不可用，请导出棋谱留存。'}
}
const total=computed(()=>history.value.length-1);
const cursor=ref<number|null>(null);
const step=computed(()=>cursor.value??total.value);
const reviewing=computed(()=>cursor.value!==null);
const active=computed(()=>history.value[step.value]);
const mode=ref<MatchMode>('local'), human=ref<Mark>('X');
const undoTo=computed(()=>undoStep(history.value,mode.value,human.value));
const bot=computed(()=>!reviewing.value&&!active.value.result&&mode.value==='computer'&&active.value.turn!==human.value);
const canPlay=computed(()=>!reviewing.value&&!bot.value&&!active.value.result);
const count=(pos:Position,mark:Mark)=>pos.owners.filter(v=>v===mark).length;
const trend=computed(()=>history.value.map((p,i)=>{
  const value=count(p,'X')-count(p,'O');
  return {step:i,value,label:p.result?(p.result==='draw'?'和棋':p.result+' 获胜'):value===0?'盘数相同':(value>0?'X':'O')+' 多 '+Math.abs(value)+' 盘',note:'已占盘数之差，非胜率'};
}));
const range=computed(()=>Math.max(2,...trend.value.map(t=>Math.abs(t.value))));
const status=computed(()=>{
  const p=active.value;
  if(p.result)return p.result==='draw'?'和棋':p.result+' 三盘连线获胜';
  if(bot.value)return p.turn+(problem.value?' · AI 未完成':' · AI 思考中');
  return p.turn+' · '+(p.forced===null?'自由选盘':'请下在'+names[p.forced]+'盘');
});
const board=ref<HTMLElement>(),picker=ref<HTMLInputElement>();
const focus=ref(available(active.value)[0]??40);
function navigate(event:KeyboardEvent,m:number){
  const change:Record<string,[number,number]>={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]};
  if(!change[event.key]||event.altKey||event.ctrlKey||event.metaKey)return;
  event.preventDefault();
  focus.value=globalStep(m,...change[event.key]);
  jump();
}
function jump(){void nextTick(()=>board.value?.querySelector<HTMLButtonElement>('[data-ultimate="'+focus.value+'"]')?.focus({preventScroll:true}))}
function label(m:number){
  return [pointName(m),active.value.cells[m]||'空',rank.value.has(m)?'候选 '+rank.value.get(m):'',
    active.value.last===m?'上一步':'',canPlay.value&&legal(active.value,m)?'可落子':''].filter(Boolean).join('，');
}
function commit(m:number){
  const next=play(active.value,m);
  if(!next||reviewing.value)return;
  const claimed=next.owners[Math.floor(m/9)]!==active.value.owners[Math.floor(m/9)];
  history.value=[...history.value,next];
  if(next.result){
    scored=next.result;scores.value[next.result]++;
  }
  sound.play(next.result?'end':claimed?'eat':'move');
  persist();
}
function place(m:number){
  if(!canPlay.value)return;
  if(!legal(active.value,m)){notice.value=active.value.cells[m]?'这里已有棋子。':status.value;return}
  commit(m);
}
function preview(n:number){cursor.value=n===total.value?null:n}
function restart(){
  history.value=[initial()];scored=null;cursor.value=null;sound.play('begin');persist();
}
function undo(){
  if(reviewing.value||undoTo.value===total.value)return;
  if(scored){scores.value[scored]=Math.max(0,scores.value[scored]-1);scored=null}
  history.value=history.value.slice(0,undoTo.value+1);
  sound.play('undo');persist();
}
function clearScores(){scores.value=zero();scored=null;persist()}
function exportFile(){
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:recordVersion,moves:movesOf(history.value)})],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='CEL-Ultimate-'+Date.now()+'.json';a.click();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
async function importFile(){
  const file=picker.value?.files?.[0];
  if(!file||!picker.value)return;
  picker.value.value='';
  try{
    if(file.size>32000)throw Error('棋谱太大。');
    const decoded=decodeRecord(await file.text());
    cursor.value=null;mode.value='local';scored=null;history.value=decoded;persist();
  }catch(e){notice.value=e instanceof Error?e.message:'无法读取棋谱。'}
}

const mounted=ref(false),busy=ref(false),manual=ref(false),refresh=ref(0);
const report=shallowRef<Report|null>(null);
const visibleReport=computed(()=>!bot.value&&(hints.enabled||manual.value)?report.value:null);
const rank=computed(()=>new Map((visibleReport.value?.candidates??[]).map((v,i)=>[v.square,i+1])));
let controller:AbortController|undefined;
function stop(){controller?.abort();controller=undefined;busy.value=false;report.value=null}
function retry(){refresh.value++}
watch(active,p=>{
  notice.value='';manual.value=false;stop();
  const next=available(p);
  if(!legal(p,focus.value))focus.value=next.find(m=>m%9===4)??next[0]??p.last??40;
  if(board.value?.contains(document.activeElement)&&board.value.querySelector(':focus-visible'))jump();
},{flush:'sync'});
watch([active,mode,human,difficulty,()=>hints.enabled,mounted,reviewing,refresh],async()=>{
  stop();problem.value='';
  const snapshot=active.value;
  const playing=bot.value;
  if(!mounted.value||snapshot.result||(!playing&&!manual.value&&!hints.enabled))return;
  busy.value=true;
  const request=new AbortController();controller=request;
  const ms=levels.find(l=>l.id===difficulty.value)!.ms;
  try{
    const result=await analyze(movesOf(history.value.slice(0,step.value+1)),ms,playing?1:4,request.signal);
    if(request!==controller||snapshot!==active.value||!mounted.value)return;
    if(playing&&bot.value)commit(result.candidates[0].square);
    else if(!playing)report.value=result;
  }catch(e){
    if(request===controller&&!request.signal.aborted)problem.value=e instanceof Error?e.message:String(e);
  }finally{if(request===controller){busy.value=false;controller=undefined}}
});
watch(()=>hints.enabled,()=>{manual.value=false},{flush:'sync'});
onActivated(()=>{mounted.value=true});
onDeactivated(()=>{mounted.value=false;stop()});
onBeforeUnmount(stop);
</script>
<style scoped>
.ultimate-board{aspect-ratio:1;display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);gap:1.3%;padding:1.65%;box-sizing:border-box;background:#d6d8c9;border:1px solid #afb7a8;border-radius:3.6%;box-shadow:0 8px 28px #102e2417;container-type:inline-size}
.micro{position:relative;display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:3%;border-radius:8%;background:#efefe6;box-shadow:0 1px 1px #18372d14;transition:background-color .18s,box-shadow .18s}
.free .micro:not(.full){background:#fcfbf5}
.micro.target{background:#f8fff8;box-shadow:inset 0 0 0 max(2px,.5cqw) #246f56,0 0 0 .25cqw #fff}
.micro.full{opacity:.7}.micro.claimed.X{background:#d8eddf}.micro.claimed.O{background:#f6e1d5}
.micro.won{box-shadow:inset 0 0 0 max(2px,.5cqw) currentColor}
.X{color:#195e4d;--mark:#195e4d}.O{color:#b14829;--mark:#b14829}
.tile{border:0;margin:0;padding:0;display:grid;place-items:center;position:relative;min-width:0;min-height:0;background:transparent;cursor:default}
.tile:not(:nth-child(3n)){border-right:1px solid #41594638}.tile:nth-child(-n+6){border-bottom:1px solid #41594638}
.tile.playable{cursor:pointer}
.tile.playable:hover{background:#23604419}
.tile:focus-visible{outline-offset:-3px;border-radius:16%;z-index:2}
.tile.last::after{content:'';width:12%;height:12%;background:currentColor;border-radius:50%;position:absolute;bottom:6%;right:6%}
.glyph{display:block;width:68%;height:68%;fill:none;stroke:currentColor;stroke-width:3.4;stroke-linecap:round;position:absolute}
.tile.last .glyph{animation:drop .19s ease-out}
.tile.line .glyph{stroke-width:4.25}
.tile.line{background:color-mix(in srgb,var(--mark) 9%,transparent)}
.seal{position:absolute;display:grid;place-items:center;right:-.4cqw;top:-.4cqw;width:3.9cqw;aspect-ratio:1;font-size:2.65cqw;color:white;border:1px solid #fffffff0;border-radius:50%;font-weight:700;background:var(--mark);pointer-events:none}
.dot{width:12%;height:12%;border-radius:50%;background:#5d9078}
.rank{display:grid;place-items:center;position:absolute;width:62%;aspect-ratio:1;font-size:3.3cqw;font-weight:700;color:#205441;border-radius:50%;background:#dfecdb;box-shadow:inset 0 0 0 1px #52866c}
.rank.first{background:#195945;color:#fff}
.match{display:flex;background:var(--paper);border-radius:10px;padding:3px}
.match button,.board-actions button,.engine-line button,.record-tools button,.scores button,.notice button{display:inline-flex;align-items:center;justify-content:center;gap:6px;font:560 13px var(--ui-font);border-radius:8px;color:var(--paper-ink);background:#f3f5f0;border:1px solid var(--paper-line);padding:6px 10px;cursor:pointer}
.match button{background:none;border:0;color:var(--paper-muted)}
.match button[aria-pressed=true]{background:white;box-shadow:0 1px 4px #12312315;color:var(--paper-accent)}
button:disabled{opacity:.5;cursor:default}
.players,.config{display:grid;grid-template-columns:1fr 1fr;gap:7px}
.players>div{display:flex;align-items:center;gap:6px;min-width:0;border-radius:10px;background:#f5f6f2;padding:9px;border:1px solid transparent}
.players .current{border-color:var(--mark);background:color-mix(in srgb,var(--mark) 6%,white)}
.players strong{margin-left:auto;white-space:nowrap;font-size:17px}.players b{font-size:19px}
.players span,small,.engine-analysis p{color:var(--paper-muted);font-size:12px;font-weight:500}
.guide,.scores,.notice,.engine-line,.candidates{font-size:13px;line-height:1.65}
summary{cursor:pointer;font-weight:600}.scores span{float:right;font-weight:500}
.guide p,.engine-analysis p,.scores button{margin:7px 0 0}.guide p{color:var(--paper-muted)}
.notice{color:#9e3c21}
.engine-line,.candidates li,.record-tools{display:flex;align-items:center;gap:6px}
.engine-line,.candidates li{justify-content:space-between}
.candidates{list-style:none;padding:0;margin:8px 0 0;font-size:12px}
.candidates li{padding-block:3px;flex-wrap:wrap}
.candidates b{display:grid;place-items:center;background:var(--paper-wash);border-radius:50%;width:21px;color:var(--paper-accent)}
.candidates span{flex:1}.candidates strong{font-variant-numeric:tabular-nums}
.record-tools{margin-bottom:8px}
@keyframes drop{from{opacity:.2;transform:scale(.64)}to{opacity:1;transform:scale(1)}}
@media(max-width:900px){.match button{padding-inline:8px}.players>div{padding:6px}.players span{font-size:11px}}
</style>
