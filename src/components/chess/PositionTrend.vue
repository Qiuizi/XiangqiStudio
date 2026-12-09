<template>
  <section class="position-trend" aria-label="局势走势">
    <header class="trend-heading">
      <h2>局势走势</h2>
      <strong v-if="readout" aria-live="polite">{{ readout.label }}</strong>
    </header>
    <div class="trend-plot">
      <span class="axis-label top">{{ topLabel }}</span>
      <span class="axis-label bottom">{{ bottomLabel }}</span>
      <div class="trend-chart">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 1H100 M0 25H100 M0 75H100 M0 99H100" class="grid-line" />
          <path :d="'M0 '+zeroY+'H100'" class="zero-line" />
          <path v-if="strokes.solid" :d="strokes.solid" class="trend-line" />
          <path v-if="strokes.gaps" :d="strokes.gaps" class="trend-line missing" />
        </svg>
        <p v-if="!plotted.length" class="trend-empty">{{ empty || '有评估后，走势会显示在这里' }}</p>
        <template v-for="point in plotted" :key="point.step">
          <button type="button" class="trend-dot" :class="{ selected: point.step === step, 'lower-side': point.value < baseline }"
            :style="{ left: point.x+'%', top: point.y+'%' }"
            :aria-label="'第 '+point.step+' 步：'+point.label+(point.note?'，'+point.note:'')"
            :title="'第 '+point.step+' 步 · '+point.label"
            :aria-current="point.step === step ? 'step' : undefined"
            :tabindex="point.step === (readout?.step ?? plotted[0]?.step) ? 0 : -1"
            :data-trend-step="point.step"
            @click="$emit('select',point.step)" @keydown="navigate($event,point.step)" />
        </template>
      </div>
    </div>
    <footer class="trend-footer">
      <span>{{ readout ? '第 '+readout.step+' 步' : '对局开始' }}</span>
      <span v-if="strokes.gaps">虚线跨未评估步</span>
      <span>共 {{ total }} 步</span>
    </footer>
    <slot />
  </section>
</template>

<script setup lang="ts">
import { computed, nextTick } from 'vue';
import { chartPosition, trendStrokes, type TrendPoint } from '../../core/positionTrend';

const props=withDefaults(defineProps<{
  points: ReadonlyArray<TrendPoint>; step: number; total: number;
  topLabel: string; bottomLabel: string; empty?: string; min?:number; max?:number; baseline?:number;
}>(),{min:-6,max:6,baseline:0});
const emit=defineEmits<{select:[step:number]}>();
const plotted=computed(()=>props.points.filter(p=>Number.isFinite(p.value)).slice().sort((a,b)=>a.step-b.step)
  .map(p=>({...p,...chartPosition(p.step,p.value,props.total,props.min,props.max)})));
const readout=computed(()=>plotted.value.find(p=>p.step===props.step)??plotted.value[plotted.value.length-1]);
const strokes=computed(()=>trendStrokes(plotted.value));
const zeroY=computed(()=>chartPosition(0,props.baseline,props.total,props.min,props.max).y);
async function navigate(event:KeyboardEvent,step:number){
  const items=plotted.value;
  const index=items.findIndex(p=>p.step===step);
  const key=event.key;
  if(!['ArrowLeft','ArrowRight','Home','End'].includes(key)||index<0)return;
  event.preventDefault();
  const next=key==='Home'?0:key==='End'?items.length-1:Math.max(0,Math.min(items.length-1,index+(key==='ArrowRight'?1:-1)));
  const nextStep=items[next].step;
  const region=(event.currentTarget as HTMLElement).closest('.trend-chart');
  emit('select',nextStep);
  await nextTick();
  region?.querySelector<HTMLElement>('[data-trend-step="'+nextStep+'"]')?.focus();
}
</script>

<style scoped>
.position-trend{flex:none;min-width:0;padding:12px 12px 10px;border:1px solid #bec6b3;border-radius:11px;background:#fffdf6;color:#192a24;box-shadow:0 3px 8px #2b3d2810}
.trend-heading{display:flex;gap:7px;align-items:baseline;justify-content:space-between;margin-bottom:8px}
.trend-heading h2{font-size:20px;font-weight:760;line-height:1.1;margin:0;white-space:nowrap;letter-spacing:-.035em}
.trend-heading strong{font-size:13px;text-align:right;color:#3e4d42;overflow-wrap:anywhere}
.trend-plot{display:grid;grid-template-columns:minmax(45px,auto) minmax(0,1fr);grid-template-rows:1fr 1fr;gap:0 6px;min-height:118px;background:linear-gradient(180deg,#f8e2db 0 50%,#e0ebe2 50% 100%);border:1px solid #d9dacd;border-radius:7px;padding:6px 9px 6px 6px;box-sizing:border-box}
.axis-label{font-size:11px;font-weight:730;line-height:1.2;white-space:nowrap}
.axis-label.top{align-self:start;color:#8d3328}.axis-label.bottom{align-self:end;color:#275643}
.trend-chart{grid-column:2;grid-row:1/3;position:relative;min-width:0}
.trend-chart svg{display:block;width:100%;height:100%;min-height:104px;position:absolute;inset:0}
.grid-line,.zero-line,.trend-line{fill:none;vector-effect:non-scaling-stroke}
.grid-line{stroke:#26423820;stroke-width:1}.zero-line{stroke:#32453e8c;stroke-width:1;stroke-dasharray:3 3}
.trend-line{stroke:#163e34;stroke-width:2.6;stroke-linecap:round;stroke-linejoin:round}.trend-line.missing{stroke-dasharray:4 5;opacity:.75}
.trend-dot{position:absolute;transform:translate(-50%,-50%);display:grid;place-items:center;width:22px;height:22px;border:0;background:transparent;border-radius:50%;cursor:pointer;padding:0;color:#923928}
.trend-dot::before{content:'';display:block;width:8px;height:8px;border:1.5px solid #fffdf6;border-radius:50%;box-sizing:border-box;background:currentColor;box-shadow:0 0 0 1px currentColor}
.trend-dot.lower-side{color:#205d48}.trend-dot.selected,.trend-dot:hover,.trend-dot:focus-visible{z-index:1;outline:2px solid currentColor;outline-offset:-3px}
.trend-dot.selected::before{width:11px;height:11px}
.trend-empty{position:absolute;inset:0;display:grid;place-items:center;margin:0;text-align:center;font-size:12px;color:#38483e;padding:6px}
.trend-footer{display:flex;justify-content:space-between;gap:6px;font-size:11px;color:#425347;margin-top:7px}
</style>
