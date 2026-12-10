<template>
  <ol v-if="picks.length" class="guide-picks" aria-label="AI 推荐走法">
    <li v-for="pick in picks" :key="pick.uci" class="guide-pick"
      :style="{ '--hint-color': HINT_COLORS[pick.rank-1] }">
      <span class="rank">{{ pick.rank }}</span><b>{{ pick.notation }}</b>
      <small class="hint-win" :title="pick.winPercent == null ? '当前引擎未提供胜率' : '引擎估算的当前执棋方胜率，不含和棋'">{{ formatHintWin(pick.winPercent) }}</small>
    </li>
  </ol>
</template>

<script setup lang="ts">
import { HINT_COLORS, formatHintWin } from '../../core/hintOutcomes';
import type { Move } from '../../core/chess/types';
defineProps<{ picks: (Move & { rank: number; winPercent: number | null })[] }>();
</script>

<style scoped>
.guide-picks{display:flex;flex-wrap:wrap;gap:5px;margin:0;padding:0;list-style:none}
.guide-pick{display:flex;align-items:center;gap:5px;border:1px solid #a68d6d52;background:#fffbf3;color:#362a21;padding:4px 6px;border-radius:8px;white-space:nowrap;font-size:12px}
.rank{display:grid;place-items:center;border-radius:50%;width:17px;height:17px;background:var(--hint-color);color:white;font-size:11px;font-weight:750}
.hint-win{color:#544b42;font-variant-numeric:tabular-nums}
</style>
