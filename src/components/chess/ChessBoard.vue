<template>
  <div class="board-shell" ref="shellRef">
    <!-- 棋盘主舞台：所有图层严格共享同一个物理矩形和坐标系 -->
    <div 
      class="board-stage" 
      ref="stageRef"
      tabindex="0"
      role="group"
      aria-label="象棋棋盘，方向键移动焦点，回车或空格选子和落子"
      @click="onBoardClick"
      @keydown="onBoardKey"
      @blur="keyboardActive = false"
      :style="{
        width: stageWidth + 'px',
        height: stageHeight + 'px',
      }"
    >
      <!-- 1. 底层棋盘网格 SVG：绘制木纹底板、边框、横竖线、九宫、十字星位、楚河汉界 -->
      <svg 
        class="board-grid-svg" ref="gridRef" v-memo="[stageWidth, surfaceId]"
        :viewBox="`0 0 ${stageWidth} ${stageHeight}`"
        :width="stageWidth"
        :height="stageHeight"
      >
        <defs>
          <!-- 棋盘整体暖质实木底纹渐变 -->
          <radialGradient :id="surfaceId" cx="50%" cy="50%" r="72%">
            <stop offset="0%" stop-color="#f4e6ca" />
            <stop offset="55%" stop-color="#dac3a0" />
            <stop offset="100%" stop-color="#c2a279" />
          </radialGradient>

          <!-- AI 推荐走法金色箭头标 -->
          <marker 
            :id="arrowId"
            markerWidth="8" 
            markerHeight="8" 
            refX="6" 
            refY="4" 
            orient="auto"
          >
            <path d="M 1 1 L 7 4 L 1 7 z" fill="#187853" />
          </marker>
          <marker v-for="rank in HINT_RANKS" :key="rank" :id="guideMarkerId + rank"
            markerWidth="5" markerHeight="5" refX="6" refY="4" viewBox="0 0 8 8" orient="auto">
            <path d="M 1 1 L 7 4 L 1 7 z" :fill="HINT_COLORS[rank - 1]" />
          </marker>
        </defs>

        <!-- 棋盘木纹底色板 -->
        <rect 
          :x="padX - cellW * 0.62" 
          :y="padY - cellH * 0.62" 
          :width="gridWidth + cellW * 1.24" 
          :height="gridHeight + cellH * 1.24" 
          :fill="`url(#${surfaceId})`"
          rx="10"
        />

        <!-- 外围装饰双线（外粗内细） -->
        <rect 
          :x="padX - 8" 
          :y="padY - 8" 
          :width="gridWidth + 16" 
          :height="gridHeight + 16" 
          fill="none" 
          stroke="#604832"
          stroke-width="2.2" 
          rx="4"
        />

        <!-- 棋盘主网格外框线 -->
        <rect 
          :x="padX" 
          :y="padY" 
          :width="gridWidth" 
          :height="gridHeight" 
          fill="none" 
          stroke="#604832"
          stroke-width="1.8" 
        />

        <!-- 10 条横线 (ranks 0..9) -->
        <g stroke="#604832" stroke-width="1.2">
          <line 
            v-for="r in 10" 
            :key="'hl_' + r"
            :x1="padX" 
            :y1="padY + (r - 1) * cellH" 
            :x2="padX + gridWidth" 
            :y2="padY + (r - 1) * cellH" 
          />
        </g>

        <!-- 9 条竖线 (files 0..8) -->
        <g stroke="#604832" stroke-width="1.2">
          <!-- 左右两边最外竖线贯通整个棋盘 -->
          <line :x1="padX" :y1="padY" :x2="padX" :y2="padY + gridHeight" />
          <line :x1="padX + gridWidth" :y1="padY" :x2="padX + gridWidth" :y2="padY + gridHeight" />

          <!-- 中间 7 条竖线（files 1..7），在楚河汉界处断开 -->
          <template v-for="f in 7" :key="'vl_' + f">
            <!-- 上半区 (视觉 rank 0 到 4) -->
            <line 
              :x1="padX + f * cellW" 
              :y1="padY" 
              :x2="padX + f * cellW" 
              :y2="padY + 4 * cellH" 
            />
            <!-- 下半区 (视觉 rank 5 到 9) -->
            <line 
              :x1="padX + f * cellW" 
              :y1="padY + 5 * cellH" 
              :x2="padX + f * cellW" 
              :y2="padY + gridHeight" 
            />
          </template>
        </g>

        <!-- 九宫斜线（上九宫与下九宫） -->
        <g stroke="#604832" stroke-width="1.2">
          <!-- 上九宫 (视觉 rank 0..2, files 3..5) -->
          <line :x1="padX + 3 * cellW" :y1="padY" :x2="padX + 5 * cellW" :y2="padY + 2 * cellH" />
          <line :x1="padX + 5 * cellW" :y1="padY" :x2="padX + 3 * cellW" :y2="padY + 2 * cellH" />

          <!-- 下九宫 (视觉 rank 7..9, files 3..5) -->
          <line :x1="padX + 3 * cellW" :y1="padY + 7 * cellH" :x2="padX + 5 * cellW" :y2="padY + 9 * cellH" />
          <line :x1="padX + 5 * cellW" :y1="padY + 7 * cellH" :x2="padX + 3 * cellW" :y2="padY + 9 * cellH" />
        </g>

        <!-- 十字星位花点 (物理固定位置) -->
        <g stroke="#604832" stroke-width="1.2" fill="none">
          <template v-for="(star, idx) in starPositions" :key="'star_' + idx">
            <path :d="renderStarMark(star.f, star.r)" />
          </template>
        </g>

        <!-- 楚河 漢界 书法大字 -->
        <g class="river-calligraphy" fill="#704d2b" font-family="'Kaiti', 'STKaiti', 'KaiTi_GB2312', serif" font-weight="bold">
          <text 
            :x="padX + 2 * cellW" 
            :y="padY + 4.5 * cellH + riverFontOffset" 
            text-anchor="middle" 
            :font-size="riverFontSize"
            letter-spacing="10"
          >
            楚 河
          </text>
          <text 
            :x="padX + 6 * cellW" 
            :y="padY + 4.5 * cellH + riverFontOffset" 
            text-anchor="middle" 
            :font-size="riverFontSize"
            letter-spacing="10"
          >
            漢 界
          </text>
        </g>
      </svg>

      <!-- 2. 上一步走棋高亮层 (Highlight Layer) -->
      <div v-if="lastMove" class="highlight-layer">
        <!-- 起点方框 -->
        <div 
          class="last-move-box from-box"
          :style="{
            left: lastMoveFromCoord.x + 'px',
            top: lastMoveFromCoord.y + 'px',
            width: (pieceSize + 4) + 'px',
            height: (pieceSize + 4) + 'px',
          }"
        />
        <!-- 终点方框 -->
        <div 
          class="last-move-box to-box"
          :style="{
            left: lastMoveToCoord.x + 'px',
            top: lastMoveToCoord.y + 'px',
            width: (pieceSize + 4) + 'px',
            height: (pieceSize + 4) + 'px',
          }"
        />
      </div>

      <!-- 3. 将军告警扩散圈 (Check Layer) -->
      <div 
        v-if="inCheckKingPos" 
        class="check-alert-ring"
        :style="{
          left: checkKingCoord.x + 'px',
          top: checkKingCoord.y + 'px',
          width: (pieceSize + 10) + 'px',
          height: (pieceSize + 10) + 'px',
        }"
      />

      <!-- 4. AI 推荐箭头层 (SVG Arrow Layer) -->
      <svg 
        v-if="aiArrowCoord || rankedPoints.length"
        class="arrow-layer-svg"
        :data-move-guide="rankedPoints.length ? 'local' : undefined"
        aria-hidden="true"
        :viewBox="`0 0 ${stageWidth} ${stageHeight}`"
        :width="stageWidth"
        :height="stageHeight"
      >
        <g v-for="point in [...rankedPoints].reverse()" :key="point.move.uci"
          :data-xiangqi-hint-line="point.move.uci" :data-rank="point.rank">
          <path :d="point.path" fill="none" stroke="#fff6df" stroke-width="5.6" stroke-linecap="round" />
          <path :d="point.path" fill="none" :stroke="point.color" stroke-width="3.3" stroke-linecap="round"
            :marker-end="`url(#${guideMarkerId}${point.rank})`" />
        </g>
        <line v-if="aiArrowCoord && !rankedPoints.length"
          :x1="aiArrowCoord.from.x" 
          :y1="aiArrowCoord.from.y" 
          :x2="aiArrowCoord.to.x" 
          :y2="aiArrowCoord.to.y" 
          stroke="#187853"
          stroke-width="4.5" 
          stroke-linecap="round"
          :marker-end="`url(#${arrowId})`"
          stroke-opacity="0.88"
        />
      </svg>

      <div v-if="rankedPoints.length" class="ranked-hint-layer" aria-label="AI 推荐落点">
        <span v-for="point in rankedPoints" :key="point.move.uci" class="ranked-hint"
          :class="{ first: point.rank === 1 }" :data-ai-hint-rank="point.rank"
          :aria-label="`第 ${point.rank} 选：${point.move.notation}`" role="img"
          :style="{ left: point.x+'px', top: point.y+'px', '--hint-color': point.color }">{{ point.rank }}</span>
      </div>

      <!-- One delegated pointer target, not 90 nodes and handlers. -->
      <div v-if="keyboardActive" class="keyboard-cursor" :style="positionStyle(keyboardPos)" aria-hidden="true" />
      <span class="sr-only" aria-live="polite">{{ keyboardActive ? keyboardLabel : '' }}</span>

      <!-- 6. 合法走法落点提示层 (Move Hints Layer) -->
      <div class="move-hint-layer">
        <template v-for="target in legalTargetsList" :key="'target_' + target.file + '_' + target.rank">
          <!-- 目标是空位：金色微脉动落点实心点 -->
          <div 
            v-if="!target.isCapture"
            class="target-empty-dot"
            :style="{
              left: target.x + 'px',
              top: target.y + 'px',
              width: targetDotSize + 'px',
              height: targetDotSize + 'px',
            }"
          />
          <!-- 目标有敌方棋子：红色吃子准星圈 -->
          <div 
            v-else
            class="target-capture-ring"
            :style="{
              left: target.x + 'px',
              top: target.y + 'px',
              width: (pieceSize + 6) + 'px',
              height: (pieceSize + 6) + 'px',
            }"
          />
        </template>
      </div>

      <!-- 7. 棋子渲染层 (Piece Layer) -->
      <div class="piece-layer">
        <div
          v-for="item in piecesList"
          :key="item.piece.id"
          class="piece-anchor"
          :class="{ moving: lastMove?.piece.id === item.piece.id }"
          :style="{
            '--piece-x': item.x + 'px', '--piece-y': item.y + 'px',
            width: pieceSize + 'px', height: pieceSize + 'px',
          }"
        >
          <ChessPiece :piece="item.piece" :is-selected="selectedPos?.file === item.file && selectedPos?.rank === item.rank" />
        </div>
      </div>

    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, useId } from 'vue';
import type { BoardGrid, Move, Position } from '../../core/chess/types';
import { HINT_COLORS, HINT_RANKS } from '../../core/hintOutcomes';
import ChessPiece from './ChessPiece.vue';
import { boardPoint, boardPosition } from '../../core/chess/boardGeometry';

const props = defineProps<{
  grid: BoardGrid;
  selectedPos: Position | null;
  legalTargets: Position[];
  lastMove: Move | null;
  inCheckKingPos: Position | null;
  flipped?: boolean;
  aiArrow?: { from: Position; to: Position } | null;
  rankedHints?: (Move & { rank: number })[];
}>();

const emit = defineEmits<{
  (e: 'select', pos: Position): void;
  (e: 'move', from: Position, to: Position): void;
}>();

// DOM Refs
const shellRef = ref<HTMLElement | null>(null);
const stageRef = ref<HTMLElement | null>(null);
const gridRef = ref<SVGSVGElement | null>(null);
const boardId = useId();
const surfaceId = `${boardId}-surface`;
const arrowId = `${boardId}-arrow`;
const guideMarkerId = `${boardId}-guide-arrow`;
const keyboardActive = ref(false);
const keyboardPos = ref<Position>({ file: 4, rank: 0 });
const keyboardLabel = computed(() => {
  const { file, rank } = keyboardPos.value;
  const piece = props.grid[rank]?.[file];
  return `${String.fromCharCode(97 + file)}${rank}${piece ? (piece.color === 'red' ? ' 红方棋子' : ' 黑方棋子') : ' 空位'}`;
});

// 响应式物理尺寸 (px)
// 默认初始尺寸，在挂载时由 ResizeObserver 动态计算
const stageWidth = ref(540);

// 中国象棋棋盘严格几何比例：
// 横向 8 个间隔，外边距左右各 0.80 格 => 宽度总计 9.6 个步长
// 纵向 9 个间隔，外边距上下各 0.80 格 => 高度总计 10.6 个步长
// 高宽比 = 10.6 / 9.6 ≈ 1.1041667
const STAGE_ASPECT_RATIO = 10.6 / 9.6;
const stageHeight = computed(() => stageWidth.value * STAGE_ASPECT_RATIO);

// 步长与边距计算
const cellStep = computed(() => stageWidth.value / 9.6);
const cellW = computed(() => cellStep.value);
const cellH = computed(() => cellStep.value);
const padX = computed(() => cellStep.value * 0.80);
const padY = computed(() => cellStep.value * 0.80);

// 内网格总尺寸 (8 files x 9 ranks)
const gridWidth = computed(() => 8 * cellW.value);
const gridHeight = computed(() => 9 * cellH.value);

// 棋子直径
const pieceSize = computed(() => Math.round(cellStep.value * 0.88));
const targetDotSize = computed(() => Math.max(12, Math.round(cellStep.value * 0.28)));
const riverFontSize = computed(() => Math.round(cellStep.value * 0.40));
const riverFontOffset = computed(() => Math.round(riverFontSize.value * 0.35));

// 核心中国象棋坐标映射函数
// 将逻辑坐标 (file, rank) [file: 0..8, rank: 0..9] 严格映射为 stage 内部像素中心点
function getCoord(file: number, rank: number) {
  return boardPoint(file, rank, cellStep.value, props.flipped);
}

function positionStyle(pos: Position) {
  const { x, y } = getCoord(pos.file, pos.rank);
  return { left: `${x}px`, top: `${y}px`, width: `${cellStep.value * .93}px`, height: `${cellStep.value * .93}px` };
}

function onBoardClick(event: MouseEvent) {
  const rect = gridRef.value?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return;
  const x = (event.clientX - rect.left) * stageWidth.value / rect.width;
  const y = (event.clientY - rect.top) * stageHeight.value / rect.height;
  const pos = boardPosition(x, y, cellStep.value, props.flipped);
  if (!pos) return;
  keyboardActive.value = false;
  keyboardPos.value = pos;
  stageRef.value?.focus({ preventScroll: true });
  onIntersectionClick(pos.file, pos.rank);
}

function onBoardKey(event: KeyboardEvent) {
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const offsets: Record<string, [number, number]> = {
    ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1],
  };
  const next = offsets[event.key];
  if (!next && event.key !== 'Enter' && event.key !== ' ') return;
  event.preventDefault();
  keyboardActive.value = true;
  const { file, rank } = keyboardPos.value;
  if (!next) {
    if (!event.repeat) onIntersectionClick(file, rank);
    return;
  }
  const direction = props.flipped ? -1 : 1;
  keyboardPos.value = {
    file: Math.max(0, Math.min(8, file + next[0] * direction)),
    rank: Math.max(0, Math.min(9, rank + next[1] * direction)),
  };
}

// 扁平化棋子列表（只渲染盘上实际存在的棋子，中心对齐）
const piecesList = computed(() => {
  const list = [];
  for (let rank = 0; rank < 10; rank++) {
    for (let file = 0; file < 9; file++) {
      const piece = props.grid[rank]?.[file];
      if (piece) {
        const coord = getCoord(file, rank);
        list.push({
          file,
          rank,
          piece,
          x: coord.x,
          y: coord.y,
        });
      }
    }
  }
  return list;
});

// 合法走法落点提示列表
const legalTargetsList = computed(() => {
  return props.legalTargets.map(target => {
    const coord = getCoord(target.file, target.rank);
    const hasPiece = !!props.grid[target.rank]?.[target.file];
    return {
      file: target.file,
      rank: target.rank,
      x: coord.x,
      y: coord.y,
      isCapture: hasPiece,
    };
  });
});

// 上一步走法高亮坐标
const lastMoveFromCoord = computed(() => {
  if (!props.lastMove) return { x: 0, y: 0 };
  return getCoord(props.lastMove.from.file, props.lastMove.from.rank);
});
const lastMoveToCoord = computed(() => {
  if (!props.lastMove) return { x: 0, y: 0 };
  return getCoord(props.lastMove.to.file, props.lastMove.to.rank);
});

// 将军告警坐标
const checkKingCoord = computed(() => {
  if (!props.inCheckKingPos) return { x: 0, y: 0 };
  return getCoord(props.inCheckKingPos.file, props.inCheckKingPos.rank);
});

// AI 推荐走法箭头坐标
const aiArrowCoord = computed(() => {
  if (!props.aiArrow) return null;
  const { from, to } = props.aiArrow;
  return { from: getCoord(from.file, from.rank), to: getCoord(to.file, to.rank) };
});

const rankedPoints = computed(() => (props.rankedHints ?? []).map((move,i,all)=>{
  const start = getCoord(move.from.file,move.from.rank);
  const { x,y } = getCoord(move.to.file,move.to.rank);
  const duplicate = all.slice(0,i).filter(other=>other.to.file===move.to.file&&other.to.rank===move.to.rank).length;
  const distance = Math.hypot(x - start.x, y - start.y) || 1;
  const dx = (x - start.x) / distance, dy = (y - start.y) / distance;
  const inset = Math.min(distance * .42, pieceSize.value * (move.captured ? .50 : .37));
  const x1 = start.x + dx * inset, y1 = start.y + dy * inset;
  const x2 = x - dx * inset, y2 = y - dy * inset;
  const bend = [0, 8, -8, 12][move.rank - 1] ?? 0;
  const path = `M${x1},${y1} Q${(x1+x2)/2-dy*bend},${(y1+y2)/2+dx*bend} ${x2},${y2}`;
  return { x:x+duplicate*12, y:y+duplicate*12, rank:move.rank, move, path, color:HINT_COLORS[move.rank-1] };
}));

// 十字星位花点固定视觉位置 (视觉第 2, 3, 6, 7 行)
const starPositions = [
  // 炮位 (视觉 rank 2 和 rank 7)
  { f: 1, r: 2 }, { f: 7, r: 2 },
  { f: 1, r: 7 }, { f: 7, r: 7 },
  // 兵/卒位 (视觉 rank 3 和 rank 6)
  { f: 0, r: 3 }, { f: 2, r: 3 }, { f: 4, r: 3 }, { f: 6, r: 3 }, { f: 8, r: 3 },
  { f: 0, r: 6 }, { f: 2, r: 6 }, { f: 4, r: 6 }, { f: 6, r: 6 }, { f: 8, r: 6 },
];

function renderStarMark(file: number, visualRank: number): string {
  const cx = padX.value + file * cellW.value;
  const cy = padY.value + visualRank * cellH.value;
  const d = Math.round(cellStep.value * 0.08); // 离交叉点偏移
  const len = Math.round(cellStep.value * 0.14); // 拐角长度
  const paths: string[] = [];

  // 左半边拐角
  if (file > 0) {
    paths.push(`M ${cx - d - len} ${cy - d} L ${cx - d} ${cy - d} L ${cx - d} ${cy - d - len}`);
    paths.push(`M ${cx - d - len} ${cy + d} L ${cx - d} ${cy + d} L ${cx - d} ${cy + d + len}`);
  }
  // 右半边拐角
  if (file < 8) {
    paths.push(`M ${cx + d + len} ${cy - d} L ${cx + d} ${cy - d} L ${cx + d} ${cy - d - len}`);
    paths.push(`M ${cx + d + len} ${cy + d} L ${cx + d} ${cy + d} L ${cx + d} ${cy + d + len}`);
  }

  return paths.join(' ');
}

// 交互响应逻辑
function onIntersectionClick(file: number, rank: number) {
  // 若已选中棋子，检查点击的点是否为合法落点
  if (props.selectedPos) {
    const isTarget = props.legalTargets.some(t => t.file === file && t.rank === rank);
    if (isTarget) {
      emit('move', props.selectedPos, { file, rank });
      return;
    }
  }

  // 否则触发点选
  emit('select', { file, rank });
}

// ResizeObserver 动态响应式尺寸同步（使用 requestAnimationFrame 防抖，杜绝微循环通知）
let resizeObserver: ResizeObserver | null = null;
let rAF: number | null = null;

function updateDimensions() {
  if (!shellRef.value) return;
  // 查找承载棋盘的外层中心容器（.column-center、.replay-board-area、.study-board-area 或其父级容器）
  const host = (shellRef.value.closest('.xiangqi-trial')
    || shellRef.value.closest('.column-center')
    || shellRef.value.closest('.replay-board-area')
    || shellRef.value.closest('.study-board-area')
    || shellRef.value.parentElement?.parentElement 
    || shellRef.value.parentElement) as HTMLElement | null;
  if (!host) return;

  const hostW = host.clientWidth;
  if (host.classList.contains('xiangqi-trial')) {
    if (hostW > 10) stageWidth.value = hostW - 10; // 5px frame on each side
    return;
  }
  const hostH = host.clientHeight;

  // 扣除空间说明：
  // 1. 评估条宽度 20px + 右边距 12px = 32px；实木外框左右 7px*2 = 14px；安全呼吸留白 14px => 总计 60px
  const availW = hostW - 60;
  // 2. 实木外框上下 7px*2 = 14px；评估条底部数值标签高度 28px；上下安全呼吸留白 16px => 总计 58px
  const availH = hostH - (hostH < 380 ? 22 : 58);

  if (availW <= 0 || availH <= 0) return;

  // 按 10.6 / 9.6 严格几何高宽比由可用高度反推最大允许宽度
  const maxWByHeight = availH / STAGE_ASPECT_RATIO;
  let targetW = Math.floor(Math.min(availW, maxWByHeight));

  // Compact desktop windows still need all ten ranks above the transport.
  targetW = Math.max(206, targetW);
  if (targetW !== stageWidth.value) {
    stageWidth.value = targetW;
  }
}

function onResizeNotify() {
  if (rAF) cancelAnimationFrame(rAF);
  rAF = requestAnimationFrame(() => {
    updateDimensions();
  });
}

onMounted(() => {
  updateDimensions();
  const host = (shellRef.value?.closest('.xiangqi-trial')
    || shellRef.value?.closest('.column-center')
    || shellRef.value?.closest('.replay-board-area')
    || shellRef.value?.closest('.study-board-area')
    || shellRef.value?.parentElement?.parentElement 
    || shellRef.value?.parentElement) as HTMLElement | null;

  if (host && typeof ResizeObserver !== 'undefined') {
    resizeObserver = new ResizeObserver(() => {
      onResizeNotify();
    });
    resizeObserver.observe(host);
  }
  window.addEventListener('resize', onResizeNotify);
});

onUnmounted(() => {
  if (rAF) {
    cancelAnimationFrame(rAF);
    rAF = null;
  }
  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }
  window.removeEventListener('resize', onResizeNotify);
});
</script>

<style scoped>
/* 1. 外层 board-shell：负责居中与布局容器，移除 800px 固定上限 */
.board-shell {
  display: flex;
  justify-content: center;
  align-items: flex-start;
  user-select: none;
  box-sizing: border-box;
  padding: 0;
}

/* 2. 内层 board-stage：核心舞台，绝对定位基准容器，带精美胡桃木外框与深色阴影 */
.board-stage {
  position: relative;
  container-type: inline-size;
  border-radius: 3px;
  box-shadow: 
    0 12px 26px -14px #5e472e90,
    inset 0 1px 1px rgba(255, 255, 255, 0.18);
  border: 5px solid #a67b49;
  background: #a67b49;
  box-sizing: content-box;
  overflow: hidden;
}

/* 3. 网格与底色 SVG：100% 贴合 stage */
.board-grid-svg {
  display: block;
  width: 100%;
  height: 100%;
  pointer-events: none;
}

/* 4. 上一步走棋高亮层 */
.highlight-layer {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 5;
}

.last-move-box {
  position: absolute;
  transform: translate(-50%, -50%);
  border-radius: 6px;
  box-sizing: border-box;
}

.from-box {
  border: 2px dashed rgba(212, 175, 55, 0.65);
  background: rgba(212, 175, 55, 0.08);
}

.to-box {
  border: 2.5px solid #347e5e;
  background: rgba(255, 153, 0, 0.14);
  box-shadow: 0 0 8px rgba(255, 153, 0, 0.4);
}

/* 5. 将军预警红圈 */
.check-alert-ring {
  position: absolute;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 3px solid #ff2222;
  background: rgba(255, 0, 0, 0.22);
  pointer-events: none;
  z-index: 6;
  animation: pulseCheck .46s 2 alternate ease-in-out;
}

/* 6. AI 推荐箭头 SVG 层 */
.arrow-layer-svg {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 8;
}

.ranked-hint-layer{position:absolute;inset:0;z-index:18;pointer-events:none}
.ranked-hint{position:absolute;transform:translate(-50%,-50%);width:20px;height:20px;display:grid;place-items:center;border-radius:100%;border:1.5px solid var(--hint-color);background:#fffcf1;color:var(--hint-color);font-size:11px;font-weight:750;line-height:1;box-shadow:0 1px 4px #16291c40}
.ranked-hint.first{color:#fff;background:var(--hint-color);border-color:#fff4d8}

/* 8. 合法走法落点提示层 (Move Hints) */
.move-hint-layer {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 12;
}

.target-empty-dot {
  position: absolute;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  background: #268261;
  animation: pulseTarget .22s ease-out both;
}

.target-capture-ring {
  position: absolute;
  transform: translate(-50%, -50%);
  border-radius: 50%;
  border: 3px dashed #ff3b30;
  animation: pulseTarget .24s ease-out both;
}

/* 9. 棋子层 (Piece Layer) */
.piece-layer {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  pointer-events: none;
  z-index: 15;
}

.piece-anchor {
  position: absolute;
  left: 0;
  top: 0;
  transform: translate3d(var(--piece-x), var(--piece-y), 0) translate(-50%, -50%);
  display: grid;
  place-items: center;
  pointer-events: auto;
  cursor: pointer;
}
.piece-anchor.moving {
  z-index: 1;
  transition: transform 155ms cubic-bezier(.2,.8,.25,1);
}
.board-stage:focus-visible { outline: 2px solid #79d9b8; outline-offset: 3px; }
.keyboard-cursor {
  position: absolute;
  z-index: 16;
  pointer-events: none;
  transform: translate(-50%, -50%);
  border: 2px solid #17664e;
  border-radius: 7px;
}
.sr-only { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }

/* 动画特效 */
@keyframes pulseTarget {
  from { transform: translate(-50%, -50%) scale(.65); opacity: .25; }
  to { transform: translate(-50%, -50%) scale(1); opacity: 1; }
}
@keyframes pulseCheck {
  from { transform: translate(-50%, -50%) scale(.95); opacity: .65; }
  to { transform: translate(-50%, -50%) scale(1.10); opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .piece-anchor, .target-empty-dot, .target-capture-ring, .check-alert-ring {
    animation: none;
    transition: none;
  }
}
</style>
