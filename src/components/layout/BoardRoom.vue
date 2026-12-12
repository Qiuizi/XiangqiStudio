<template>
  <section class="board-room" :aria-label="title+'对局'">
    <div class="tabletop">
      <div class="board-stage-bar" :class="{ reviewing: step < total }">
        <span class="room-state" role="status"><span class="state-light"></span>{{ step<total ? '回看第 '+step+' 步' : status }}</span>
        <div class="board-tools"><slot name="tools"/></div>
      </div>
      <div class="board-space" :class="{ portrait }"><slot /></div>
      <MoveNavigator :step="step" :total="total" @select="$emit('select',$event)"/>
    </div>
    <aside class="inspector" :aria-label="title+'对局面板'" tabindex="0">
      <div class="inspector-heading">
        <h1>{{title}}</h1>
        <slot name="header"/>
      </div>
      <slot name="panel"/>
    </aside>
  </section>
</template>
<script setup lang="ts">
import MoveNavigator from './MoveNavigator.vue';
defineProps<{title:string;status:string;step:number;total:number;portrait?:boolean}>();
defineEmits<{select:[step:number]}>();
</script>
<style scoped>
.board-room{--pad:clamp(16px,2vw,32px);--side:clamp(320px,30vw,410px);display:grid;grid-template-columns:minmax(0,1fr) var(--side);width:100%;height:100%;min-width:0;min-height:0;color:var(--paper-ink);background:var(--paper)}
.tabletop{min-width:0;min-height:0;display:grid;grid-template-rows:auto minmax(315px,1fr) auto;align-items:center;gap:12px;padding:14px var(--pad) 18px;overflow:auto;box-sizing:border-box}
.board-stage-bar,.board-tools,.inspector-heading{display:flex;gap:9px;align-items:center;flex-wrap:wrap;justify-content:space-between}
.board-stage-bar{width:min(100%,790px);min-height:36px;margin:auto}
.board-stage-bar.reviewing .state-light{background:#ac5b36;box-shadow:0 0 0 4px #a5563017}
.room-state{display:flex;align-items:center;gap:10px;font-size:14px;font-weight:610;line-height:1.5;min-width:0;padding-left:5px;overflow-wrap:anywhere}
.state-light{width:8px;height:8px;background:#368665;box-shadow:0 0 0 4px #438b6517;border-radius:50%;flex:none}
.board-tools{gap:6px;justify-content:flex-start}
.board-tools :deep(button){display:inline-flex;gap:6px;align-items:center;justify-content:center;min-height:34px;font-size:13px;white-space:nowrap;border-radius:9px;border:1px solid #d3dcd3;background:var(--paper-surface);color:var(--paper-ink);padding:4px 10px;cursor:pointer}
.board-tools :deep(button:where(:enabled:hover)){background:var(--paper-wash)}
.board-tools :deep(button[aria-pressed=true]),.board-tools :deep(button.return-live){border-color:var(--paper-accent);background:var(--paper-accent);color:white}
.board-space{container-type:size;width:100%;height:100%;min-width:0;min-height:0;display:grid;grid-template:minmax(0,1fr)/minmax(0,1fr);place-items:center}
.board-space:not(.portrait) :deep(> :first-child){width:min(100cqw,100cqh,850px);margin:auto;box-sizing:border-box}
.board-space.portrait :deep(> :first-child){width:100%;height:min(100%,950px);box-sizing:border-box}
.inspector{min-width:0;min-height:0;overflow:auto;overscroll-behavior:contain;border-left:1px solid var(--paper-line);background:var(--paper-surface);padding:22px clamp(15px,1.7vw,24px) 28px;display:flex;flex-direction:column;gap:18px;box-sizing:border-box}
.inspector:focus-visible{outline:2px solid var(--paper-accent);outline-offset:-3px}
.inspector-heading h1{font:var(--section-title);margin:0;letter-spacing:-.03em}
.inspector :deep(> *){flex-shrink:0;min-width:0}
@media(min-width:640px){
  :global(.focused .board-room){grid-template-columns:minmax(0,1fr)}
  :global(.focused .board-room .inspector){display:none}
}
@media(max-width:939px){.board-room{--side:295px;--pad:13px}.inspector{padding-inline:14px}.board-tools{gap:5px}.board-tools :deep(button){padding-inline:8px}}
@media(max-width:639px){
  .board-room{display:block;overflow:auto}.tabletop{grid-template-rows:auto auto auto;gap:11px;overflow:visible;padding:13px 14px 17px}
  .board-space{height:calc(100vw - 28px);max-height:590px}.board-space.portrait{height:calc(108vw - 14px);max-height:670px}
  .inspector{padding:20px 16px 30px;border-left:0;border-top:1px solid var(--paper-line);overflow:visible;gap:15px}
  .room-state{font-size:13px}.board-stage-bar{gap:6px}.board-tools :deep(button){font-size:12px;min-height:32px}
}

@media(min-width:640px) and (max-height:630px){
  .tabletop{grid-template-rows:auto minmax(254px,1fr) auto;gap:4px;padding:5px 10px}
  .room-state{font-size:12px;gap:7px}.board-tools{gap:4px}
  .board-stage-bar,.board-tools :deep(button){min-height:29px}
  .board-stage-bar{gap:4px}
  .board-tools :deep(button){font-size:12px;padding:3px 7px}
  .inspector{padding-block:14px;gap:12px}
  .inspector-heading h1{font-size:20px}
  .tabletop :deep(.move-navigator){min-height:32px;padding-block:1px}
}
@media(min-width:640px) and (max-width:790px){
  .board-room{--side:282px;--pad:10px}
  .inspector{padding-inline:12px}
  .board-tools :deep(button){font-size:12px;padding-inline:6px}
}
</style>
