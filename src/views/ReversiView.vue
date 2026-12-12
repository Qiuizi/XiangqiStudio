<template>
  <section class="reversi-view studio-game">
    <BoardRoom title="黑白棋" :status="status" :step="shownStep" :total="total" @select="preview">
      <template #tools>
        <button v-if="previewStep!==null" type="button" class="return-live" @click="unbindPreview">返回对局</button>
        <button type="button" :disabled="!showHint&&(!enabled||active.finished)" :aria-pressed="showHint" @click="toggleHints">
          <Lightbulb :size="15"/> AI 提示
        </button>
      </template>
      <div class="board" role="group" aria-label="黑白棋棋盘">
            <div class="coordinates files" aria-hidden="true">
              <span v-for="file in files" :key="file">{{ file }}</span>
            </div>
            <div class="coordinates ranks" aria-hidden="true"><span v-for="rank in 8" :key="rank">{{ rank }}</span></div>
            <div class="squares">
              <button v-for="(piece,i) in active.board" :key="i" type="button" class="square"
                :class="{legal:canPlace&&legal.has(i), last:active.move?.index===i, suggest:hintByMove.get(i)?.rank===1}"
                :aria-label="coordinateLabel(i,piece)"
                :aria-disabled="!canPlace||!legal.has(i)"
                :tabindex="focusIndex===i?0:-1"
                :data-square="reversiCoordinate(i)"
                @click="humanPlace(i)" @focus="focusIndex=i" @keydown="navigateBoard($event,i)">
                <span v-if="piece" :key="piece" class="disc" :class="[piece,{flip:active.move?.flips.includes(i)}]" aria-hidden="true"/>
                <span v-else-if="hintByMove.has(i)" class="hint-badge" :class="{ first:hintByMove.get(i)?.rank===1 }" aria-hidden="true">{{ hintByMove.get(i)?.rank }}</span>
                <span v-else-if="canPlace&&legal.has(i)" class="legal-dot" aria-hidden="true"/>
              </button>
            </div>
          </div>
      <template #header><div class="game-modes" aria-label="对弈方式">
          <button type="button" :aria-pressed="mode==='local'" @click="mode='local'">双人</button>
          <button type="button" :aria-pressed="mode==='computer'" @click="mode='computer'">人机</button>
        </div></template>
      <template #panel>
        <p v-if="hintNotice" class="hint-notice" role="status">{{hintNotice}}</p>
        <div class="score-panel" aria-label="棋子数">
            <div class="player" :class="{active:!active.finished&&active.turn==='black'}">
              <span class="player-disc black" aria-hidden="true"></span><span>黑方</span><strong>{{ counts.black }}</strong>
            </div>
            <div class="player" :class="{active:!active.finished&&active.turn==='white'}">
              <span class="player-disc white" aria-hidden="true"></span><span>白方</span><strong>{{ counts.white }}</strong>
            </div>
          </div>
        <div class="board-actions">
          <button type="button" :disabled="total===0||previewStep!==null" @click="undo"><Undo2 :size="15"/> 悔棋</button>
          <button type="button" :disabled="previewStep!==null" @click="reset"><RotateCcw :size="15"/> 重新开局</button>
        </div>
          <PositionTrend :source="source==='egaroucid' ? 'Egaroucid' : '本地估算'" :points="trendPoints" :step="shownStep" :total="total" :min="-Math.max(16,range)" :max="Math.max(16,range)"
            :top-label="source==='egaroucid'?'黑优（子）':'黑优'" :bottom-label="source==='egaroucid'?'白优（子）':'白优'"
            :empty="trendEmpty" live :pending="enabled&&sample===undefined&&!problem" @select="preview">
          </PositionTrend>
          <div class="analysis-actions">
            <button type="button" :disabled="!enabled||active.finished" @click="manualAnalysis">
              <ScanLine :size="16" /> {{ manualStep===shownStep&&runningStep===shownStep?'分析中':'分析局面' }}
            </button>
            <button v-if="desktop&&!enabled" type="button" @click="requestEngineSettings('reversi')">设置引擎</button>
          </div>
          <p v-if="problem" class="analysis-error" role="status">{{ problem }}</p>
        <section v-if="total" class="studio-record">
          <h2>棋谱 <small>{{total}} 步</small></h2>
          <div class="disc-moves">
            <button v-for="(entry,i) in history.slice(1)" :key="i" type="button" @click="preview(i+1)"
              :aria-current="shownStep===i+1?'step':undefined" :aria-label="'回看第 '+(i+1)+' 步'">
              <span>{{i+1}}.</span> {{entry.move ? reversiCoordinate(entry.move.index) : '—'}}
            </button>
          </div>
        </section>

      </template>
    </BoardRoom>
  </section>
</template>
<script setup lang="ts">
import BoardRoom from '../components/layout/BoardRoom.vue';
import { computed, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { storeToRefs } from 'pinia';
import { useAiHintsStore } from '../stores/aiHintsStore';
import { Lightbulb, RotateCcw, ScanLine, Undo2 } from 'lucide-vue-next';
import PositionTrend from '../components/chess/PositionTrend.vue';
import { countReversi, createReversi, placeReversi, reversiCoordinate, reversiMoves, type ReversiCell, type ReversiState } from '../core/reversi';
import { runBrowserReversiAnalysis } from '../core/reversiBrowser';
import { importedBoard, reversiPositionFromImage, type ImportedBoard } from '../core/importedBoard';
import { runNativeReversiAnalysis } from '../core/reversiEngine';
import { requestEngineSettings, useReversiEngineSettings } from '../stores/gameEnginePreferences';
import type { ReversiCandidate, ReversiSearchResult } from '../core/reversiSearch';
import { sound } from '../core/sound';

const desktop=isTauri();
const { source, nativePath, level } = useReversiEngineSettings(desktop);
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
const { enabled: showHint }=storeToRefs(useAiHintsStore());
const hintReports=shallowRef(new Map<ReversiState,readonly ReversiCandidate[]>());
const hintError=shallowRef<{position:ReversiState,message:string}|null>(null);
const mayHint=computed(()=>showHint.value&&enabled.value&&!active.value.finished&&
  (previewStep.value!==null||mode.value==='local'||active.value.turn==='black'));
const hintByMove=computed(()=>new Map((mayHint.value?hintReports.value.get(active.value)??[]:[])
  .map((candidate,i)=>[candidate.move,{...candidate,rank:i+1}])));
const hintNotice=computed(()=>{
  if(!mayHint.value||hintByMove.value.size)return '';
  return hintError.value?.position===active.value?hintError.value.message:'正在计算推荐落点…';
});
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
let activeHint:ReversiState|null=null;
const attempted=new Set<number>();
let fullSearches=new WeakSet<ReversiState>();
let queued=false;
function schedule(){
  if(queued)return;
  queued=true;
  queueMicrotask(()=>{queued=false;void pump();});
}
function stop(){
  generation++;request?.abort();request=null;runningStep.value=null;manualStep.value=null;activeHint=null;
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
  const hinting=!bot&&!forced&&mayHint.value&&!hintReports.value.has(active.value)&&hintError.value?.position!==active.value;
  const best=bot&&!forced?end:hinting?shownStep.value:manualStep.value??(!samples.value.has(end)&&!attempted.has(end)?end:
    history.value.findIndex((_,i)=>!samples.value.has(i)&&!attempted.has(i)));
  if(best<0||best>end||(!forced&&!hinting&&attempted.has(best)))return;
  const snapshot=history.value[best];
  if(snapshot.finished){
    saveResult(best,{move:null,score:countReversi(snapshot.board).difference});
    manualStep.value=null;schedule();return;
  }
  const playing=bot&&!forced&&best===end;
  const controller=new AbortController();
  request=controller;runningStep.value=best;
  const ticket=generation;
  if(hinting)activeHint=snapshot;
  else attempted.add(best);
  if(!hinting&&(best===end||forced))problem.value='';
  try {
    const nativeLevel=Math.min(60,Math.max(1,Math.floor(Number(level.value)||21)));
    const report=source.value==='egaroucid'
      ?await runNativeReversiAnalysis(snapshot.board,snapshot.turn,nativePath.value,
        forced||playing||hinting?nativeLevel:Math.min(nativeLevel,12),controller.signal,
        forced||playing||hinting?30000:7000,hinting?3:1)
      :await runBrowserReversiAnalysis({board:snapshot.board,turn:snapshot.turn,
        timeMs:forced?850:playing?450:hinting?350:160,candidateCount:hinting?3:1},controller.signal);
    if(ticket!==generation||controller.signal.aborted||history.value[best]!==snapshot)return;
    const legalMoves=new Set(reversiMoves(snapshot.board,snapshot.turn).map(m=>m.index));
    if(hinting){
      if(!mayHint.value||snapshot!==active.value)return;
      const candidates=[...new Map((report.candidates??[])
        .filter(candidate=>legalMoves.has(candidate.move)&&Number.isFinite(candidate.score))
        .map(candidate=>[candidate.move,candidate])).values()].slice(0,3);
      if(!candidates.length)throw new Error('暂无可用的推荐落点。');
      hintReports.value=new Map(hintReports.value).set(snapshot,candidates);
      if(!samples.value.has(best))saveResult(best,candidates[0]);
      return;
    }
    if(report.move===null||!legalMoves.has(report.move))throw new Error('引擎未返回合法落点。');
    saveResult(best,report);
    if(playing||forced)fullSearches.add(snapshot);
    if(playing&&mode.value==='computer'&&previewStep.value===null&&live.value===snapshot)commit(report.move);
  } catch(error){
    if(ticket!==generation||controller.signal.aborted)return;
    const message=error instanceof Error?error.message:String(error);
    if(hinting)hintError.value={position:snapshot,message};
    else if(best===total.value||forced)problem.value=message;
  } finally {
    if(request===controller){
      request=null;runningStep.value=null;activeHint=null;
      if(forced&&manualStep.value===best)manualStep.value=null;
      schedule();
    }
  }
}
function commit(index:number){
  const after=placeReversi(live.value,index);
  if(!after)return;
  history.value=[...history.value,after];
  problem.value='';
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
  previewStep.value=step===total.value?null:step;
  if(previewStep.value===null)resumeLive();
}
function resumeLive(){
  if(mode.value==='computer'&&live.value.turn==='white'&&!fullSearches.has(live.value))attempted.delete(total.value);
  schedule();
}
function unbindPreview(){previewStep.value=null;resumeLive();}
function toggleHints(){showHint.value=!showHint.value;}
watch(showHint, enabled=>{
  hintError.value=null;
  if(!enabled&&activeHint)stop();
  schedule();
},{flush:'sync'});
function undo(){
  if(total.value===0)return;
  if(runningStep.value!==null)attempted.delete(runningStep.value);
  stop();
  let next=total.value-1;
  if(mode.value==='computer')while(next>0&&history.value[next].turn==='white')next--;
  history.value=history.value.slice(0,next+1);
  samples.value=new Map([...samples.value].filter(([step])=>step<=next));
  for(const step of attempted)if(step>next)attempted.delete(step);
  hintReports.value=new Map([...hintReports.value].filter(([position])=>history.value.includes(position)));
  previewStep.value=null; hintError.value=null; problem.value='';
  sound.play('undo');schedule();
}
function reset(){
  stop();
  history.value=[createReversi()];samples.value=new Map();attempted.clear();
  focusIndex.value=19;previewStep.value=null;hintReports.value=new Map();hintError.value=null;problem.value='';
  sound.play('begin');schedule();
}
function coordinateLabel(index:number,piece:ReversiCell){
  const hint=hintByMove.value.get(index);
  const base=piece?labelColor(piece):canPlace.value&&legal.value.has(index)?'可落子':'空位';
  return [reversiCoordinate(index),base,hint?'AI 第 '+hint.rank+' 选，黑方估分 '+Number(hint.score.toFixed(1)):''].filter(Boolean).join(' ');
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

watch(active,()=>{
  if(activeHint&&activeHint!==active.value)stop();
  hintError.value=null;
  schedule();
},{flush:'sync'});
watch(mode,()=>{
  if(runningStep.value!==null)attempted.delete(runningStep.value);
  stop();attempted.delete(total.value);problem.value='';schedule();
});
watch([source,nativePath,level],()=>{
  stop();attempted.clear();fullSearches=new WeakSet();samples.value=new Map();
  hintReports.value=new Map();hintError.value=null;problem.value='';schedule();
},{flush:'sync'});
function applyImportedPosition(board:ImportedBoard|null) {
  if(!visible||board?.game!=='reversi')return;
  importedBoard.value=null;
  try {
    const next=reversiPositionFromImage(board);
    stop();
    mode.value='local';
    previewStep.value=null;
    history.value=[next];
    samples.value=new Map();
    attempted.clear();
    fullSearches=new WeakSet();
    hintReports.value=new Map();
    hintError.value=null;
    problem.value='';
    focusIndex.value=reversiMoves(next.board,next.turn)[0]?.index??19;
    schedule();
  } catch(failure) {
    problem.value=failure instanceof Error?failure.message:String(failure);
  }
}
watch(importedBoard,applyImportedPosition,{immediate:true});
onActivated(()=>{visible=true;applyImportedPosition(importedBoard.value);schedule();});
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
.hint-badge{display:grid;place-items:center;pointer-events:none;aspect-ratio:1;width:55%;max-width:32px;border-radius:50%;background:#f7f4e4;color:#194e3d;box-shadow:0 1px 4px #102c2466;font-size:clamp(11px,1.6vw,15px);font-weight:750;font-variant-numeric:tabular-nums}
.hint-badge.first{background:#17654c;color:#fff9e8;outline:1.5px solid #f8edc7;outline-offset:1px}
.disc,.player-disc{display:block;aspect-ratio:1;border-radius:50%;pointer-events:none}
.disc{width:76%;position:absolute;box-shadow:0 2px 2px #10251f80,inset 0 1px 1px #ffffff43,inset 0 -2px #00000025}
.black{background:radial-gradient(circle at 37% 27%,#506057,#1d2823 58%,#0d1712 93%);outline:1px solid #152019}
.white{background:radial-gradient(circle at 33% 25%,#fffef9,#f3f0e2 65%,#ddd9c9);outline:1px solid #bdcabe}
.square.last .disc{outline:2px solid #ecf6c0;outline-offset:2px}
.disc.flip{animation:flip-in .23s cubic-bezier(.16,.85,.3,1)}
@keyframes flip-in{0%{transform:rotateY(77deg)}100%{transform:rotateY(0)}}
.board-actions,.analysis-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.board-actions{margin-top:14px}
.board-actions button,.analysis-actions button,.return-now{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:0 13px;min-height:37px;background:var(--paper-surface);border:1px solid var(--paper-line);color:var(--paper-ink);border-radius:7px;font-weight:620;cursor:pointer}
.board-actions button:not(:disabled):hover,.analysis-actions button:not(:disabled):hover,.return-now:hover,.board-actions button[aria-pressed=true]{background:#e0eadf;color:#265244}
.board-actions button:disabled,.analysis-actions button:disabled{opacity:.48;cursor:default}.return-now{margin-top:9px;width:100%}
.score-panel{display:grid;grid-template-columns:1fr 1fr;gap:8px}.player{display:grid;grid-template-columns:auto 1fr auto;gap:7px;align-items:center;min-height:47px;padding:4px 11px;border:1px solid var(--paper-line);border-radius:9px;background:var(--paper-surface);font-size:13px}
.player.active{background:#e1eae0;border-color:#b2c6b7}.player-disc{width:13px}.player strong{font-size:21px;font-weight:725;font-variant-numeric:tabular-nums}
.game-status{color:var(--paper-muted);font-size:13px;margin:0 1px 4px}.analysis-error{color:#9c3930;font-size:13px;margin:0;overflow-wrap:anywhere}
.hint-notice{margin:8px 2px 0;color:var(--paper-muted);font-size:13px}
@media(max-width:740px){.reversi-shell{padding:23px 16px 30px}.workspace{grid-template-columns:minmax(0,1fr);gap:20px}.position{margin-inline:auto}.heading{margin-bottom:15px}}
@media(prefers-reduced-motion:reduce){.disc.flip{animation:none}}
</style>
