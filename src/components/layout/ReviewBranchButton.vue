<template>
  <button ref="trigger" class="open-branch" type="button" @click="open"><GitBranch :size="15" aria-hidden="true" />试走分支</button>
  <Teleport to="body">
    <dialog ref="panel" class="review-lab" aria-labelledby="trial-title" @cancel.prevent="tryClose">
      <template v-if="anchor">
        <header><div><h2 id="trial-title">试走分支</h2><p>{{anchor.game==='xiangqi'?'中国象棋':'国际象棋'}} · {{anchor.ply ? '实战第 '+anchor.ply+' 步后':'起始局面'}} · 不改动原棋谱</p></div><button type="button" @click="tryClose">回到原局</button></header>
        <p v-if="pendingAction" class="draft-notice" role="status">还有未保存的走法或名称。
          <button type="button" @click="applyPending">放弃未保存更改</button>
          <button type="button" @click="pendingAction=null">继续编辑</button>
        </p>
        <div class="lab-body">
          <section class="lab-board">
            <div class="line-switch" role="group" aria-label="选择棋谱线路">
              <button type="button" :aria-pressed="mode==='trial'" @click="switchLine('trial')">试走线</button>
              <button type="button" :aria-pressed="mode==='main'" @click="switchLine('main')">实战线</button>
              <span role="status">{{sideToMove}}</span>
            </div>
            <div v-if="xiangqiBoard" class="xiangqi-trial">
              <ChessBoard :grid="xiangqiBoard.grid" :selected-pos="selectedX" :legal-targets="xiangqiTargets" :last-move="null"
                :in-check-king-pos="null" :flipped="flipped" @select="selectXiangqi" @move="moveXiangqi" />
            </div>
            <div v-else-if="westernBoard" class="western-trial" role="group" aria-label="国际象棋试走棋盘">
              <button v-for="entry in westernSquares" :key="entry.square" type="button" :data-trial-square="entry.square"
                :class="{dark:entry.dark, picked:entry.square===selectedW, target:westernTargets.includes(entry.square)}"
                :aria-label="entry.square+(entry.piece?' '+pieceText(entry.piece.color,entry.piece.type):' 空格')"
                :aria-pressed="entry.square===selectedW" :aria-disabled="!canPlay" @click="selectWestern(entry.square)">
                <PieceIcon v-if="entry.piece" :kind="entry.piece.type" :side="entry.piece.color" />
              </button>
            </div>
            <p v-if="promotion" class="draft-notice" role="group" aria-label="选择升变棋子">升变为
              <button v-for="p in promotion.choices" :key="p" type="button" @click="finishPromotion(p)">{{names[p]}}</button>
              <button type="button" @click="promotion=null">取消</button>
            </p>
            <div class="steps" role="group" aria-label="回看线路">
              <button type="button" :disabled="cursor===0" @click="goStep(cursor-1)">上一步</button>
              <span>分岔后 {{cursor}} / {{maxStep}} 步</span>
              <button type="button" :disabled="cursor===maxStep" @click="goStep(cursor+1)">下一步</button>
            </div>
            <p v-if="mode==='main'&&maxStep===0" class="caption">分岔点之后没有实战走法。</p>
          </section>
          <aside class="lab-side">
            <div class="side-head"><h3>{{mode==='main'?'实战走法':'试走走法'}}</h3><button type="button" @click="requestChange(resetTrial)">新建分支</button></div>
            <div class="line-moves">
              <button v-for="(step,i) in displayedMoves" :key="i" type="button" :aria-current="cursor===i+1?'step':undefined"
                @click="goStep(i+1)">{{i+1}}. {{step.notation}}</button>
              <p v-if="!displayedMoves.length" class="caption">{{mode==='main'?'暂无后续走法':'点击棋子和落点开始试走。'}}</p>
            </div>
            <p v-if="mode==='trial'&&!canPlay&&!promotion" class="caption">回到试走末步即可续走。</p>
            <label>分支名称 <input v-model.trim="name" type="text" maxlength="80" placeholder="例如：换一种应对" /></label>
            <div class="steps">
              <button type="button" :disabled="mode!=='trial'||!trialMoves.length" @click="undoTrial">撤销末步</button>
              <button class="save" type="button" :disabled="!trialMoves.length" @click="save">保存分支</button>
            </div>
            <p v-if="message" :class="{'problem':problem}" role="status">{{message}}</p>
            <h3>已保存的分支</h3>
            <ul v-if="saved.length" class="saved-lines">
              <li v-for="row in saved" :key="row.id"><button type="button" :aria-current="row.id===editingId?'true':undefined"
                @click="requestChange(()=>loadLine(row))"><strong>{{row.name}}</strong><span>第 {{row.source.ply}} 步后 · {{row.moves.length}} 步</span></button></li>
            </ul>
            <p v-else class="caption">只保存在当前设备，不覆盖实战。</p>
          </aside>
        </div>
      </template>
    </dialog>
  </Teleport>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef } from 'vue';
import { Chess, type Square, type PieceSymbol, type Color } from 'chess.js';
import { GitBranch } from 'lucide-vue-next';
import ChessBoard from '../chess/ChessBoard.vue';
import PieceIcon from '../westernChess/PieceIcon.vue';
import { XiangqiBoard } from '../../core/chess/board';
import { moveToUci } from '../../core/chess/fen';
import type { Position } from '../../core/chess/types';
import { buildReviewLine, cloneReviewSource, maxReviewMoves, readReviewLines, saveReviewLine, type ReviewSource, type ReviewLine } from '../../core/reviewBranches';
const props=defineProps<{source:ReviewSource;flipped?:boolean}>();
const trigger=ref<HTMLButtonElement>(),panel=ref<HTMLDialogElement>();
const current=shallowRef<ReviewSource>(),anchor=shallowRef<ReviewSource>();
const saved=shallowRef<ReviewLine[]>([]);
const trialMoves=shallowRef<string[]>([]);
const mode=ref<'trial'|'main'>('trial'),trialCursor=ref(0),mainCursor=ref(0);
const name=ref(''),editingId=ref<string>(),signature=ref(''),message=ref(''),problem=ref(false);
const pendingAction=shallowRef<(()=>void)|null>(null);
const selectedX=ref<Position|null>(null), selectedW=ref<Square|null>(null);
const promotion=ref<{from:Square;to:Square;choices:PieceSymbol[]}|null>(null);
const names:Record<PieceSymbol,string>={p:'兵',r:'车',n:'马',b:'象',q:'后',k:'王'};
const pieceText=(side:Color,kind:PieceSymbol)=>(side==='w'?'白':'黑')+names[kind];
const digest=()=>JSON.stringify([name.value,trialMoves.value]);
function status(text:string,failed=false){message.value=text;problem.value=failed;}
function clearSelection(){selectedX.value=null;selectedW.value=null;promotion.value=null;}
function rebuildSaved(){
  try{saved.value=readReviewLines(localStorage).filter(l=>l.source.game===current.value?.game);}
  catch{status('无法读取本地分支；原棋谱未更改。',true);}
}
function resetTrial(){
  if(!current.value)return;
  anchor.value=cloneReviewSource(current.value);trialMoves.value=[];trialCursor.value=0;mainCursor.value=0;
  mode.value='trial';editingId.value=undefined;name.value='';signature.value=digest();clearSelection();status('');
}
async function open(){
  current.value=cloneReviewSource(props.source);
  resetTrial();rebuildSaved();await nextTick();panel.value?.showModal();
}
function close(){panel.value?.close();anchor.value=undefined;void nextTick(()=>trigger.value?.focus());}
function requestChange(action:()=>void){if(signature.value!==digest())pendingAction.value=action;else{pendingAction.value=null;action();}}
function applyPending(){const go=pendingAction.value;pendingAction.value=null;go?.();}
function tryClose(){requestChange(close);}
onBeforeUnmount(()=>panel.value?.close());
function loadLine(line:ReviewLine){
  try{buildReviewLine(line.source.game,line.source.fen,line.moves);}
  catch{status('这条分支无法重放。没有改动已保存的内容。',true);return;}
  anchor.value=cloneReviewSource(line.source);trialMoves.value=[...line.moves];trialCursor.value=line.moves.length;
  mainCursor.value=0;mode.value='trial';editingId.value=line.id;name.value=line.name;signature.value=digest();clearSelection();status('');
}
function save(){
  if(!anchor.value||!trialMoves.value.length)return;
  const previousName=name.value;
  name.value||='第 '+anchor.value.ply+' 步后 · '+(trialFrames.value[1]?.notation??'试走');
  try{const id=editingId.value??globalThis.crypto.randomUUID?.()??Array.from(globalThis.crypto.getRandomValues(new Uint8Array(16)), byte=>byte.toString(16).padStart(2,'0')).join('');
    const rows=saveReviewLine(localStorage,{id,name:name.value,source:anchor.value,moves:[...trialMoves.value],updatedAt:Date.now()});
    saved.value=rows.filter(l=>l.source.game===anchor.value?.game);editingId.value=id;signature.value=digest();pendingAction.value=null;status('已保存在本机。');
  }catch(e){name.value=previousName;status(e instanceof Error?e.message:'保存失败。',true);}
}
const trialFrames=computed(()=>anchor.value?buildReviewLine(anchor.value.game,anchor.value.fen,trialMoves.value):[]);
const mainFrames=computed(()=>{
  if(!anchor.value)return [];
  try{return buildReviewLine(anchor.value.game,anchor.value.fen,anchor.value.following);}
  catch{return buildReviewLine(anchor.value.game,anchor.value.fen,[]);}
});
const frames=computed(()=>mode.value==='trial'?trialFrames.value:mainFrames.value);
const cursor=computed(()=>mode.value==='trial'?trialCursor.value:mainCursor.value);
const maxStep=computed(()=>Math.max(0,frames.value.length-1));
const displayedMoves=computed(()=>frames.value.slice(1));
const fen=computed(()=>frames.value[cursor.value]?.fen);
const canPlay=computed(()=>mode.value==='trial'&&cursor.value===maxStep.value&&trialMoves.value.length<maxReviewMoves);
const xiangqiBoard=computed(()=>anchor.value?.game==='xiangqi'&&fen.value?new XiangqiBoard(fen.value):null);
const westernBoard=computed(()=>anchor.value?.game==='westernChess'&&fen.value?new Chess(fen.value):null);
const sideToMove=computed(()=>xiangqiBoard.value ? (xiangqiBoard.value.activeColor==='red'?'红方走棋':'黑方走棋') : westernBoard.value?.turn()==='w'?'白方走棋':'黑方走棋');
const xiangqiTargets=computed(()=>canPlay.value&&selectedX.value ? xiangqiBoard.value?.getLegalMoves(selectedX.value)??[]:[]);
const westernTargets=computed(()=>canPlay.value&&selectedW.value ? westernBoard.value?.moves({square:selectedW.value,verbose:true}).map(m=>m.to)??[]:[]);
const westernSquares=computed(()=>{
  const rows=westernBoard.value?.board()??[];
  return Array.from({length:64},(_,i)=>{
    const at=props.flipped?63-i:i,x=at%8,y=Math.floor(at/8);
    return {square:(String.fromCharCode(97+x)+(8-y)) as Square,dark:(x+y)%2===1,piece:rows[y]?.[x]};
  });
});
function switchLine(next:'trial'|'main'){
  if(next===mode.value)return;
  if(next==='main') mainCursor.value=Math.min(trialCursor.value,Math.max(0,mainFrames.value.length-1));
  mode.value=next;clearSelection();
}
function goStep(step:number){
  if(step<0||step>maxStep.value)return;
  if(mode.value==='trial')trialCursor.value=step;else mainCursor.value=step;
  clearSelection();
}
function append(move:string){
  if(!canPlay.value||!anchor.value)return;
  try{const next=[...trialMoves.value,move];buildReviewLine(anchor.value.game,anchor.value.fen,next);trialMoves.value=next;trialCursor.value=next.length;clearSelection();status('');}
  catch{status('这步走法不合法。',true);}
}
function selectXiangqi(pos:Position){
  if(!canPlay.value||!xiangqiBoard.value)return;
  if(selectedX.value&&xiangqiTargets.value.some(p=>p.file===pos.file&&p.rank===pos.rank)){moveXiangqi(selectedX.value,pos);return;}
  selectedX.value=xiangqiBoard.value.grid[pos.rank][pos.file]?.color===xiangqiBoard.value.activeColor?pos:null;
}
function moveXiangqi(from:Position,to:Position){append(moveToUci(from,to));}
function selectWestern(square:Square){
  const board=westernBoard.value;
  if(!canPlay.value||!board||promotion.value)return;
  if(selectedW.value){
    const options=board.moves({square:selectedW.value,verbose:true}).filter(m=>m.to===square);
    if(options.length){
      const choices=options.flatMap(m=>m.promotion?[m.promotion]:[]);
      if(choices.length)promotion.value={from:selectedW.value,to:square,choices};
      else append(options[0].lan);
      return;
    }
  }
  selectedW.value=board.get(square)?.color===board.turn()?square:null;
}
function finishPromotion(piece:PieceSymbol){if(promotion.value)append(promotion.value.from+promotion.value.to+piece);}
function undoTrial(){
  trialMoves.value=trialMoves.value.slice(0,-1);trialCursor.value=trialMoves.value.length;
  clearSelection();status('');
}
</script>
<style scoped>
.open-branch{display:inline-flex;align-items:center;gap:6px;border:1px solid #c8d4c9;background:#edf4ee;color:#23533e;border-radius:7px;padding:5px 9px;font:inherit;cursor:pointer}
.review-lab{width:min(960px,calc(100vw - 28px));box-sizing:border-box;max-height:calc(100dvh - 28px);padding:18px;border:1px solid #ced9ce;border-radius:16px;background:#fafbf8;color:#24352a;overflow:auto}
.review-lab::backdrop{background:#142b1d70}
.review-lab header,.side-head,.line-switch,.steps{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
h2,h3,p{margin:0}h2{font-size:21px}h3{font-size:15px}header p{margin-top:3px;font-size:13px;color:#526258}
.lab-body{display:grid;grid-template-columns:minmax(0,1.42fr) minmax(0,1fr);gap:18px;margin-top:13px}
.lab-board,.lab-side{min-width:0;display:flex;flex-direction:column;gap:9px}.lab-side{border-left:1px solid #dce5dc;padding-left:14px}
.review-lab button{font:inherit;color:inherit;border:1px solid #c7d5ca;background:#fff;border-radius:7px;padding:5px 8px;cursor:pointer}
.review-lab button:disabled{opacity:.5;cursor:default}
.review-lab button:focus-visible{outline:2px solid #206144;outline-offset:1px}
.steps,.line-switch{font-size:13px}.line-switch [aria-pressed=true],.review-lab button.save{background:#236048;color:#fff;border-color:#236048}
.western-trial,.xiangqi-trial{width:min(100%,440px);margin-inline:auto}
.western-trial{display:grid;grid-template-columns:repeat(8,minmax(0,1fr));aspect-ratio:1;border:2px solid #8d745c}
.western-trial button{border:0;border-radius:0;min-width:0;padding:0;aspect-ratio:1;display:grid;place-items:center;background:#f0d8af;position:relative}
.western-trial button.dark{background:#a9724b}.western-trial button.picked{box-shadow:inset 0 0 0 3px #1c7553}
.western-trial button.target::after{content:'';position:absolute;width:23%;aspect-ratio:1;border-radius:100%;background:#16624a9e}
.western-trial svg{width:76%;height:76%}.line-moves{display:flex;gap:5px;flex-wrap:wrap;max-height:130px;overflow:auto}
.line-moves [aria-current=step],.saved-lines [aria-current=true]{background:#e1eee5;border-color:#7b9f89}
.caption,.lab-side p{font-size:13px;color:#526258}.problem{color:#a12c23!important}.draft-notice{background:#f5ebd9;padding:8px;border-radius:7px;margin-top:8px;font-size:13px}
.lab-side label{display:grid;gap:4px;font-size:13px}.lab-side input{min-width:0;border:1px solid #c7d5ca;padding:5px;border-radius:7px;font:inherit}
.saved-lines{list-style:none;margin:0;padding:0;display:grid;gap:5px;max-height:180px;overflow:auto}.saved-lines button{width:100%;text-align:left;display:grid;gap:3px}.saved-lines span{font-size:12px;color:#526258}
@media(max-width:700px){.lab-body{grid-template-columns:1fr}.lab-side{border-left:0;border-top:1px solid #dce5dc;padding:10px 0 0}.xiangqi-trial,.western-trial{width:min(100%,360px)}}
</style>
