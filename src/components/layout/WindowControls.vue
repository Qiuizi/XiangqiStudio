<template>
  <template v-if="frameless">
    <div class="desktop-titlebar">
      <div class="titlebar-drag" data-tauri-drag-region aria-hidden="true"/>
      <div class="window-actions" role="group" aria-label="窗口控制">
        <button type="button" class="window-action close" aria-label="关闭窗口" title="关闭窗口 (Alt+F4)" @click="run('close')">
          <svg viewBox="0 0 10 10" aria-hidden="true"><path d="m2.4 2.4 5.2 5.2m0-5.2L2.4 7.6"/></svg>
        </button>
        <button type="button" class="window-action minimize" aria-label="最小化窗口" title="最小化窗口" @click="run('minimize')">
          <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M2 5h6"/></svg>
        </button>
        <button type="button" class="window-action zoom" :aria-label="maximized ? '还原窗口' : '放大窗口'"
          :title="maximized ? '还原窗口' : '放大窗口'" @click="run('toggleMaximize')">
          <svg v-if="maximized" viewBox="0 0 10 10" aria-hidden="true"><path d="M5.6 1.7v2.7h2.7M4.4 8.3V5.6H1.7"/></svg>
          <svg v-else viewBox="0 0 10 10" aria-hidden="true"><path d="M5.6 1.7h2.7v2.7M4.4 8.3H1.7V5.6"/></svg>
        </button>
      </div>
      <span class="window-title">Chess Engine Lab</span>
    </div>
    <div v-if="!maximized" class="resize-edges" aria-hidden="true">
      <div v-for="edge in edges" :key="edge" class="resize-edge" :data-resize="edge"
        @mousedown.left.self.prevent="resize(edge)"/>
    </div>
    <p v-if="actionError" class="window-error" role="status">{{ actionError }}</p>
  </template>
</template>

<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';

type ResizeDirection = Parameters<ReturnType<typeof getCurrentWindow>['startResizeDragging']>[0];
const edges = ['North', 'East', 'South', 'West', 'NorthEast', 'SouthEast', 'SouthWest', 'NorthWest'] as const;
const frameless = ref(isTauri());
const maximized = ref(false);
const actionError = ref('');
let windowHandle: ReturnType<typeof getCurrentWindow> | undefined;
let unlistenResize: (() => void) | undefined;
let unmounted = false;
let actionPending = false;
let reportVersion = 0;

async function syncMaximized() {
  const version = ++reportVersion;
  const next = await windowHandle?.isMaximized().catch(() => undefined);
  if (!unmounted && version === reportVersion && next !== undefined) maximized.value = next;
}

onMounted(async () => {
  if (!isTauri()) return;
  try {
    windowHandle = getCurrentWindow();
    const decorated = await windowHandle.isDecorated();
    if (unmounted) return;
    if (decorated) { frameless.value = false; return; }
    frameless.value = true;
    await syncMaximized();
    const off = await windowHandle.onResized(() => { void syncMaximized(); });
    if (unmounted) off();
    else unlistenResize = off;
  } catch { /* A failed capability query must not hide the desktop close button. */ }
});

onBeforeUnmount(() => {
  unmounted = true;
  unlistenResize?.();
});

async function run(action: 'close' | 'minimize' | 'toggleMaximize') {
  if (!windowHandle || actionPending) return;
  actionPending = true;
  actionError.value = '';
  try {
    await windowHandle[action]();
    if (action === 'toggleMaximize') await syncMaximized();
  } catch { actionError.value = '无法调整窗口，请重试。'; }
  finally { actionPending = false; }
}

function resize(direction: ResizeDirection) {
  if (!maximized.value) void windowHandle?.startResizeDragging(direction).catch(() => {});
}
</script>

<style scoped>
.desktop-titlebar {
  position: relative;
  display: grid;
  align-items: center;
  min-height: 34px;
  padding-inline: 13px;
  background: var(--chrome-fill);
  color: var(--paper-muted);
  user-select: none;
}
.titlebar-drag { position: absolute; inset: 0 0 0 85px; app-region: drag; }
.window-title {
  position: absolute;
  left: 50%;
  max-width: 50%;
  transform: translateX(-50%);
  pointer-events: none;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  font-weight: 650;
  letter-spacing: .015em;
}
.window-actions { display: flex; gap: 4px; width: max-content; }
.window-action {
  position: relative;
  display: grid;
  place-items: center;
  width: 20px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: 100%;
  background: none;
  cursor: pointer;
}
.window-action::before {
  position: absolute;
  width: 12px;
  height: 12px;
  border-radius: 100%;
  box-shadow: inset 0 0 0 1px #16191a25;
  background: var(--traffic-dot);
  content: '';
}
.window-action.close { --traffic-dot: #ff5f57; }
.window-action.minimize { --traffic-dot: #febc2e; }
.window-action.zoom { --traffic-dot: #28c840; }
.window-action svg {
  position: relative;
  width: 8px;
  height: 8px;
  stroke: #26241e;
  stroke-width: 1.25;
  stroke-linecap: round;
  stroke-linejoin: round;
  fill: none;
  opacity: 0;
  pointer-events: none;
}
.window-action.close svg, .window-actions:hover svg, .window-action:focus-visible svg { opacity: 1; }
.window-action:active::before { filter: brightness(.83); }
.window-action:focus-visible { outline-offset: -1px; }
.resize-edges { position: fixed; inset: 0; z-index: 200; pointer-events: none; }
.resize-edge { position: absolute; pointer-events: auto; touch-action: none; }
[data-resize="North"], [data-resize="South"] { height: 4px; left: 12px; right: 12px; cursor: ns-resize; }
[data-resize="North"] { top: 0; }
[data-resize="South"] { bottom: 0; }
[data-resize="East"], [data-resize="West"] { width: 4px; top: 12px; bottom: 12px; cursor: ew-resize; }
[data-resize="East"] { right: 0; }
[data-resize="West"] { left: 0; }
[data-resize="NorthEast"], [data-resize="SouthEast"], [data-resize="SouthWest"], [data-resize="NorthWest"] { width: 12px; height: 12px; }
[data-resize="NorthEast"] { top: 0; right: 0; cursor: nesw-resize; }
[data-resize="SouthEast"] { bottom: 0; right: 0; cursor: nwse-resize; }
[data-resize="SouthWest"] { bottom: 0; left: 0; cursor: nesw-resize; }
[data-resize="NorthWest"] { top: 0; left: 0; cursor: nwse-resize; }
.window-error { margin: 0; padding: 3px 16px; font-size: 12px; }
</style>
