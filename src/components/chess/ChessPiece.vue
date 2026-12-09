<template>
  <div class="piece-disc" :class="[piece.color, { 'is-selected': isSelected }]">
    {{ character }}
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { Piece } from '../../core/chess/types';

const props = defineProps<{
  piece: Piece;
  isSelected?: boolean;
}>();

const CHAR_MAP: Record<'red' | 'black', Record<string, string>> = {
  red: {
    k: '帥',
    a: '仕',
    b: '相',
    n: '傌',
    r: '俥',
    c: '炮',
    p: '兵',
  },
  black: {
    k: '將',
    a: '士',
    b: '象',
    n: '馬',
    r: '車',
    c: '砲',
    p: '卒',
  },
};

const character = computed(() => {
  return CHAR_MAP[props.piece.color][props.piece.type] || '';
});
</script>

<style scoped>
.piece-disc {
  width: 86%;
  height: 86%;
  display: grid;
  place-items: center;
  position: relative;
  border-radius: 50%;
  box-sizing: border-box;
  font: 800 clamp(12px, 4.6cqw, 70px)/1 "KaiTi", "STKaiti", "Noto Serif CJK SC", serif;
  border: 1px solid #ad8654;
  background: radial-gradient(circle at 36% 27%, #fff4d7, #e5c292 75%, #d4ac74);
  box-shadow: 0 2px 1px #5c4122b3, 0 3px 5px #3923184d;
  user-select: none;
  color: #18382e;
  transition: transform 125ms ease-out;
}
.piece-disc.red { color: #a92e27; }
.piece-disc::after {
  content: "";
  position: absolute;
  inset: 8%;
  border: 1px solid currentColor;
  opacity: .33;
  border-radius: inherit;
  pointer-events: none;
}
.piece-disc.is-selected {
  outline: 2px solid #267c60;
  outline-offset: 2px;
  transform: translateY(-2px) scale(1.07);
}
@media (hover: hover) {
  .piece-disc:hover { transform: translateY(-2px) scale(1.04); }
}
@media (prefers-reduced-motion: reduce) {
  .piece-disc { transition: none; }
  .piece-disc.is-selected, .piece-disc:hover { transform: none; }
}
</style>
