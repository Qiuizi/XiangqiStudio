<template>
  <svg viewBox="0 0 184 112" aria-hidden="true" focusable="false" class="motif">
    <g v-if="kind === 'game'" transform="translate(52 11)">
      <path d="M0 0h80v90H0z M0 10h80M0 20h80M0 30h80M0 40h80M0 50h80M0 60h80M0 70h80M0 80h80
        M10 0v40m0 10v40 M20 0v40m0 10v40 M30 0v40m0 10v40 M40 0v40m0 10v40
        M50 0v40m0 10v40 M60 0v40m0 10v40 M70 0v40m0 10v40 M30 0l20 20m0-20L30 20m0 50 20 20m0-20L30 90"
        fill="none" class="ruling"/>
      <circle cx="30" cy="30" r="4.5" class="deep"/><circle cx="60" cy="60" r="4.5" class="rust"/>
      <circle cx="40" cy="90" r="4.5" class="rust"/>
    </g>
    <g v-else-if="kind === 'westernChess'" transform="translate(52 16)">
      <rect width="80" height="80" class="ruling paper"/>
      <path v-for="row in 8" :key="row" :d="tilePath(row-1)" class="square"/>
      <path d="M35 63h10l2 5H33zm2-2c2-2 2-4 2-6a4 4 0 1 1 2 0c0 2 0 4 2 6z" class="deep"/>
      <path d="M55 33h10l2 5H53zm2-2c2-2 2-4 2-6a4 4 0 1 1 2 0c0 2 0 4 2 6z" class="ivory"/>
    </g>
    <g v-else-if="kind === 'gomoku'" transform="translate(52 16)">
      <path :d="rules(15,80/14)" fill="none" class="ruling"/>
      <circle v-for="i in 5" :key="i" :cx="(2+i)*80/14" :cy="(3+i)*80/14" r="3.8" class="deep"/>
      <circle cx="40" cy="28.57" r="3.8" class="ivory"/><circle cx="57.14" cy="40" r="3.8" class="ivory"/>
    </g>
    <g v-else-if="kind === 'reversi'" transform="translate(52 16)">
      <rect x="-3" y="-3" width="86" height="86" rx="4" class="reversi-outer"/>
      <path :d="rules(9,10)" fill="none" class="reversi-grid"/>
      <circle cx="35" cy="35" r="4" class="ivory"/><circle cx="45" cy="45" r="4" class="ivory"/>
      <circle cx="45" cy="35" r="4" class="reversi-dark"/><circle cx="35" cy="45" r="4" class="reversi-dark"/>
    </g>
    <g v-else transform="translate(52 16)">
      <path :d="rules(9,10)" fill="none" class="ruling"/>
      <circle v-for="pair in [[20,20],[60,20],[40,40],[20,60],[60,60]]" :key="pair.join(',')" :cx="pair[0]" :cy="pair[1]" r="1.6" class="deep"/>
      <circle cx="20" cy="20" r="4.6" class="deep"/><circle cx="50" cy="40" r="4.6" class="deep"/>
      <circle cx="20" cy="30" r="4.6" class="ivory"/><circle cx="60" cy="60" r="4.6" class="ivory"/>
    </g>
  </svg>
</template>
<script setup lang="ts">
import type { AppView } from '../../core/appView';
defineProps<{kind:AppView}>();
function rules(n:number,step:number) {
  return Array.from({length:n},(_,i)=>`M${i*step} 0v80M0 ${i*step}h80`).join('');
}
function tilePath(row:number) {
  return Array.from({length:4},(_,i)=>`M${(2*i+row%2)*10} ${row*10}h10v10h-10z`).join('');
}
</script>
<style scoped>
.motif { display: block; width: 100%; height:auto; }
.ruling { stroke:#818d7f; stroke-width:.62; }
.square { fill:#a6afa0; }
.paper,.ivory { fill:#f8f5eb; }
.ivory { stroke:#4e5b50; stroke-width:.7; }
.deep { fill:#334d40; }
.rust { fill:#9b4f40; }
.reversi-outer { fill:#356a57; }
.reversi-grid { stroke:#122f24; stroke-width:.7; }
.reversi-dark { fill:#17231e; stroke:#0e1512; stroke-width:.5; }
</style>
