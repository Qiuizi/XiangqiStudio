<template>
  <section class="reversi-view">
    <div class="reversi-shell">
      <header class="heading">
        <h1>黑白棋</h1>
        <div class="game-modes" aria-label="对弈方式">
          <button type="button" :aria-pressed="mode==='local'" @click="mode='local'">双人</button>
          <button type="button" :aria-pressed="mode==='computer'" @click="mode='computer'">人机</button>
        </div>
      </header>

      <div class="workspace">
        <div class="position">
          <div class="board" role="group" aria-label="黑白棋棋盘">
            <div class="coordinates files" aria-hidden="true">
              <span v-for="file in files" :key="file">{{ file }}</span>
            </div>
            <div class="coordinates ranks" aria-hidden="true"><span v-for="rank in 8" :key="rank">{{ rank }}</span></div>
            <div class="squares">
              <button v-for="(piece,i) in active.board" :key="i" type="button" class="square"
                :class="{legal:canPlace&&legal.has(i), last:active.move?.index===i, suggest:showHint&&sample?.move===i}"
                :aria-label="coordinateLabel(i,piece)"
                :aria-disabled="!canPlace||!legal.has(i)"
                :tabindex="focusIndex===i?0:-1"
                :data-square="reversiCoordinate(i)"
                @click="humanPlace(i)" @focus="focusIndex=i" @keydown="navigateBoard($event,i)">
                <span v-if="piece" :key="piece" class="disc" :class="[piece,{flip:active.move?.flips.includes(i)}]" aria-hidden="true"/>
                <span v-else-if="canPlace&&legal.has(i)" class="legal-dot" aria-hidden="true"/>
              </button>
            </div>
          </div>
          <div class="board-actions">
            <button type="button" :disabled="total===0" @click="undo"><Undo2 :size="15" /> 悔棋</button>
            <button type="button" @click="reset"><RotateCcw :size="15" /> 重新开局</button>
          </div>
        </div>

        <aside class="analysis">
          <div class="score-panel" aria-label="棋子数">
            <div class="player" :class="{active:!active.finished&&active.turn==='black'}">
              <span class="player-disc black" aria-hidden="true"></span><span>黑方</span><strong>{{ counts.black }}</strong>
            </div>
            <div class="player" :class="{active:!active.finished&&active.turn==='white'}">
              <span class="player-disc white" aria-hidden="true"></span><span>白方</span><strong>{{ counts.white }}</strong>
            </div>
          </div>
          <p class="game-status" role="status">{{ status }}</p>
          <PositionTrend :points="trendPoints" :step="shownStep" :total="total" :min="-Math.max(16,range)" :max="Math.max(16,range)"
            :top-label="source==='egaroucid'?'黑优（子）':'黑优'" :bottom-label="source==='egaroucid'?'白优（子）':'白优'"
            :empty="trendEmpty" live :pending="enabled&&sample===undefined&&!problem" @select="preview">
            <button v-if="previewStep!==null" class="return-now" type="button" @click="unbindPreview">返回当前对局</button>
          </PositionTrend>
          <div class="analysis-actions">
            <button type="button" :disabled="!enabled||active.finished" @click="manualAnalysis">
              <ScanLine :size="16" /> {{ manualStep===shownStep&&runningStep===shownStep?'分析中':'分析局面' }}
            </button>
            <button type="button" :disabled="sample?.move==null||active.finished" :aria-pressed="showHint" @click="showHint=!showHint">
              <Lightbulb :size="16" /> {{ showHint?'隐藏提示':'AI 提示' }}
            </button>
          </div>
          <p v-if="problem" class="analysis-error" role="status">{{ problem }}</p>
          <details v-if="desktop" class="engine" :open="source==='egaroucid'&&!nativePath">
            <summary>引擎 <span>{{ engineLabel }}</span></summary>
            <div class="engine-fields">
              <label v-if="desktop">引擎来源<select v-model="source" aria-label="黑白棋引擎来源">
                <option value="egaroucid">Egaroucid（本机）</option><option value="browser">内置搜索</option>
              </select></label>
              <template v-if="desktop&&source==='egaroucid'">
                <label>Egaroucid 程序路径<input v-model.trim.lazy="nativePath" aria-label="Egaroucid 程序路径" autocomplete="off" spellcheck="false"
                  placeholder="Egaroucid_for_Console.exe" /></label>
                <label>搜索级别<input v-model.number.lazy="level" type="number" min="1" max="60" aria-label="Egaroucid 搜索级别"></label>
              </template>
            </div>
          </details>
          <p v-else class="engine web-source">引擎 <span>{{ engineLabel }}</span></p>
        </aside>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { Lightbulb, RotateCcw, ScanLine, Undo2 } from 'lucide-vue-next';
import PositionTrend from '../components/chess/PositionTrend.vue';
import { countReversi, createReversi, placeReversi, reversiCoordinate, reversiMoves, type ReversiCell, type ReversiState } from '../core/reversi';
import { runBrowserReversiAnalysis } from '../core/reversiBrowser';
import { EGAROUCID_PATH_STORAGE_KEY, runNativeReversiAnalysis } from '../core/reversiEngine';
import type { ReversiSearchResult } from '../core/reversiSearch';
import { sound } from '../core/sound';

const desktop=isTauri();
type Source='browser'|'egaroucid';
function stored(key:string){try{return localStorage.getItem(key)??'';}catch{return '';}}
function save(key:string,val:string){try{localStorage.setItem(key,val);}catch{}}
const source=ref<Source>(desktop&&stored('cel-reversi-source')!=='browser'?'egaroucid':'browser');
const nativePath=ref(desktop?stored(EGAROUCID_PATH_STORAGE_KEY):'');
const level=ref(Number(stored('cel-reversi-level'))||21);
const engineLabel=computed(()=>source.value==='egaroucid'?'Egaroucid':desktop?'内置搜索':'浏览器内置搜索');
const enabled=computed(()=>source.value==='browser'||(desktop&&nativePath.value.length>0));
const mode=ref<'local'|'computer'>('local');
const history=shallowRef<readonly ReversiState[]>([createReversi()]);
const total=computed(()=>history.value.length-1);
const live=computed(()=>history.value[total.value]);
const previewStep=ref<number|null>(null);
const shownStep=computed(()=>previewStep.value??total.value);
const active=computed(()=>history.value[shownStep.value]??live.value);
const counts=computed(()=>countReversi(active.value.board));
const files='ABCDEFGH'.split('');
const focusIndex=ref(19);
const canPlace=computed(()=>previewStep.value===null&&!live.value.finished&&(mode.value!=='computer'||live.value.turn==='black'));
const legal=computed(()=>new Set(reversiMoves(live.value.board,live.value.turn).map(m=>m.index)));
const showHint=ref(false);
const labelColor=(side:ReversiCell)=>side==='black'?'黑方':'白方';
const status=computed(()=>{
  if(active.value.finished) return counts.value.difference===0?'和棋':(counts.value.difference>0?'黑方':'白方')+'获胜';
  if(previewStep.value!==null) return shownStep.value===0?'回看开局':`回看第 ${shownStep.value} 步`;
  if(live.value.skipped) return `${labelColor(live.value.skipped)}无棋可走，${labelColor(live.value.turn)}继续`;
  if(mode.value==='computer'&&live.value.turn==='white') return !enabled.value?'先配置 AI 引擎':problem.value?'白方 AI 未完成':'白方 AI 思考中';
  return `轮到${labelColor(live.value.turn)}`;
});
const samples=shallowRef(new Map<number,ReversiSearchResult>());
const sample=computed(()=>samples.value.get(shownStep.value));
const manualStep=ref<number|null>(null);
const runningStep=ref<number|null>(null);
const problem=ref('');
const range=computed(()=>Math.max(...[...samples.value.values()].map(e=>Math.abs(e.score??0)),0));
const trendEmpty=computed(()=>!enabled.value?'配置本机引擎后自动分析':runningStep.value!==null?'分析中':'等待评估');
const trendPoints=computed(()=>[...samples.value.entries()].flatMap(([step,record])=>{
  if(record.score===null||!Number.isFinite(record.score)) return [];
  const value=record.score;
  const units=history.value[step]?.finished||source.value==='egaroucid'?' 子':'';
  const label=value>0?`黑优 +${Number(value.toFixed(1))}${units}`:value<0?`白优 +${Number(Math.abs(value).toFixed(1))}${units}`:'0';
  const note=history.value[step]?.finished?'终局实数':source.value==='egaroucid'?'Egaroucid 估计子差':'内置局势分';
  return [{step,value,label,note}];
}));

let visible=false;
let generation=0;
let request:AbortController|null=null;
const attempted=new Set<number>();
let fullSearches=new WeakSet<ReversiState>();
let queued=false;
function schedule(){
  if(queued)return;
  queued=true;
  queueMicrotask(()=>{queued=false;void pump();});
}
function stop(){
  generation++;request?.abort();request=null;runningStep.value=null;manualStep.value=null;
}
function saveResult(step:number,report:ReversiSearchResult){
  samples.value=new Map(samples.value).set(step,report);
}
async function pump(){
  if(!visible||request||!enabled.value)return;
  const end=total.value;
  const bot=mode.value==='computer'&&previewStep.value===null&&live.value.turn==='white'&&!live.value.finished;
  const forced=manualStep.value!==null;
  if(bot&&!forced) {
    const cached=samples.value.get(end)?.move;
    if(fullSearches.has(live.value)&&cached!=null&&legal.value.has(cached)) { commit(cached); return; }
  }
  const best=bot&&!forced?end:manualStep.value??(!samples.value.has(end)&&!attempted.has(end)?end:
    history.value.findIndex((_,i)=>!samples.value.has(i)&&!attempted.has(i)));
  if(best<0||best>end||(!forced&&attempted.has(best)))return;
  const snapshot=history.value[best];
  if(snapshot.finished){
    saveResult(best,{move:null,score:countReversi(snapshot.board).difference});
    manualStep.value=null;schedule();return;
  }
  const playing=bot&&!forced&&best===end;
  const controller=new AbortController();
  request=controller;runningStep.value=best;
  const ticket=generation;
  attempted.add(best);
  if(best===end||forced)problem.value='';
  try {
    const nativeLevel=Math.min(60,Math.max(1,Math.floor(Number(level.value)||21)));
    const report=source.value==='egaroucid'
      ?await runNativeReversiAnalysis(snapshot.board,snapshot.turn,nativePath.value,forced||playing?nativeLevel:Math.min(nativeLevel,12),controller.signal,forced||playing?30000:7000)
      :await runBrowserReversiAnalysis({board:snapshot.board,turn:snapshot.turn,timeMs:forced?850:playing?450:160},controller.signal);
    if(ticket!==generation||controller.signal.aborted||history.value[best]!==snapshot)return;
    if(report.move===null||!reversiMoves(snapshot.board,snapshot.turn).some(m=>m.index===report.move))throw new Error('引擎未返回合法落点。');
    saveResult(best,report);
    if(playing||forced)fullSearches.add(snapshot);
    if(playing&&mode.value==='computer'&&previewStep.value===null&&live.value===snapshot)commit(report.move);
  } catch(error){
    if(ticket===generation&&!controller.signal.aborted&&(best===total.value||forced))problem.value=error instanceof Error?error.message:String(error);
  } finally {
    if(request===controller){
      request=null;runningStep.value=null;
      if(forced&&manualStep.value===best)manualStep.value=null;
      schedule();
    }
  }
}
function commit(index:number){
  const after=placeReversi(live.value,index);
  if(!after)return;
  history.value=[...history.value,after];
  showHint.value=false;problem.value='';
  if(after.finished)saveResult(total.value,{move:null,score:countReversi(after.board).difference});
  sound.play(after.finished?'end':'move');schedule();
}
function humanPlace(index:number){if(canPlace.value&&legal.value.has(index))commit(index);}
function manualAnalysis(){
  if(!enabled.value||active.value.finished)return;
  const target=shownStep.value;
  if(request){ if(runningStep.value!==null)attempted.delete(runningStep.value); stop();}
  attempted.delete(target); manualStep.value=target; schedule();
}
function preview(step:number){
  if(step<0||step>total.value)return;
  previewStep.value=step===total.value?null:step;showHint.value=false;
  if(previewStep.value===null)resumeLive();
}
function resumeLive(){
  if(mode.value==='computer'&&live.value.turn==='white'&&!fullSearches.has(live.value))attempted.delete(total.value);
  schedule();
}
function unbindPreview(){previewStep.value=null;showHint.value=false;resumeLive();}
function undo(){
  if(total.value===0)return;
  if(runningStep.value!==null)attempted.delete(runningStep.value);
  stop();
  let next=total.value-1;
  if(mode.value==='computer')while(next>0&&history.value[next].turn==='white')next--;
  history.value=history.value.slice(0,next+1);
  samples.value=new Map([...samples.value].filter(([step])=>step<=next));
  for(const step of attempted)if(step>next)attempted.delete(step);
  previewStep.value=null; showHint.value=false; problem.value='';
  sound.play('undo');schedule();
}
function reset(){
  stop();
  history.value=[createReversi()];samples.value=new Map();attempted.clear();
  focusIndex.value=19;previewStep.value=null;showHint.value=false;problem.value='';
  sound.play('begin');schedule();
}
function coordinateLabel(index:number,piece:ReversiCell){
  return `${reversiCoordinate(index)} ${piece?labelColor(piece):canPlace.value&&legal.value.has(index)?'可落子':'空位'}`;
}
function navigateBoard(e:KeyboardEvent,index:number){
  let next=index;
  if(e.key==='ArrowLeft')next=index%8>0?index-1:index;
  else if(e.key==='ArrowRight')next=index%8<7?index+1:index;
  else if(e.key==='ArrowUp')next=Math.max(index%8,index-8);
  else if(e.key==='ArrowDown')next=Math.min(56+index%8,index+8);
  else if(e.key==='Home')next=index-index%8;
  else if(e.key==='End')next=index+7-index%8;
  else return;
  e.preventDefault();
  focusIndex.value=next;
  const button=e.currentTarget as HTMLButtonElement;
  (button.parentElement?.children[next] as HTMLButtonElement|undefined)?.focus();
}

watch(mode,()=>{
  if(runningStep.value!==null)attempted.delete(runningStep.value);
  stop();attempted.delete(total.value);problem.value='';schedule();
});
watch([source,nativePath,level],()=>{
  stop();attempted.clear();fullSearches=new WeakSet();samples.value=new Map();showHint.value=false;problem.value='';
  save('cel-reversi-source',source.value); if(desktop)save(EGAROUCID_PATH_STORAGE_KEY,nativePath.value);
  save('cel-reversi-level',String(level.value));schedule();
});
onActivated(()=>{visible=true;schedule();});
onDeactivated(()=>{visible=false;if(runningStep.value!==null)attempted.delete(runningStep.value);stop();});
onBeforeUnmount(()=>{visible=false;stop();});
</script>

<style scoped>
.reversi-view{flex:1;min-width:0;overflow:auto;color:var(--paper-ink)}
.reversi-shell{margin:auto;max-width:1118px;padding:32px 24px 42px}
.heading{display:flex;gap:12px;align-items:center;justify-content:space-between;margin-bottom:23px}
.heading h1{font-size:clamp(28px,3vw,42px);font-weight:720;letter-spacing:-.055em;line-height:1.1;margin:0}
.workspace{display:grid;grid-template-columns:minmax(300px,1.3fr) minmax(258px,.84fr);gap:clamp(23px,5vw,64px);align-items:start}
.position{min-width:0;max-width:570px;width:100%}.analysis{display:grid;gap:10px;min-width:0}
.game-modes{display:flex;border:1px solid #d4dbcf;background:#e8ebe3;border-radius:9px;padding:3px;gap:2px}
.game-modes button{min-height:32px;padding:0 16px;border:0;border-radius:6px;background:transparent;color:var(--paper-muted);font-weight:650;cursor:pointer}
.game-modes button[aria-pressed=true]{background:#fafdF7;color:#1d3c32;box-shadow:0 1px 3px #233b2626}
.board{--rim:clamp(17px,3.4vw,29px);position:relative;display:grid;padding:var(--rim);border-radius:clamp(10px,2vw,16px);background:linear-gradient(150deg,#163d33,#0e2b25 74%);box-shadow:0 10px 25px #10221c29,inset 0 1px #ffffff32,inset 0 -2px #091b15}
.coordinates{position:absolute;display:grid;color:#d5e9dc;font-size:clamp(9px,1.3vw,12px);font-variant-numeric:tabular-nums;line-height:1;font-weight:650;pointer-events:none}
.coordinates span{display:grid;place-items:center}.files{top:0;height:var(--rim);left:var(--rim);right:var(--rim);grid-template-columns:repeat(8,1fr)}.ranks{left:0;width:var(--rim);top:var(--rim);bottom:var(--rim);grid-template-rows:repeat(8,1fr)}
.squares{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));grid-template-rows:repeat(8,minmax(0,1fr));aspect-ratio:1;isolation:isolate;overflow:hidden;border:1px solid #124534;border-radius:3px;background:radial-gradient(ellipse at 22% 0,#448570,#326a56 72%,#2a604e)}
.square{position:relative;isolation:isolate;display:grid;place-items:center;padding:0;border:0;border-bottom:1px solid #153b2d91;border-right:1px solid #153b2d91;background:transparent;min-width:0;min-height:0;touch-action:manipulation}
.square:nth-child(8n){border-right:0}.square:nth-last-child(-n+8){border-bottom:0}.square.legal{cursor:pointer}.square.legal:hover,.square.suggest{background:#e7f2d94a}
.square:focus-visible{outline:2px solid #faffd1;outline-offset:-2px;z-index:2}
.legal-dot{width:14%;aspect-ratio:1;background:#cdebd485;border-radius:50%;pointer-events:none}
.square.suggest .legal-dot{width:26%;background:#e8f4b4;box-shadow:0 0 0 3px #d2e8b159}
.disc,.player-disc{display:block;aspect-ratio:1;border-radius:50%;pointer-events:none}
.disc{width:76%;position:absolute;box-shadow:0 2px 2px #10251f80,inset 0 1px 1px #ffffff43,inset 0 -2px #00000025}
.black{background:radial-gradient(circle at 37% 27%,#506057,#1d2823 58%,#0d1712 93%);outline:1px solid #152019}
.white{background:radial-gradient(circle at 33% 25%,#fffef9,#f3f0e2 65%,#ddd9c9);outline:1px solid #bdcabe}
.square.last .disc{outline:2px solid #ecf6c0;outline-offset:2px}
.disc.flip{animation:flip-in .23s cubic-bezier(.16,.85,.3,1)}
@keyframes flip-in{0%{transform:rotateY(77deg)}100%{transform:rotateY(0)}}
.board-actions,.analysis-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.board-actions{margin-top:14px}
.board-actions button,.analysis-actions button,.return-now{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 13px;min-height:37px;background:var(--paper-surface);border:1px solid var(--paper-line);color:var(--paper-ink);border-radius:7px;font-weight:620;cursor:pointer}
.board-actions button:not(:disabled):hover,.analysis-actions button:not(:disabled):hover,.return-now:hover,.analysis-actions button[aria-pressed=true]{background:#e0eadf;color:#265244}
.board-actions button:disabled,.analysis-actions button:disabled{opacity:.48;cursor:default}.return-now{margin-top:9px;width:100%}
.score-panel{display:grid;grid-template-columns:1fr 1fr;gap:8px}.player{display:grid;grid-template-columns:auto 1fr auto;gap:7px;align-items:center;min-height:47px;padding:4px 11px;border:1px solid var(--paper-line);border-radius:9px;background:var(--paper-surface);font-size:13px}
.player.active{background:#e1eae0;border-color:#b2c6b7}.player-disc{width:13px}.player strong{font-size:21px;font-weight:725;font-variant-numeric:tabular-nums}
.game-status{color:var(--paper-muted);font-size:13px;margin:0 1px 4px}.analysis-error{color:#9c3930;font-size:13px;margin:0;overflow-wrap:anywhere}
.engine{background:var(--paper-surface);border:1px solid var(--paper-line);border-radius:8px;padding:9px 12px}
.engine summary{cursor:pointer;font-weight:650;font-size:13px;min-height:21px}.web-source{font-size:13px;font-weight:650;margin:0;min-height:21px}.engine summary span,.web-source span{float:right;font-weight:550;color:var(--paper-muted)}
.engine-fields,.engine-fields label {display:grid;gap:7px}.engine-fields:not(:empty){margin-top:12px}.engine-fields label{font-size:12px}
.engine input,.engine select{min-width:0;width:100%;box-sizing:border-box;padding:6px 9px;background:#fafbf6;color:var(--paper-ink);border:1px solid var(--paper-line);border-radius:5px;font:inherit}
@media(max-width:740px){.reversi-shell{padding:23px 16px 30px}.workspace{grid-template-columns:minmax(0,1fr);gap:20px}.position{margin-inline:auto}.heading{margin-bottom:15px}}
@media(prefers-reduced-motion:reduce){.disc.flip{animation:none}}
</style>
