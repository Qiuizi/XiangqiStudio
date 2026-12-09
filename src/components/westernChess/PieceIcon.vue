<template>
  <svg viewBox="0 0 48 48" class="piece-icon" :class="side" aria-hidden="true" focusable="false">
    <g class="silhouette">
      <template v-if="kind === 'p'">
        <circle cx="24" cy="14" r="7" />
        <path d="M19 20h10l-1 4c0 4 2 8 7 11l-1 4H14l-1-4c5-3 7-7 7-11z" />
      </template>
      <path v-else-if="kind === 'r'" d="M12 10h6v6h3v-6h6v6h3v-6h6v10l-4 4v8l4 4-1 3H13l-1-3 4-4v-8l-4-4z" />
      <path v-else-if="kind === 'n'" d="M19 11l2-6 5 5c8 1 12 7 12 14v15H12l1-5c2-7 9-10 14-13l-4-2-7 6-7-2 2-6z" />
      <template v-else-if="kind === 'b'">
        <circle cx="24" cy="8" r="2.6" />
        <path d="M24 10c-4 4-10 9-10 14 0 4 3 6 6 7l-6 5 1 3h18l1-3-6-5c3-1 6-3 6-7 0-5-6-10-10-14z" />
      </template>
      <template v-else-if="kind === 'q'">
        <path d="M9 16l5 14 2 4-3 3 1 2h20l1-2-3-3 2-4 5-14-8 6-7-10-7 10z" />
        <circle cx="8" cy="13" r="2.7" /><circle cx="24" cy="9" r="2.7" /><circle cx="40" cy="13" r="2.7" />
      </template>
      <template v-else>
        <path d="M22 5h4v4h5v4h-5v5h-4v-5h-5V9h5z" />
        <path d="M24 20c-6-6-15-5-15 3 0 4 5 8 8 10l-4 4 1 2h20l1-2-4-4c3-2 8-6 8-10 0-8-9-9-15-3z" />
      </template>
      <path d="M12 39h24l2 4H10z" />
    </g>
    <g class="detail" fill="none">
      <path d="M15 38h18" />
      <path v-if="kind === 'p'" d="M19 24h10" />
      <path v-if="kind === 'r'" d="M14 21h20m-17 11h14" />
      <path v-if="kind === 'b'" d="M20 23l7-7m-7 15h8" />
      <path v-if="kind === 'q'" d="M15 30h18m-16 4h14" />
      <path v-if="kind === 'k'" d="M24 20v8m-7 5h14" />
      <circle v-if="kind === 'n'" cx="20" cy="15.5" r="1" class="eye" />
    </g>
  </svg>
</template>

<script setup lang="ts">
import type { Color, PieceSymbol } from 'chess.js';
defineProps<{ kind: PieceSymbol; side: Color }>();
</script>

<style scoped>
.piece-icon { display: block; inline-size: 76%; block-size: 76%; pointer-events: none; }
.silhouette,.detail { stroke-linecap: round; stroke-linejoin: round; }
.silhouette { fill: #25332e; stroke: #0e1815; stroke-width: 1.45; }
.detail { color: #a8b8a5; stroke: currentColor; stroke-width: 1.35; }
.w .silhouette { fill: #fff3d8; stroke: #55452e; }
.w .detail { color: #846f50; }
.eye { fill: currentColor; }
</style>
