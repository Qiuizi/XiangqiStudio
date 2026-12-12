<template>
  <section class="stone-view studio-game">
    <BoardRoom :title="title" :status="statusText" :step="viewStep" :total="records.length" @select="selectStep">
      <template #tools>
        <button v-if="reviewing" type="button" class="return-live" @click="returnLive">返回对局</button>
        <button type="button" :aria-pressed="hintsOn" :disabled="!hintsOn && visibleState.winner!==null" @click="hintsOn=!hintsOn"><HintIcon :size="15"/>AI 提示</button>
      </template>
      <div class="board" :style="{'--size':size}" :aria-label="`${title}棋盘`" role="group">
          <svg :viewBox="`0 0 ${size} ${size}`" aria-hidden="true">
            <path :d="lines" fill="none" stroke="#674725" stroke-width="1" vector-effect="non-scaling-stroke"/>
            <circle v-for="p in stars" :key="`${p.x},${p.y}`" :cx="p.x+.5" :cy="p.y+.5" r=".088" fill="#674725"/>
          </svg>
          <div class="points" @keydown="navigate">
            <button v-for="p in points" :key="p.index" type="button" class="point"
              :class="{empty:!p.color, winning: winning.has(p.index), latest:visibleState.lastMove?.x===p.x && visibleState.lastMove?.y===p.y}"
              :data-point="`${p.x},${p.y}`" :tabindex="focusIndex===p.index ? 0 : -1"
              :aria-label="`${labelPoint(p.x,p.y)} ${p.color ? p.color===1 ? '黑子' : '白子' : '空点'}${visibleDead.has(p.index) ? '，死子' : ''}${candidateRank.has(p.index) ? '，AI '+candidateRank.get(p.index)+' 选' : ''}`"
              :aria-disabled="!canPress(p.color)" @focus="focusIndex=p.index" @click="onPoint(p.x,p.y)">
              <span v-if="candidateRank.has(p.index) && !p.color" class="candidate" :class="{first: candidateRank.get(p.index)===1}" aria-hidden="true">{{ candidateRank.get(p.index) }}</span>
              <span v-if="p.color" class="stone" :class="[p.color===1 ? 'black' : 'white', {dead: visibleDead.has(p.index)}]"></span>
            </button>
          </div>
        </div>
      <template #header><span class="side-label">{{size}} × {{size}}</span></template>
      <template #panel>
        <div class="config">
          <label>对弈方式<select aria-label="对局模式" v-model="mode" :disabled="reviewing" @change="changeMode"><option value="local">同屏双人</option><option value="bot">本地人机（执黑）</option></select></label>
          <label v-if="isGo">棋盘<select aria-label="棋盘" :value="goSize" :disabled="reviewing" @change="changeSize"><option :value="9">9 路</option><option :value="13">13 路</option><option :value="19">19 路</option></select></label>
        </div>
        <div class="actions">
          <button type="button" :disabled="reviewing || !records.length" @click="undo">悔棋</button>
          <button v-if="isGo" type="button" :disabled="!canPlay" @click="playPass">停一手</button>
          <button class="new-game" type="button" :disabled="reviewing" @click="startOver">新局</button>

          <button v-if="mode==='bot' && state.turn===2 && !busy && !reviewing && state.winner===null" type="button" @click="requestBot">让电脑走棋</button>
        </div>
        <div v-if="isGo||importedSetup||notice" class="status" role="status">
          <span v-if="visibleSession.kind==='go'">{{ importedSetup ? '导入后提子' : '提子' }}：黑 {{ visibleSession.game.captures[1] }} · 白 {{ visibleSession.game.captures[2] }}</span>
          <span v-if="importedSetup" class="notice">{{ isGo ? '仅从导入局面继续，原棋谱和提子无法还原。' : '从导入局面继续，不补造棋谱。' }}{{ configuredEngine !== 'builtIn' ? ' 此局使用内置分析。' : '' }}</span>
          <span v-if="notice && !reviewing" class="notice">{{ notice }}</span>
        </div>
        <section v-if="hintsOn && (analysisBusy || visibleAnalysisRows.length || analysisMessage || !hintReady)" class="analysis-results" aria-label="分析结果" aria-live="polite">
          <h2>推荐落点</h2>
          <div v-if="!hintReady" class="hint-setup">
            <p>配置好引擎后，就能查看 AI 推荐。</p>
            <button type="button" @click="requestEngineSettings(props.kind)">打开引擎设置</button>
          </div>
          <p v-else-if="analysisBusy">正在分析当前局面…</p>
          <p v-else-if="analysisMessage">{{ analysisMessage }}</p>
          <ol v-if="visibleAnalysisRows.length">
            <li v-for="(r,i) in visibleAnalysisRows" :key="i">
              <span class="analysis-rank">{{ i+1 }} 选</span><strong>{{ r.x===null || r.y===null ? '停一手' : labelPoint(r.x,r.y) }}</strong>
              <span v-if="engine==='katago' && r.winrate!==undefined">行棋方胜率 {{ (r.winrate*100).toFixed(1) }}% · {{ r.visits }} 次访问<span v-if="r.scoreLead!==undefined"> · 预计领先 {{ r.scoreLead.toFixed(1) }} 目</span></span>
              <div v-else-if="engine==='rapfi'">
                <span v-if="r.depth!==undefined">深度 {{ r.depth }}</span>
                <span v-if="r.winrate!==undefined"> · {{ r.perspective==='black'?'黑方':'白方' }}估计胜率 {{ (r.winrate*100).toFixed(1) }}%</span>
                <span v-else-if="r.score!==undefined"> · 引擎分 {{ r.score }}</span>
                <p v-if="r.line?.length" class="candidate-line">{{ r.line.map(p=>labelPoint(p.x,p.y)).join(' · ') }}</p>
              </div>
              <span v-else-if="r.score!==undefined">启发分 {{ r.score.toFixed(1) }}</span>
            </li>
          </ol>
        </section>
        <PositionTrend :source="engineTrend ? (isGo ? 'KataGo' : 'Rapfi') : (isGo ? '提子差' : '棋形分')" class="stone-trend" :points="trendPoints" :step="viewStep" :total="records.length"
          :min="trendMin" :max="trendMax" :live="engineTrend" :pending="livePending"
          :top-label="engineTrend ? '黑 100%' : (isGo ? '黑多提' : '黑棋形')" :bottom-label="engineTrend ? '黑 0%' : (isGo ? '白多提' : '白棋形')"
          :empty="liveReady ? '等待引擎评估' : '请先在引擎设置中配置程序'" @select="selectStep">
          <div class="trend-caption">
            <label v-if="nativeTrendAvailable">指标
              <select v-model="trendMode" aria-label="走势指标">
                <option value="engine">黑方估计胜率</option>
                <option value="board">{{ isGo ? '提子差' : '棋形分' }}</option>
              </select>
            </label>
            <p v-if="!engineTrend">{{ isGo ? '提子差，不是胜率' : '棋形分，不是胜率' }}</p>
          </div>
        </PositionTrend>
        <div v-if="score && !reviewing" class="result">
          <strong>黑 {{ score.black }} · 白 {{ score.white }}</strong><small>面积计分，白方已计贴子</small>
          <p v-if="!scoreConfirmed">点棋盘可标记或恢复整组死子。双方核对后确认。</p>
          <button type="button" @click="scoreConfirmed=!scoreConfirmed">{{ scoreConfirmed ? '重新核对' : '确认结果' }}</button>
        </div>
        <div v-if="records.length" class="record">
          <h2>棋谱 <small>{{ records.length }} 手</small></h2>
          <ol ref="recordList">
            <li><button type="button" aria-label="回看开局" :aria-current="viewStep===0?'step':undefined" @click="selectStep(0)"><span>0</span><span></span><strong>开局</strong></button></li>
            <li v-for="(r,i) in records" :key="i"><button type="button" :aria-label="'回看第 '+(i+1)+' 手：'+r"
              :aria-current="viewStep===i+1?'step':undefined" @click="selectStep(i+1)"><span>{{ i+1 }}</span><span>{{ i%2===0?'黑':'白' }}</span><strong>{{ r }}</strong></button></li>
          </ol>
        </div>
      </template>
    </BoardRoom>
  </section>
</template>
<script setup lang="ts">
import BoardRoom from '../components/layout/BoardRoom.vue';
import { Lightbulb as HintIcon } from 'lucide-vue-next';
import { computed, nextTick, onActivated, onBeforeUnmount, onDeactivated, ref, shallowRef, watch } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { storeToRefs } from 'pinia';
import { useAiHintsStore } from '../stores/aiHintsStore';
import { newGo, playGo, passGo, scoreGo, groupAt } from '../core/go';
import { newGomoku, playGomoku } from '../core/gomoku';
import { goPositionFromImage, gomokuPositionFromImage, importedBoard, type ImportedBoard } from '../core/importedBoard';
import { sound } from '../core/sound';
import PositionTrend from '../components/chess/PositionTrend.vue';
import type { TrendPoint } from '../core/positionTrend';
import { blackWinratePercent, stoneBoardMargin } from '../core/stoneTrend';
import type { StoneCandidate, StoneSession } from '../core/stoneBot.worker';
import { runStoneAnalysisReport, runStoneMove, type StoneEngine } from '../core/stoneEngine';
import { requestEngineSettings, useStoneEngineSettings } from '../stores/gameEnginePreferences';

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
const reviewStep=ref<number|null>(null);
const reviewing=computed(()=>reviewStep.value!==null);
const viewStep=computed(()=>reviewStep.value??history.value.length);
const visibleSession=computed(()=>reviewStep.value===null?session.value:history.value[reviewStep.value]?.session??session.value);
const visibleState=computed(()=>visibleSession.value.game);
const mode=ref<'local'|'bot'>('local');
const focusIndex=ref(Math.floor(size.value*size.value/2));
const dead=shallowRef(new Set<number>());
const NO_DEAD:ReadonlySet<number>=new Set();
const visibleDead=computed(()=>reviewing.value?NO_DEAD:dead.value);
const scoreConfirmed=ref(false);
const notice=ref('');
const busy=ref(false);
const recordList=ref<HTMLOListElement>();
const desktop=isTauri();
const {engine: configuredEngine,files,nativeSearch}=useStoneEngineSettings(props.kind,desktop);
const importedSetup=ref(false);
// Native history-only adapters cannot represent setup stones or an explicit turn.
const engine=computed<StoneEngine>(()=>importedSetup.value?'builtIn':configuredEngine.value);
const { enabled: hintsOn }=storeToRefs(useAiHintsStore());
const analysisBusy=ref(false),analysisMessage=ref(''),analysisRows=shallowRef<StoneCandidate[]>([]);
const nativeTrendAvailable=computed(()=>engine.value==='katago'||engine.value==='rapfi');
const trendMode=ref<'engine'|'board'>(nativeTrendAvailable.value?'engine':'board');
const engineTrend=computed(()=>nativeTrendAvailable.value&&trendMode.value==='engine');
const samples=shallowRef(new Map<number,TrendPoint>());
const trendPoints=computed<TrendPoint[]>(()=>{
  if(engineTrend.value)return [...samples.value.values()];
  return [...history.value.map(r=>r.session),session.value].map((position,step)=>{
    const value=stoneBoardMargin(position),side=value>0?'黑方':'白方';
    const label=position.kind==='go'
      ? value===0?'提子数持平':side+'多提 '+Math.abs(value)+' 子'
      : value===0?'棋形分持平':side+'棋形分 +'+Math.abs(value);
    return {step,value,label};
  });
});
const trendSpan=computed(()=>trendPoints.value.reduce((n,p)=>Math.max(n,Math.abs(p.value)),3));
const trendMin=computed(()=>engineTrend.value?0:-trendSpan.value);
const trendMax=computed(()=>engineTrend.value?100:trendSpan.value);
const analysisPosition=shallowRef<StoneSession|null>(null);
const analysisSettingsKey=computed(()=>JSON.stringify([engine.value,files.value,nativeSearch.value]));
const analysisResultKey=ref('');
const visibleAnalysisRows=computed(()=>hintsOn.value&&analysisPosition.value===visibleSession.value&&
  analysisSettingsKey.value===analysisResultKey.value?analysisRows.value:[]);
const candidateRank=computed(()=>new Map(visibleAnalysisRows.value.flatMap((r,i)=>{
  return r.x!==null&&r.y!==null? [[r.y*size.value+r.x,i+1] as const]:[];
})));
let mover:AbortController|null=null, analysis:AbortController|null=null, active=true;
let hintTimer:ReturnType<typeof setTimeout>|undefined;
function clearAnalysis(){
  clearTimeout(hintTimer);analysis?.abort();analysis=null;analysisBusy.value=false;analysisRows.value=[];analysisPosition.value=null;analysisResultKey.value='';analysisMessage.value='';
}
const livePending=ref(false);
const liveReady=computed(()=>nativeTrendAvailable.value&&!!files.value.executable.trim()&&
  (engine.value!=='katago'||!!(files.value.model.trim()&&files.value.config.trim())));
const hintReady=computed(()=>!nativeTrendAvailable.value||liveReady.value);
let liveRequest:AbortController|null=null, liveTimer:ReturnType<typeof setTimeout>|undefined;
const liveAttempted=new WeakSet<StoneSession>();
function cancelLive(){
  clearTimeout(liveTimer);liveRequest?.abort();liveRequest=null;livePending.value=false;
}
function scheduleLive(){
  clearTimeout(liveTimer);
  if(!active||!liveReady.value||!engineTrend.value||busy.value||analysisBusy.value){cancelLive();return;}
  // Keep a loading native model alive across fast moves; the result is applied
  // only to its original, still-existing step, never as the newer score.
  if(liveRequest){livePending.value=!samples.value.has(history.value.length)&&state.value.winner===null;return;}
  liveTimer=setTimeout(()=>void analyzeNextStep(),70);
}
function recordStoneSample(position:StoneSession,step:number,source:StoneEngine,report:Awaited<ReturnType<typeof runStoneAnalysisReport>>){
  const lead=report.candidates[0];
  const value=source==='katago'
    ?blackWinratePercent(report.rootWinrate,position.game.turn===1?'black':'white')
    :source==='rapfi'?blackWinratePercent(lead?.winrate,lead?.perspective):null;
  if(value===null)return;
  const visits=source==='katago'?report.rootVisits:undefined;
  const note=typeof visits==='number'?visits+' 次访问':undefined;
  samples.value=new Map(samples.value).set(step,{step,value,label:'黑方 '+value.toFixed(1)+'%',note});
}
async function analyzeNextStep(){
  if(!active||!liveReady.value||!engineTrend.value||busy.value||analysisBusy.value||liveRequest)return;
  const positions=[...history.value.map(r=>r.session),session.value];
  let step=positions.length-1;
  for(;step>=0;step--){
    const at=positions[step];
    if(at.game.winner===null&&!samples.value.has(step)&&!liveAttempted.has(at))break;
  }
  if(step<0)return;
  const at=positions[step],source=engine.value,req=new AbortController();
  liveRequest=req;livePending.value=at===session.value;
  try {
    // Fast graph budget, not the full manual-analysis budget.
    const report=await runStoneAnalysisReport(at,source,{...files.value},req.signal,{rapfiSeconds:1,goSeconds:1,goVisits:48});
    const current=step===history.value.length?session.value:history.value[step]?.session;
    if(active&&liveRequest===req&&!req.signal.aborted&&at===current&&engine.value===source){
      recordStoneSample(at,step,source,report);
    }
  }catch{/* no synthetic winrates on error */}
  finally{
    if(liveRequest===req){
      liveAttempted.add(at);liveRequest=null;livePending.value=false;scheduleLive();
    }
  }
}
watch([session,engineTrend,liveReady,busy,analysisBusy],scheduleLive,{immediate:true,flush:'post'});
function liveAttemptedReset(){for(const row of history.value)liveAttempted.delete(row.session);liveAttempted.delete(session.value);}
function scheduleHints(){
  clearAnalysis();
  if(!active||!hintsOn.value||!hintReady.value||visibleState.value.winner!==null||(!reviewing.value&&busy.value))return;
  cancelLive();
  analysisBusy.value=true;
  hintTimer=setTimeout(()=>void analyze(),90);
}
function rankedCandidates(position:StoneSession,candidates:StoneCandidate[]){
  const seen=new Set<string>();
  return candidates.filter(p=>{
    let key:string;
    if(p.x===null&&p.y===null&&position.kind==='go'){
      key='pass';
    }else if(p.x!==null&&p.y!==null&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&position.game.grid[p.y]?.[p.x]===0){
      if(position.kind==='go'&&!playGo(position.game,p.x,p.y))return false;
      key=p.x+','+p.y;
    }else{return false;}
    if(seen.has(key))return false;
    seen.add(key);return true;
  }).slice(0,3);
}
async function analyze(){
  const position=visibleSession.value, step=viewStep.value, source=engine.value, config=analysisSettingsKey.value;
  const req=new AbortController();analysis=req;
  try{
    const report=await runStoneAnalysisReport(position,source,{...files.value},req.signal,nativeSearch.value);
    if(analysis!==req||req.signal.aborted||!hintsOn.value||!active||visibleSession.value!==position||config!==analysisSettingsKey.value)return;
    analysisPosition.value=position;analysisResultKey.value=config;
    analysisRows.value=rankedCandidates(position,report.candidates);
    if(!analysisRows.value.length)analysisMessage.value='当前没有可显示的推荐落点。';
    recordStoneSample(position,step,source,report);
  }catch(e){
    if(analysis===req&&!req.signal.aborted)analysisMessage.value=String(e).replace(/^Error: /,'');
  }finally{if(analysis===req){analysis=null;analysisBusy.value=false;}}
}
watch([hintsOn,visibleSession,busy,mode],scheduleHints,{flush:'post'});
watch([engine,files,nativeSearch],()=>{
  cancelLive();
  cancelBot();
  notice.value='';
  samples.value=new Map();
  trendMode.value=nativeTrendAvailable.value?'engine':'board';
  liveAttemptedReset();
  scheduleHints();scheduleLive();requestBot();
},{deep:true,flush:'post'});
function selectStep(step:number){
  if(!Number.isInteger(step)||step<0||step>history.value.length||viewStep.value===step)return;
  clearAnalysis();
  reviewStep.value=step===history.value.length?null:step;
}
function returnLive(){
  if(reviewStep.value!==null)selectStep(history.value.length);
}
const canPlay=computed(()=>!reviewing.value && state.value.winner===null && !busy.value && (mode.value==='local'||state.value.turn===1));
const score=computed(()=>{
  const s=session.value;
  if(s.kind!=='go'||!s.game.score)return null;
  if(!dead.value.size)return s.game.score;
  const grid=s.game.grid.map((row,y)=>row.map((stone,x)=>dead.value.has(y*size.value+x)?0:stone));
  return scoreGo(grid,s.game.score.komi);
});
const statusText=computed(()=>{
  if(reviewing.value){
    const move=viewStep.value?records.value[viewStep.value-1]:'开局';
    return '回看 '+move;
  }
  if(score.value){
    if(!scoreConfirmed.value)return '核对死子';
    return score.value.black===score.value.white?'和棋':(score.value.black>score.value.white?'黑方':'白方')+'获胜';
  }
  if(state.value.winner!==null)return state.value.winner===0?'和棋':(state.value.winner===1?'黑方':'白方')+'获胜';
  if(busy.value)return '电脑正在思考';
  return state.value.turn===1?'黑方落子':'白方落子';
});
const winning=computed(()=>new Set(visibleSession.value.kind==='gomoku'?visibleSession.value.game.winningLine.map(p=>p.y*size.value+p.x):[]));
const points=computed(()=>visibleState.value.grid.flatMap((row,y)=>row.map((color,x)=>({color,x,y,index:y*size.value+x}))));
const lines=computed(()=>Array.from({length:size.value},(_,i)=>`M.5 ${i+.5}H${size.value-.5}M${i+.5} .5V${size.value-.5}`).join(' '));
const stars=computed(()=>{
  const s=size.value,mid=(s-1)/2,e=s===9?2:3;
  if(!isGo.value)return [ {x:mid,y:mid}, ...[3,11].flatMap(y=>[3,11].map(x=>({x,y}))) ];
  const xy=[e,mid,s-1-e];
  return s===9||s===13?[{x:mid,y:mid}, ...[xy[0],xy[2]].flatMap(y=>[xy[0],xy[2]].map(x=>({x,y})))]:xy.flatMap(y=>xy.map(x=>({x,y})));
});
function labelPoint(x:number,y:number){return 'ABCDEFGHJKLMNOPQRST'[x]+(size.value-y);}
function canPress(color:number){return !reviewing.value&&(!!(score.value&&!scoreConfirmed.value&&color)||(!color&&canPlay.value));}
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
  if(reviewing.value)return;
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
function cancelBot(){ mover?.abort();mover=null;busy.value=false; }
async function requestBot(){
  if(!active||busy.value||mode.value!=='bot'||state.value.turn!==2||state.value.winner!==null)return;
  cancelLive();clearAnalysis();
  const req=new AbortController();mover=req;busy.value=true;
  try{
    const move=await runStoneMove(session.value,engine.value,{...files.value},req.signal,nativeSearch.value);
    if(mover!==req || req.signal.aborted)return;
    if(move){if(!place(move.x,move.y))throw new Error('引擎返回的落子不合法。');}
    else if(isGo.value)pass();
    else throw new Error('引擎未返回走法。');
  }catch(e){
    if(mover!==req || req.signal.aborted)return;
    mode.value='local';
    notice.value=String(e).replace(/^Error: /,'')+' 已切回同屏。';
  }finally{if(mover===req){mover=null;busy.value=false;}}
}
function undo(){
  if(reviewing.value||!history.value.length)return;
  cancelLive();cancelBot();
  let n=history.value.length-1;
  if(mode.value==='bot'&&history.value[n].session.game.turn===2&&n>0)n--;
  samples.value=new Map([...samples.value].filter(([step])=>step<=n));
  session.value=history.value[n].session;history.value=history.value.slice(0,n);dead.value=new Set();scoreConfirmed.value=false;notice.value='';sound.play('undo');requestBot();
}
function changeSize(event:Event){
  const input=event.target as HTMLSelectElement;
  const requested=Number(input.value);
  if(requested!==9&&requested!==13&&requested!==19)return;
  if((records.value.length||importedSetup.value)&&!window.confirm('更换棋盘大小会开始新局，继续吗？')){input.value=String(goSize.value);return;}
  goSize.value=requested;restart();
}
function restart(){
  importedSetup.value=false;
  cancelLive();cancelBot();clearAnalysis();reviewStep.value=null;samples.value=new Map();session.value=makeSession();history.value=[];dead.value=new Set();scoreConfirmed.value=false;notice.value='';
  focusIndex.value=Math.floor(size.value*size.value/2);sound.play('begin');
}
function startOver(){if((!records.value.length&&!importedSetup.value)||window.confirm('确定清空当前棋局，开始新局？'))restart();}
function changeMode(){cancelBot();clearAnalysis();notice.value='';requestBot();}
function navigate(e:KeyboardEvent){
  const deltas:Record<string,readonly [number,number]>={ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowRight:[1,0],ArrowDown:[0,1]};
  const delta=deltas[e.key];if(!delta)return;
  e.preventDefault();
  const n=size.value,x=Math.min(n-1,Math.max(0,focusIndex.value%n+delta[0])),y=Math.min(n-1,Math.max(0,Math.floor(focusIndex.value/n)+delta[1]));
  (e.currentTarget as HTMLElement).querySelector<HTMLButtonElement>(`[data-point="${x},${y}"]`)?.focus();
}
function applyImportedPosition(board:ImportedBoard|null) {
  if(!active||board?.game!==props.kind)return;
  importedBoard.value=null;
  try {
    const next:StoneSession=board.game==='go'
      ? {kind:'go',game:goPositionFromImage(board)}
      : {kind:'gomoku',game:gomokuPositionFromImage(board)};
    cancelLive();cancelBot();clearAnalysis();
    importedSetup.value=true;
    if(next.kind==='go')goSize.value=next.game.size;
    mode.value='local';
    reviewStep.value=null;
    samples.value=new Map();
    session.value=next;
    history.value=[];
    dead.value=new Set();
    scoreConfirmed.value=false;
    notice.value='';
    focusIndex.value=Math.floor(size.value*size.value/2);
  } catch(failure) {
    notice.value=failure instanceof Error?failure.message:String(failure);
  }
}
watch(importedBoard,applyImportedPosition,{immediate:true});
onActivated(()=>{active=true;applyImportedPosition(importedBoard.value);requestBot();scheduleHints();scheduleLive();});
onDeactivated(()=>{active=false;cancelLive();cancelBot();clearAnalysis();});
onBeforeUnmount(()=>{active=false;cancelLive();cancelBot();clearAnalysis();});
</script>
<style scoped>
.stone-view{flex:1;min-width:0;overflow:auto;color:var(--paper-ink);color-scheme:light;background:var(--paper)}
.folio{width:min(100%,1130px);box-sizing:border-box;margin:auto;display:grid;grid-template-columns:minmax(0,min(570px,max(345px,calc(100dvh - 158px)))) minmax(200px,1fr);gap:clamp(26px,6vw,76px);align-items:start;padding:clamp(20px,5vh,44px) clamp(14px,4vw,46px) 34px}
.board-leaf,.notes{min-width:0}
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
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:15px}.actions button,.result button,.review-banner button,select{border:1px solid var(--paper-line);background:var(--paper-surface);color:var(--paper-ink);border-radius:3px;padding:6px 12px;font:inherit}.actions button,.result button{cursor:pointer}.actions .new-game{color:white;background:var(--paper-accent);border-color:var(--paper-accent)}button:disabled{opacity:.5;cursor:not-allowed}
.hero h1{font:var(--section-title);letter-spacing:-.025em;margin:0 0 3px}
.result p,.result small{color:var(--paper-muted);font-size:13px}
.status,.config,.record,.result{border-top:1px solid var(--paper-line);padding-top:13px;margin-top:14px}.status strong{display:block;font:650 18px var(--ui-font);margin:4px 0}.status span,.config label{display:block;color:var(--paper-muted);font-size:12px}.notice{margin-top:6px;color:var(--paper-accent)!important}
.result strong,.result small{display:block}.config{display:flex;gap:8px;flex-wrap:wrap}.config label{display:grid;gap:3px}
.record h2{font:650 16px var(--ui-font);margin:0}.record small{font:11px ui-monospace,monospace;color:var(--paper-muted)}.record ol{list-style:none;padding:0;margin:5px 0;max-height:128px;overflow:auto}.record li>button{display:grid;width:100%;grid-template-columns:38px 40px minmax(0,1fr);gap:8px;padding:5px 4px;border:0;border-bottom:1px solid var(--paper-line);background:transparent;color:inherit;font:inherit;font-size:13px;text-align:left;cursor:pointer}
.record li>button:hover,.record li>button[aria-current=step]{background:var(--paper-surface)}
.record li>button:focus-visible,.review-banner button:focus-visible{outline:2px solid var(--paper-accent);outline-offset:-2px}
.stone-trend{margin-top:14px}
.trend-caption{display:grid;gap:6px;margin-top:8px}
.trend-caption label{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--paper-muted)}
.trend-caption select{padding:3px 5px;font-size:12px}
.trend-caption p{margin:0;font-size:12px;color:var(--paper-muted);line-height:1.45}
.review-banner{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;padding:8px 10px;margin-bottom:10px;border:1px solid var(--paper-line);border-radius:4px;background:var(--paper-surface);font-size:13px;font-weight:600}
.review-banner button{cursor:pointer}
@media(max-width:670px){.folio{display:flex;flex-direction:column;gap:14px}.board-leaf,.notes{width:100%}.hero h1{font-size:27px}}

.candidate{display:grid;place-items:center;width:71%;aspect-ratio:1;border-radius:50%;background:#fff8e6;color:#285b48;font-size:clamp(8px,1.2vw,12px);font-weight:750;position:absolute;pointer-events:none;box-shadow:0 0 0 1px #285b48,0 1px 4px #21160944}
.candidate.first{background:#276950;color:#fff8e6;box-shadow:0 0 0 1.5px #fff4d7,0 0 0 2.5px #276950}
.point:has(.candidate)::before{display:none}
.hint-toggle[aria-pressed=true]{background:#e8f0e2;color:#285b48;border-color:#729483}
.hint-setup{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.hint-setup button{border:0;padding:2px 0;background:transparent;color:#285b48;font:inherit;font-size:13px;text-decoration:underline;cursor:pointer}
.analysis-results{border-top:1px solid var(--paper-line);padding-top:13px;margin-top:14px;min-width:0}
.analysis-results h2{font-size:16px;margin:0 0 6px}.analysis-results p{margin:0;font-size:13px}
.analysis-results ol{list-style:none;padding:0;margin:0}
.analysis-results li{display:flex;align-items:center;gap:9px;border-bottom:1px solid var(--paper-line);padding:5px 0;font-size:13px}
.analysis-rank{display:grid;place-items:center;min-width:26px;height:20px;background:#28614e;color:white;border-radius:10px;font-size:11px;flex:none}
.candidate-line{font-size:12px;color:var(--paper-muted);overflow-wrap:anywhere;margin:4px 0 0}
</style>
