<template>
  <section class="position-trend" :class="{ opening:total===0 }" aria-label="局势变化">
    <header class="trend-heading">
      <div>
        <h2>局势变化<span v-if="source" class="trend-source"> · {{ source }}</span></h2>
        <p class="trend-value" :class="{ empty: !displayPoint }">
          {{ displayPoint?.label || (live ? (pending ? '分析中…' : '暂无评估') : '等待评估') }}
        </p>
      </div>
      <span v-if="displayPoint || live" class="trend-step">{{ stepName(displayPoint?.step ?? step) }}</span>
      <span class="trend-announcement" aria-live="polite">{{ readout ? stepName(readout.step) + "：" + readout.label : "" }}</span>
    </header>
    <div class="trend-plot">
      <span class="axis-label top">{{ topLabel }}</span>
      <span class="axis-label bottom">{{ bottomLabel }}</span>
      <div class="trend-chart" :class="{ interactive: plotted.length > 0 }"
        @pointermove="inspect" @pointerleave="hoveredStep=null" @click.self="chooseAt">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient :id="gradientId" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stop-color="#58a486" stop-opacity=".20" />
              <stop offset="100%" stop-color="#58a486" stop-opacity="0" />
            </linearGradient>
          </defs>
          <path v-if="area" :d="area" :fill="'url(#'+gradientId+')'" />
          <path v-if="strokes.gaps" :d="strokes.gaps" class="trend-line missing" />
          <path v-if="strokes.solid" :d="strokes.solid" class="trend-line" />
          <path v-if="displayPoint" :d="'M'+displayPoint.x+' 1V99'" class="cursor-line" />
        </svg>
        <p v-if="!plotted.length" class="trend-empty">{{ empty || '有评估后，走势会显示在这里' }}</p>
        <button v-for="point in plotted" :key="point.step" type="button"
          class="trend-dot" :class="{ selected: point.step === step, inspected: point.step===displayPoint?.step }"
          :style="{ left: point.x+'%', top: point.y+'%' }"
          :aria-label="'第 '+point.step+' 步：'+point.label+(point.note?'，'+point.note:'')"
          :aria-current="point.step === step ? 'step' : undefined"
          :tabindex="point.step === (readout?.step ?? plotted[0]?.step) ? 0 : -1"
          :data-trend-step="point.step"
          @click="selectPoint(point.step)" @keydown="navigate($event,point.step)" />
      </div>
    </div>
    <footer class="trend-footer">
      <span>开局</span>
      <span v-if="strokes.gaps" class="trend-gap"><i aria-hidden="true"></i> 未评估</span>
      <span>{{ total }} 步</span>
    </footer>
    <slot />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick, ref, useId } from 'vue';
import { chartPosition, trendStrokes, type TrendPoint } from '../../core/positionTrend';

const props=withDefaults(defineProps<{
  points: ReadonlyArray<TrendPoint>; step: number; total: number;
  source?: string; topLabel: string; bottomLabel: string; empty?: string; min?:number; max?:number; live?:boolean; pending?:boolean;
}>(),{min:-6,max:6});
const emit=defineEmits<{select:[step:number]}>();
const gradientId='trend-fill-'+useId();
const hoveredStep=ref<number|null>(null);
const plotted=computed(()=>props.points.filter(p=>Number.isFinite(p.value)).slice().sort((a,b)=>a.step-b.step)
  .map(p=>({...p,...chartPosition(p.step,p.value,props.total,props.min,props.max)})));
const readout=computed(()=>plotted.value.find(p=>p.step===props.step)??(props.live ? undefined : plotted.value[plotted.value.length-1]));
const displayPoint=computed(()=>plotted.value.find(p=>p.step===hoveredStep.value)??readout.value);
const strokes=computed(()=>trendStrokes(plotted.value));
// Only fill between adjacent measured points. Gaps never imply a measured area.
const area=computed(()=>{
  let d='';
  const source=plotted.value;
  for(let i=1;i<source.length;i++){
    const a=source[i-1],b=source[i];
    if(a.step+1===b.step)d+=`M${a.x},100L${a.x},${a.y}L${b.x},${b.y}L${b.x},100Z`;
  }
  return d;
});
function stepName(step:number){return step===0?'开局':'第 '+step+' 步';}
function nearest(event:MouseEvent){
  const bounds=(event.currentTarget as HTMLElement).getBoundingClientRect();
  if(!bounds.width)return;
  const x=(event.clientX-bounds.left)*100/bounds.width;
  let closest: typeof plotted.value[number] | undefined;
  for(const point of plotted.value){
    if(!closest||Math.abs(point.x-x)<Math.abs(closest.x-x))closest=point;
  }
  return closest;
}
function inspect(event:PointerEvent){
  if(event.pointerType==='mouse'||event.pointerType==='pen')hoveredStep.value=nearest(event)?.step??null;
}
function chooseAt(event:MouseEvent){
  const selected=nearest(event);
  if(selected)selectPoint(selected.step);
}
function selectPoint(step:number){
  hoveredStep.value=null;
  emit('select',step);
}
async function navigate(event:KeyboardEvent,step:number){
  const items=plotted.value;
  const index=items.findIndex(p=>p.step===step);
  const key=event.key;
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(key)||index<0)return;
  event.preventDefault();
  const next=key==='Home'?0:key==='End'?items.length-1:Math.max(0,Math.min(items.length-1,index+(key==='ArrowRight'?1:-1)));
  const nextStep=items[next].step;
  const region=(event.currentTarget as HTMLElement).closest('.trend-chart');
  selectPoint(nextStep);
  await nextTick();
  region?.querySelector<HTMLElement>('[data-trend-step="'+nextStep+'"]')?.focus();
}
</script>

<style scoped>
.position-trend{
  --trend-quiet:#4f6258;--trend-line:#1b7056;--trend-ink:#162d25;
  flex:none;min-width:0;padding:13px 15px 12px;border:1px solid #dce3d9;border-radius:17px;
  background:linear-gradient(165deg,#fff 0%,#fbfcf8 100%);color:var(--trend-ink);
  box-shadow:0 1px 2px #1c392414,0 8px 22px #223f2410;
}
.trend-heading{display:flex;min-height:51px;gap:8px;align-items:flex-start;justify-content:space-between;margin-bottom:9px}
.trend-announcement{position:absolute;width:1px;height:1px;margin:-1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.trend-heading h2{font-size:12px;font-weight:700;line-height:1.2;margin:0;color:var(--trend-quiet);letter-spacing:.045em}
.trend-value{font-size:clamp(20px,2vw,26px);font-weight:730;line-height:1.19;margin:4px 0 0;letter-spacing:-.045em;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.trend-value.empty{font-size:20px;color:#52655a}
.trend-step{flex:none;color:#315848;background:#ebf1eb;padding:4px 8px;border-radius:20px;font-size:11px;font-weight:690;font-variant-numeric:tabular-nums;white-space:nowrap}
.trend-plot{
  display:grid;grid-template-columns:minmax(40px,auto) minmax(0,1fr);grid-template-rows:1fr 1fr;
  gap:0 7px;min-height:120px;background:linear-gradient(180deg,#f8fbf8 0%,#f7f9f6 100%);
  border:1px solid #e5ebe3;border-radius:11px;padding:6px 9px 6px 7px;
}
.axis-label{font-size:11px;font-weight:700;line-height:1.22;white-space:nowrap}
.axis-label.top{align-self:start;color:#365f4f}.axis-label.bottom{align-self:end;color:#58675b}
.trend-chart{grid-column:2;grid-row:1/3;position:relative;min-width:0;isolation:isolate}
.trend-chart.interactive{cursor:crosshair}
.trend-chart svg{display:block;width:100%;height:100%;position:absolute;inset:0;pointer-events:none}
.trend-line,.cursor-line{fill:none;vector-effect:non-scaling-stroke}
.cursor-line{stroke:#73817a;stroke-width:1;opacity:.57}
.trend-line{stroke:var(--trend-line);stroke-width:2.75;stroke-linecap:round;stroke-linejoin:round}
.trend-line.missing{stroke-dasharray:4 5;opacity:.66}
.trend-dot{
  position:absolute;transform:translate(-50%,-50%);display:grid;place-items:center;width:28px;height:28px;
  border:0;background:transparent;border-radius:50%;cursor:pointer;padding:0;color:#185e49;touch-action:manipulation;
}
.trend-dot::before{
  content:'';display:block;width:7px;height:7px;border:1.5px solid #fff;border-radius:50%;box-sizing:border-box;
  background:currentColor;box-shadow:0 0 0 1px currentColor;transition:width .14s ease,height .14s ease,box-shadow .14s ease;
}
.trend-dot.selected,.trend-dot.inspected,.trend-dot:focus-visible{z-index:1}
.trend-dot.selected::before,.trend-dot.inspected::before,.trend-dot:focus-visible::before{width:12px;height:12px;box-shadow:0 0 0 1px currentColor,0 0 0 5px #438e6b28}
.trend-dot:focus-visible{outline:2px solid currentColor;outline-offset:-1px}
.trend-empty{position:absolute;inset:0;display:grid;place-items:center;margin:0;text-align:center;font-size:12px;color:#4f6258;padding:8px;pointer-events:none}
.trend-footer{display:flex;justify-content:space-between;align-items:center;gap:6px;font-size:11px;color:#4f6258;margin-top:7px;font-variant-numeric:tabular-nums}
.trend-gap{display:inline-flex;align-items:center;gap:4px}.trend-gap i{display:block;width:13px;border-top:1px dashed currentColor}
@media(max-width:360px){.position-trend{padding-inline:11px}.trend-plot{gap:0 5px}.trend-value{font-size:20px}}
@media(prefers-reduced-motion:reduce){.trend-dot::before{transition:none}}

.position-trend{border:0;box-shadow:none;border-radius:13px;background:#f0f4ef;padding:15px}
.trend-heading{align-items:center;min-height:0;margin-bottom:12px}
.trend-heading h2{font-size:13px;letter-spacing:0;font-weight:580}
.trend-step{background:#fffefa;border-radius:7px}
.trend-value{font-size:clamp(21px,1.85vw,26px);font-weight:650;margin-top:6px}
.trend-plot{background:transparent;border:none;min-height:124px;padding:2px 6px 2px 0}
.opening .trend-plot{min-height:65px}
.opening .trend-footer{display:none}

.trend-source{font-size:12px;color:var(--trend-quiet);font-weight:470}
</style>
