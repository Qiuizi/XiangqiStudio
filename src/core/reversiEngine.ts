import { invoke, isTauri } from '@tauri-apps/api/core';
import type { ReversiCandidate } from './reversiSearch';

export const EGAROUCID_PATH_STORAGE_KEY = 'cel-egaroucid-path';

export interface NativeReversiAnalysis {
  readonly move: number | null;
  /** Egaroucid's estimated final disc difference, always from black's perspective. */
  readonly score: number | null;
  readonly candidates: readonly ReversiCandidate[];
}

type Color = 'black' | 'white';
let nextRequest = 0;
const requestPrefix = globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36);

export async function runNativeReversiAnalysis(
  board: ReadonlyArray<Color | null>,
  turn: Color,
  executable: string,
  level: number,
  signal: AbortSignal,
  timeoutMs?: number,
  candidateCount = 1,
): Promise<NativeReversiAnalysis> {
  signal.throwIfAborted();
  if (!isTauri()) throw new Error('本机 Egaroucid 只能在桌面版使用。');
  if (board.length !== 64 || board.some(cell => cell !== 'black' && cell !== 'white' && cell !== null)) {
    throw new Error('这不是有效的 8 路黑白棋棋盘。');
  }
  const encoded = board.map(cell => cell === 'black' ? 'B' : cell === 'white' ? 'W' : '-').join('');
  const id = `${requestPrefix}-${++nextRequest}`;
  const abort = () => { void invoke('egaroucid_cancel', { requestId: id }).catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  try {
    const result = await invoke<NativeReversiAnalysis>('egaroucid_analyze', {
      executable, board: encoded, side: turn, level, timeoutMs, candidateCount, requestId: id,
    });
    signal.throwIfAborted();
    return result;
  } catch (error) {
    signal.throwIfAborted();
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
  }
}
