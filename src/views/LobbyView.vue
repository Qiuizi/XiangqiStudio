<template>
  <section class="lobby">
    <div class="folio">
      <h1>棋馆</h1>
      <div class="rooms" aria-label="选择棋种">
        <button v-for="entry in gameEntries" :key="entry.view" type="button" class="room"
          @click="$emit('select-view', entry.view)">
          <BoardMotif class="board-preview" :kind="entry.view" />
          <span class="name">{{ entry.name }} <ArrowUpRight :size="17" aria-hidden="true" /></span>
        </button>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { ArrowUpRight } from 'lucide-vue-next';
import { gameEntries, type AppView } from '../core/appView';
import BoardMotif from '../components/layout/BoardMotif.vue';
defineEmits<{ 'select-view': [view: AppView] }>();
</script>
<style scoped>
.lobby { flex: 1; min-width: 0; overflow: auto; }
.folio { max-width: 1120px; margin: auto; padding: clamp(35px, 8vh, 86px) 24px 36px; }
h1 { font: 650 clamp(38px, 6vw, 66px)/1.08 var(--ui-font); letter-spacing: -.04em; margin: 0 0 28px; }
.rooms { display: grid; grid-template-columns: repeat(4, minmax(0,1fr)); column-gap: 16px; row-gap: 18px; }
.room { padding: 0; min-width: 0; border: 0; border-radius: 2px; color: var(--paper-ink);
  cursor: pointer; background: transparent; text-align: left; }
.board-preview { background: #e7ebe1; transition: background-color .18s ease; }
.room:nth-child(2) .board-preview { background: #e8e4d9; }
.room:nth-child(3) .board-preview { background: #e7eae4; }
.room:nth-child(4) .board-preview { background: #e2e7dc; }
.room:hover .board-preview { background: #dce4d7; }
.name { display: flex; align-items: center; justify-content: space-between; gap: 7px; padding: 12px 2px;
  border-bottom: 1px solid var(--paper-line); font-size: 16px; font-weight: 620; }
.name svg { color: var(--paper-accent); flex: none; }
@media(max-width:760px) {
  .folio { padding: 30px 16px; }
  .rooms { grid-template-columns: repeat(2, minmax(0,1fr)); gap: 13px; }
  h1 { margin-bottom: 19px; }
}
@media(prefers-reduced-motion:reduce) { .board-preview { transition: none; } }
</style>
