<template>
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">
    <g v-if="kind==='game'">
      <circle cx="16" cy="16" r="13.1"/><circle cx="16" cy="16" r="10.5" stroke-width=".85"/>
      <path d="M10 10h12M10 22h12M10 13h12v6H10zM10 16h12M16 8v16"/>
    </g>
    <g v-else-if="kind==='westernChess'">
      <path d="M7 26c0-6 3-9 9-12l-3-1-5 3-3-2 3-5 5-3 1-3 4 3c8 2 9 9 7 20H7Z"/>
      <path d="M21 12c1 6-5 7-6 12M6 29h20M11.5 10h.3"/>
    </g>
    <g v-else-if="kind==='go'">
      <path d="M4 9h24M4 23h24M9 4v24M23 4v24" opacity=".65"/>
      <circle cx="9" cy="9" r="5.4" fill="currentColor"/><circle cx="23" cy="23" r="5.4" fill="var(--mark-base)"/>
      <circle cx="23" cy="9" r="1.4" fill="currentColor" stroke="none"/>
    </g>
    <g v-else-if="kind==='gomoku'">
      <path d="M5 27 27 5" opacity=".55"/>
      <circle v-for="n in 5" :key="n" :cx="n*5.5-.5" :cy="32.5-n*5.5" r="2.85" fill="currentColor" stroke="none"/>
      <circle cx="7.5" cy="12" r="3.2"/><circle cx="23.5" cy="19.5" r="3.2"/>
    </g>
    <g v-else-if="kind==='ultimate'">
      <path d="M11 3v26M21 3v26M3 11h26M3 21h26M4 4l4 4M8 4 4 8M14 14l4 4M18 14l-4 4"/>
      <circle cx="26" cy="6" r="3"/><circle cx="6" cy="26" r="3"/>
    </g>
    <g v-else>
      <circle cx="16" cy="16" r="12.5"/><path d="M7.16 24.84A12.5 12.5 0 0 1 24.84 7.16Z" fill="currentColor"/>
      <path d="m7.16 24.84 17.68-17.68"/>
    </g>
  </svg>
</template>
<script setup lang="ts">
import type { AppView } from '../../core/appView';
defineProps<{kind: AppView}>();
</script>
