<template>
  <dialog ref="dialog" class="import-dialog" @cancel.prevent="$emit('close')" aria-labelledby="import-title">
    <header><h2 id="import-title">导入棋局图片</h2><button type="button" @click="$emit('close')">关闭</button></header>
    <div class="options">
      <label>棋种 <select v-model="kind"><option v-for="[id,title] in games" :key="id" :value="id">{{ title }}</option></select></label>
      <label v-if="kind === 'go'">路数 <select v-model.number="size"><option>9</option><option>13</option><option>19</option></select></label>
      <label>先走 <select v-model="turn"><option value="dark">黑方</option><option value="light">{{ kind === 'xiangqi' ? '红方' : '白方' }}</option></select></label>
    </div>
    <p class="explain">图片只在本机处理。识图目前是预览功能，优先支持 CEL 的清晰截图；其他主题和实拍图可能只能手动录入。只导入局面，不恢复走棋历史。</p>
    <label class="upload">选择棋盘图片 <input type="file" accept="image/png,image/jpeg,image/webp,image/bmp" @change="accept"/></label>
    <div v-if="url" class="layout">
      <div>
        <div class="photo">
          <img :src="url" alt="待识别棋盘" @click="placeCorner" />
          <span v-for="(p,i) in corners" :key="i" class="pin" :style="{left:p.x*100+'%',top:p.y*100+'%'}">{{i+1}}</span>
        </div>
        <p class="explain">{{ kind === 'western' || kind === 'reversi' ? '对齐棋格外边四角' : '对齐最外侧的四个交点' }}。依次点左上 → 右上 → 右下 → 左下。</p>
        <button type="button" @click="align">{{ aligning ? corners.length + '/4' : '标四角' }}</button>
        <button type="button" :disabled="busy || aligning || !pixels" @click="scan">{{ busy ? '识别中…' : '识别棋盘' }}</button>
      </div>
      <div v-if="cells.length">
        <div class="options"><label>修正为 <select v-model="brush"><option value="">空位</option><option v-for="[id,name] of pieces" :key="id" :value="id">{{name}}</option></select></label>
          <button type="button" @click="rotate">旋转 180°</button><button type="button" @click="clearPreview">清空并手动录入</button></div>
        <p class="explain">{{ uncertain ? '有 '+uncertain+' 格待核对（黄框）。选好棋子后点对应格修正。' : '没有标为存疑的格子；仍请对照原图检查。' }}</p>
        <div class="cells" role="group" aria-label="识别结果" :style="{gridTemplateColumns:'repeat('+cells[0].length+', minmax(0,1fr))'}">
          <button v-for="(cell,i) in flat" :key="i" type="button" :class="{suspect:cell.uncertain, light:cell.piece === 'white' || (!!cell.piece && /^[A-Z]$/.test(cell.piece))}"
            :aria-label="'第'+(Math.floor(i/cells[0].length)+1)+'行第'+(i%cells[0].length+1)+'列 '+label(cell.piece)+(cell.uncertain?' 待核对':'')"
            :title="label(cell.piece)" @click="edit(i)">{{ glyph(cell.piece) }}</button>
        </div>
        <label class="verified"><input type="checkbox" v-model="verified" /> 我已核对棋子、方向和先走方</label>
      </div>
    </div>
    <p v-if="error" class="error" role="alert">{{error}}</p>
    <footer><button type="button" @click="$emit('close')">取消</button><button type="button" class="primary" :disabled="!verified || !cells.length || busy || aligning" @click="apply">替换当前棋局</button></footer>
    <div v-if="kind==='western'" ref="templatesHost" class="templates" aria-hidden="true">
      <div v-for="id of westernCodes" :key="id" :data-template="id"><PieceIcon :kind="westernKind(id)" :side="id === id.toUpperCase() ? 'w' : 'b'" /></div>
    </div>
  </dialog>
</template>
<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue';
import type { PieceSymbol } from 'chess.js';
import PieceIcon from '../westernChess/PieceIcon.vue';
import xiangqiTemplate from '../../assets/xiangqi-template.png';
import { createBoardImageTemplate, recognizeBoardImage } from '../../core/boardImage';
import type { ImportedBoard, BoardImageGame } from '../../core/importedBoard';
const props=defineProps<{game:BoardImageGame}>();
const emit=defineEmits<{close:[]; apply:[board:ImportedBoard, done:(problem?:string)=>void]}>();
const games=[['xiangqi','中国象棋'],['western','国际象棋'],['gomoku','五子棋'],['go','围棋'],['reversi','黑白棋']] as const;
const westernCodes='KQRBNPkqrbnp'.split('');
const westernKind=(id:string)=>id.toLowerCase() as PieceSymbol;
const xqGlyph:Record<string,string>={K:'帥',A:'仕',B:'相',N:'傌',R:'俥',C:'炮',P:'兵',k:'將',a:'士',b:'象',n:'馬',r:'車',c:'砲',p:'卒'};
const western:Record<string,string>={K:'♔',Q:'♕',R:'♖',B:'♗',N:'♘',P:'♙',k:'♚',q:'♛',r:'♜',b:'♝',n:'♞',p:'♟'};
const westernNames:Record<string,string>={k:'王',q:'后',r:'车',b:'象',n:'马',p:'兵'};
const kind=ref(props.game),size=ref(19),turn=ref<'light'|'dark'>(props.game==='xiangqi'||props.game==='western'?'light':'dark');
const url=ref(''),dialog=ref<HTMLDialogElement>(),templatesHost=ref<HTMLElement>();
const pixels=shallowRef<ImageData|null>(null);
const cells=ref<{piece:string|null;uncertain:boolean}[][]>([]);
const flat=computed(()=>cells.value.flat());
const uncertain=computed(()=>flat.value.filter(c=>c.uncertain).length);
const brush=ref(''),error=ref(''),verified=ref(false),busy=ref(false),aligning=ref(false);
type Point={x:number;y:number};
const corners=ref<Point[]>([]);
let generation=0;
const pieces=computed<[string,string][]>(()=>kind.value==='xiangqi'
  ? Object.entries(xqGlyph).map(([id,cn])=>[id,(/^[A-Z]$/.test(id)?'红':'黑')+cn])
  : kind.value==='western' ? westernCodes.map(id=>[id,(/^[A-Z]$/.test(id)?'白':'黑')+westernNames[id.toLowerCase()]])
  : [['black','黑子'],['white','白子']]);
const glyph=(p:string|null)=>!p?'·':kind.value==='xiangqi'?xqGlyph[p]:kind.value==='western'?western[p]:p==='black'?'●':'○';
const label=(p:string|null)=>pieces.value.find(([id])=>id===p)?.[1]??'空位';
function invalidate(){generation++;cells.value=[];verified.value=false;error.value='';busy.value=false;}
watch([kind,size],()=>{invalidate();corners.value=[];aligning.value=false;brush.value='';turn.value=kind.value==='xiangqi'||kind.value==='western'?'light':'dark';});
onMounted(()=>dialog.value?.showModal());
onBeforeUnmount(()=>{generation++;if(url.value)URL.revokeObjectURL(url.value);});
function canvas(w:number,h:number){const el=document.createElement('canvas');el.width=w;el.height=h;const ctx=el.getContext('2d',{willReadFrequently:true});if(!ctx)throw new Error('浏览器无法读取图片');return ctx;}
async function accept(e:Event){
  const file=(e.target as HTMLInputElement).files?.[0]; if(!file)return;
  invalidate();pixels.value=null;corners.value=[];aligning.value=false;
  if(url.value)URL.revokeObjectURL(url.value);
  url.value='';
  if(file.size>20*1024*1024||!/^image\/(png|jpeg|webp|bmp)$/.test(file.type)){error.value='请选择 20 MB 以下的 PNG、JPG、WebP 或 BMP 图片。';return;}
  const id=generation, next=URL.createObjectURL(file);
  url.value=next;
  try{
    const img=new Image();img.src=next;await img.decode();
    if(url.value!==next)return;
    const scale=Math.min(1,1800/Math.max(img.naturalWidth,img.naturalHeight));
    const w=Math.round(img.naturalWidth*scale),h=Math.round(img.naturalHeight*scale);
    if(w<48||h<48)throw new Error('图片太小。');
    const ctx=canvas(w,h);ctx.drawImage(img,0,0,w,h);pixels.value=ctx.getImageData(0,0,w,h);
  }catch(e){if(url.value===next&&generation===id)error.value=e instanceof Error?e.message:'无法读取图片。';}
}
function align(){invalidate();if(aligning.value){aligning.value=false;corners.value=[];}else{corners.value=[];aligning.value=true;}}
function placeCorner(e:MouseEvent){if(!aligning.value)return;const box=(e.currentTarget as HTMLElement).getBoundingClientRect();
  corners.value=[...corners.value,{x:(e.clientX-box.left)/box.width,y:(e.clientY-box.top)/box.height}];
  if(corners.value.length===4)aligning.value=false;
}
async function getTemplates(){
  type Template=ReturnType<typeof createBoardImageTemplate>;
  const all:Template[]=[];
  if(kind.value==='xiangqi'){
    const reference=new Image();
    reference.src=xiangqiTemplate;
    await reference.decode();
    for(const [side,ids] of ['KABNRCP','kabnrcp'].entries())for(const [index,id] of [...ids].entries()){
      const ctx=canvas(64,64);
      ctx.drawImage(reference,index*64,side*64,64,64,0,0,64,64);
      all.push(createBoardImageTemplate(ctx.getImageData(0,0,64,64),id,{x:32,y:32},64));
    }
  }else if(kind.value==='western'){
    await Promise.all(Array.from(templatesHost.value?.querySelectorAll<HTMLElement>('[data-template]')??[]).map(async node=>{
      const original=node.querySelector('svg');const id=node.dataset.template;if(!original||!id)return;
      const svg=original.cloneNode(true) as SVGElement;
      svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('width','96');svg.setAttribute('height','96');
      const originals=[original,...original.querySelectorAll('*')], copies=[svg,...svg.querySelectorAll('*')];
      copies.forEach((target,i)=>{const style=getComputedStyle(originals[i]);for(const key of ['fill','stroke','stroke-width','stroke-linejoin','stroke-linecap','stop-color','opacity']){const v=style.getPropertyValue(key);if(v&&!v.includes('url('))target.setAttribute(key,v);}});
      const uri='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(svg));
      const img=new Image();img.src=uri;await img.decode();
      for(const color of ['#f1d8ad','#a87550','#bb6559']){
        const ctx=canvas(96,96);ctx.fillStyle=color;ctx.fillRect(0,0,96,96);ctx.drawImage(img,11.5,11.5,73,73);
        all.push(createBoardImageTemplate(ctx.getImageData(0,0,96,96),id,{x:48,y:48},96));
      }
    }));
  }
  return all;
}
async function scan(){
  if(!pixels.value||aligning.value)return;
  const id=++generation;busy.value=true;verified.value=false;cells.value=[];error.value='';
  try{
    await nextTick();
    const templates=await getTemplates();
    if(id!==generation||!pixels.value)return;
    const {width,height}=pixels.value;
    let byPixels=corners.value.map(p=>({x:p.x*(width-1),y:p.y*(height-1)}));
    if(kind.value==='xiangqi'&&Math.abs(width/height-540/596)<.014){
      // CEL's own exported board includes a fixed rim, unlike a tightly cropped diagram.
      const px=width/540,py=height/596;
      const measured=[{x:45*px,y:48*py},{x:495*px,y:48*py},{x:495*px,y:554.25*py},{x:45*px,y:554.25*py}];
      if(!byPixels.length||byPixels.every((p,i)=>Math.hypot((p.x-measured[i].x)/px,(p.y-measured[i].y)/py)<11))byPixels=measured;
    }
    const result=recognizeBoardImage(pixels.value,{game:kind.value,size:kind.value==='go'?size.value:undefined,templates,
      corners:byPixels.length===4?[byPixels[0],byPixels[1],byPixels[2],byPixels[3]]:undefined});
    const expected=kind.value==='western'||kind.value==='xiangqi';
    const ready=result.cells.flat().filter(c=>c.piece&&!c.uncertain).length;
    const questionable=result.cells.flat().filter(c=>c.uncertain).length;
    if(expected&&(ready<2||questionable>=Math.ceil(result.columns*result.rows/8))){
      error.value='这张图的棋子样式未能可靠识别。可以在预览手动录入，或改用 CEL 棋盘截图。';
    }
    cells.value=result.cells.map(row=>row.map(cell=>kind.value==='xiangqi'&&cell.uncertain?{...cell,piece:null}:cell));
  }catch(e){if(id===generation)error.value=e instanceof Error?e.message:'暂时无法识别这张图片。';}
  finally{if(id===generation)busy.value=false;}
}
function clearPreview(){cells.value=cells.value.map(row=>row.map(()=>({piece:null,uncertain:false})));verified.value=false;error.value='';}
function rotate(){cells.value=[...cells.value].reverse().map(row=>[...row].reverse());verified.value=false;}
function edit(i:number){
  const width=cells.value[0].length;cells.value[Math.floor(i/width)][i%width]={piece:brush.value||null,uncertain:false};verified.value=false;
}
function apply(){
  if(!verified.value||!cells.value.length)return;
  error.value='';busy.value=true;
  emit('apply',{game:kind.value,turn:turn.value,cells:cells.value.map(row=>row.map(c=>c.piece))},problem=>{busy.value=false;if(problem)error.value=problem;});
}
watch(turn,()=>{verified.value=false;});
</script>
<style scoped>
.import-dialog{border:1px solid var(--paper-line);border-radius:16px;box-shadow:0 20px 75px #24302542;width:min(900px,calc(100vw - 24px));max-height:calc(100dvh - 30px);overflow:auto;background:var(--paper-surface,#fff);color:var(--paper-ink);padding:20px;box-sizing:border-box;}
.import-dialog::backdrop{background:#15241c66}
header,footer,.options{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
header{justify-content:space-between;margin-bottom:12px} h2{margin:0;font-size:20px}
footer{justify-content:flex-end;margin-top:16px}
button,select{font:inherit;color:inherit;border:1px solid var(--paper-line,#dedbd3);border-radius:7px;background:var(--paper-wash,#f3f2ed);padding:6px 10px}
button:not(:disabled){cursor:pointer} button:disabled{opacity:.5}
.primary{background:var(--paper-accent,#215d4d);color:#fff}
.upload{display:grid;gap:5px;margin:12px 0}
.explain{font-size:13px;color:var(--paper-muted);line-height:1.5;margin:8px 0}
.layout{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.photo{position:relative;width:fit-content;max-width:100%;line-height:0}
.photo img{max-width:100%;max-height:47vh;cursor:crosshair}
.pin{position:absolute;translate:-50% -50%;pointer-events:none;display:grid;place-items:center;width:19px;height:19px;line-height:1;background:#095643;color:#fff;border:1px solid #fff;border-radius:50%;font:700 11px sans-serif}
.cells{display:grid;gap:1px;background:#ab814e;padding:3px;border-radius:6px}
.cells button{aspect-ratio:1;padding:0;min-width:0;border:0;border-radius:2px;font-size:clamp(9px,2.3vw,19px);line-height:1;background:#e5c59b;color:#24201c}
.cells button.light{color:#5a3028;background:#f8e6c7}
.cells button.suspect{box-shadow:inset 0 0 0 2px #b96e08}
.cells button:hover{filter:brightness(1.08)}
.verified{display:block;font-size:13px;margin-top:12px}.error{color:#a3261c}
.templates{position:fixed;left:-3000px;top:0;visibility:hidden;pointer-events:none;width:96px}
@media(max-width:650px){.layout{grid-template-columns:1fr}.photo img{max-height:31vh}}
</style>
