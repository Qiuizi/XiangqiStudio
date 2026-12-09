import { GOMOKU_SIZE, type GomokuPoint, type GomokuState } from './gomoku';

const ENGINE_FILE = 'rapfi-single-simd128';
const ENABLED_ASSETS = ['js', 'wasm', 'data'];

function getBaseUrl() {
  return new URL('engines/rapfi/', new URL(import.meta.env.BASE_URL, document.baseURI)).href;
}

/** Checks for an opt-in self-hosted install, without downloading an engine or board data. */
export async function canUseRapfi(signal?: AbortSignal): Promise<boolean> {
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined' ||
      typeof document === 'undefined') return false;
  try {
    const base = getBaseUrl();
    return (await Promise.all(ENABLED_ASSETS.map(async suffix => {
      const response = await fetch(`${base}${ENGINE_FILE}.${suffix}`, {
        method: 'HEAD', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', signal,
      });
      return response.ok && !response.headers.get('content-type')?.startsWith('text/html');
    }))).every(Boolean);
  } catch {
    return false;
  }
}

export function rapfiBoardCommand(state: GomokuState): string {
  if (state.winner !== null) throw new Error('棋局已结束。');
  if (state.history.length !== state.moveCount || state.history.length >= GOMOKU_SIZE ** 2 ||
      state.turn !== (state.moveCount % 2 === 0 ? 1 : 2)) {
    throw new Error('棋谱与当前五子棋局面不一致。');
  }
  if (!state.history.length) return 'BEGIN';
  const seen = new Set<number>();
  const moves = state.history.map(({ x, y }, ply) => {
    const side = ply % 2 === 0 ? 1 : 2;
    if (!Number.isInteger(x) || x < 0 || x >= GOMOKU_SIZE ||
        !Number.isInteger(y) || y < 0 || y >= GOMOKU_SIZE ||
        state.grid[y]?.[x] !== side || seen.has(y * GOMOKU_SIZE + x)) {
      throw new Error('棋谱包含无效的五子棋走法。');
    }
    seen.add(y * GOMOKU_SIZE + x);
    return `${x},${y},${side === state.turn ? 1 : 2}`;
  });
  return ['BOARD', ...moves, 'DONE'].join('\n');
}

interface RapfiReply { move?: unknown; error?: string }

export function parseRapfiMove(value: unknown, state: GomokuState): GomokuPoint | null {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,2}),(\d{1,2})$/);
  if (!match) return null;
  const x = Number(match[1]);
  const y = Number(match[2]);
  return x < GOMOKU_SIZE && y < GOMOKU_SIZE && state.grid[y]?.[x] === 0 ? { x, y } : null;
}

let rapfiWorker: Worker | null = null;
let active = false;

export function requestRapfiMove(
  state: GomokuState,
  { signal, timeMs = 650 }: { signal?: AbortSignal; timeMs?: number } = {},
): Promise<GomokuPoint> {
  if (signal?.aborted) return Promise.reject(new DOMException('已取消 Rapfi 搜索。', 'AbortError'));
  if (active) return Promise.reject(new Error('上一条 Rapfi 搜索尚未结束。'));
  let worker: Worker;
  let command: string;
  let base: string;
  try {
    command = rapfiBoardCommand(state);
    base = getBaseUrl();
    worker = rapfiWorker ??= new Worker(new URL('./gomokuRapfi.worker.ts', import.meta.url));
  } catch (error) {
    return Promise.reject(error);
  }
  const budget = Number.isFinite(timeMs) ? Math.min(2500, Math.max(150, Math.round(timeMs))) : 650;
  active = true;
  return new Promise((resolve, reject) => {
    const finish = (error: Error | null, point?: GomokuPoint) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      active = false;
      if (error) {
        worker.terminate();
        if (rapfiWorker === worker) rapfiWorker = null;
        reject(error);
      } else if (point) {
        resolve(point);
      }
    };
    const onAbort = () => finish(new DOMException('已取消 Rapfi 搜索。', 'AbortError'));
    const timer = setTimeout(() => finish(new Error('Rapfi Web 加载或搜索超时。')), 40_000);
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.onerror = () => finish(new Error('Rapfi Web 无法启动，请检查引擎文件和浏览器的 WASM SIMD 支持。'));
    worker.onmessageerror = () => finish(new Error('Rapfi Web 返回了无法解析的消息。'));
    worker.onmessage = ({ data }: MessageEvent<RapfiReply>) => {
      if (data.error) {
        finish(new Error(data.error));
        return;
      }
      const move = parseRapfiMove(data.move, state);
      if (!move) {
        finish(new Error('Rapfi Web 返回了非法落点。'));
        return;
      }
      finish(null, move);
    };
    try {
      worker.postMessage({ command, budget, base });
    } catch {
      finish(new Error('无法把棋局传给 Rapfi Web。'));
    }
  });
}
