<template>
  <svg viewBox="0 0 48 48" class="piece-icon" :class="side" aria-hidden="true" focusable="false">
    <defs>
      <linearGradient :id="finish" x1="8" y1="7" x2="43" y2="42" gradientUnits="userSpaceOnUse">
        <stop stop-color="var(--piece-lit)"/>
        <stop offset=".43" stop-color="var(--piece-mid)"/>
        <stop offset=".73" stop-color="var(--piece-shade)"/>
        <stop offset=".90" stop-color="var(--piece-edge)"/>
        <stop offset="1" stop-color="var(--piece-mid)"/>
      </linearGradient>
      <linearGradient :id="foot" x2="0" y2="1">
        <stop stop-color="var(--piece-shade)"/>
        <stop offset=".37" stop-color="var(--piece-edge)"/>
        <stop offset="1" stop-color="var(--piece-shade)"/>
      </linearGradient>
    </defs>
    <g class="silhouette" :fill="`url(#${finish})`">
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
      <path d="M12 39h24l2 4H10z" :fill="`url(#${foot})`" />
    </g>
    <g class="detail" fill="none">
      <path class="rim" d="M15 37.3h18m-20 2.7h22" />
      <path v-if="kind === 'p'" d="M19 24h10" />
      <path v-if="kind === 'r'" d="M14 21h20m-17 11h14" />
      <path v-if="kind === 'b'" d="M20 23l7-7m-7 15h8" />
      <path v-if="kind === 'q'" d="M15 30h18m-16 4h14" />
      <path v-if="kind === 'k'" d="M24 20v8m-7 5h14" />
      <path v-if="kind === 'n'" d="M26 12c5 2 9 6 9 12" class="relief" />
      <circle v-if="kind === 'n'" cx="20" cy="15.5" r="1" class="eye" />
    </g>
  </svg>
</template>

<script setup lang="ts">
import { useId } from 'vue';
import type { Color, PieceSymbol } from 'chess.js';
defineProps<{ kind: PieceSymbol; side: Color }>();
const base = useId();
const finish = base + '-piece-finish';
const foot = base + '-piece-foot';
</script>

<style scoped>
.piece-icon {
  display: block; inline-size: 76%; block-size: 76%; pointer-events: none;
  --piece-lit: #645c50; --piece-mid: #39332c; --piece-shade: #211c19; --piece-edge: #13100f;
  --piece-outline: #1e1815; --piece-detail: #aba090;
  filter: drop-shadow(0 1.3px 1px #26170f50);
}
.w { --piece-lit: #fff9e8; --piece-mid: #f3dfb5; --piece-shade: #c7a676; --piece-edge: #a17b4d; --piece-outline: #62452f; --piece-detail: #74563d; }
.silhouette,.detail { stroke-linecap: round; stroke-linejoin: round; }
.silhouette { stroke: var(--piece-outline); stroke-width: 1.4; }
.detail { color: var(--piece-detail); stroke: currentColor; stroke-width: 1.15; }
.rim { opacity: .70; stroke-width: .9; }
.relief { opacity: .65; }
.eye { fill: currentColor; stroke-width: .4; }
</style>
