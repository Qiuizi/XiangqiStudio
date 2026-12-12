<template>
  <div class="move-navigator" role="group" aria-label="回看棋局">
    <button type="button" aria-label="回看开局" title="回看开局" :disabled="step<=0" @click="go(0)"><ChevronsLeft :size="16"/></button>
    <button type="button" aria-label="回看上一步" title="回看上一步" :disabled="step<=0" @click="go(step-1)"><ChevronLeft :size="17"/></button>
    <input type="range" min="0" :max="total" :value="step" :disabled="!total" :aria-valuetext="label" aria-label="棋局进度" @input="go(($event.target as HTMLInputElement).valueAsNumber)">
    <output>{{label}}</output>
    <button type="button" aria-label="回看下一步" title="回看下一步" :disabled="step>=total" @click="go(step+1)"><ChevronRight :size="17"/></button>
    <button type="button" aria-label="回到当前局面" title="回到当前局面" :disabled="step>=total" @click="go(total)"><ChevronsRight :size="16"/></button>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-vue-next';
const props=defineProps<{step:number; total:number}>();
const emit=defineEmits<{select:[step:number]}>();
const label=computed(()=>props.total ? props.step+' / '+props.total : '开局');
function go(next:number) {
  if(Number.isInteger(next) && next>=0 && next<=props.total && next!==props.step) emit('select',next);
}
</script>
<style scoped>
.move-navigator{min-width:0;display:flex;align-items:center;gap:3px;border:1px solid var(--paper-line);border-radius:13px;padding:4px 6px;box-sizing:border-box;width:min(100%,490px);margin-inline:auto;background:#ffffffd6;box-shadow:0 2px 5px #1b2c2205}
button{display:grid;place-items:center;flex:0 0 32px;min-width:0;padding:0;height:31px;color:var(--paper-ink);background:none;border:0;cursor:pointer;border-radius:8px}
button:disabled{opacity:.32;cursor:default}
button:enabled:hover{background:var(--paper-wash)}
input{flex:1;width:50px;min-width:15px;height:20px;margin:0 8px;cursor:pointer;accent-color:var(--paper-accent)}
input:disabled{opacity:.42;cursor:default}
output{font-size:12px;color:var(--paper-muted);min-width:44px;text-align:center;font-weight:560;font-variant-numeric:tabular-nums}
</style>
