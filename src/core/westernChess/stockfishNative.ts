import { Channel, invoke } from '@tauri-apps/api/core';
import { parseUciAnalysis, type AnalysisLine } from './stockfishWeb';

export const STOCKFISH_NATIVE_RELEASE = 'https://github.com/official-stockfish/Stockfish/releases/tag/sf_19';
export const STOCKFISH_NATIVE_NAME = 'Stockfish 19 完整版';

export interface NativeSearchOptions {
  startFen?: string;
  threads?: number;
  hashMb?: number;
  moveTimeMs?: number;
  multiPv?: number;
}

export function newStockfishRequestId(): number {
  // Safe-integer across JS/Rust. A module-level sequence keeps same-ms calls distinct.
  request = Math.max(request + 1, Date.now() * 1000);
  return request;
}
let request = 0;
let nativeSlot: Promise<unknown> = Promise.resolve();
type NativeRequest = {started:boolean; cancelled:boolean};
const nativeRequests=new Map<number,NativeRequest>();

export function searchNativeStockfish(
  executable: string,
  moves: string[],
  options: NativeSearchOptions,
  requestId: number,
  onInfo: (uci: string) => void,
): Promise<string> {
  // One Stockfish IPC slot. Manual analysis/opponent requests must not race
  // the asynchronous cancellation and cleanup of a short graph search.
  const entry:NativeRequest={started:false,cancelled:false};
  nativeRequests.set(requestId,entry);
  const result=nativeSlot.then(()=>{
    if(entry.cancelled)throw new DOMException('已取消','AbortError');
    entry.started=true;
    const onInfoChannel = new Channel<string>(line=>{if(!entry.cancelled)onInfo(line);});
    return invoke<string>('chess_stockfish_search', {
      executable: executable.trim().replace(/^"|"$/g, ''),
      moves, options, requestId, onInfo: onInfoChannel,
    });
  }).finally(()=>{nativeRequests.delete(requestId);});
  nativeSlot=result.catch(()=>{});
  return result;
}
export function cancelNativeStockfish(requestId: number): Promise<void> {
  const entry=nativeRequests.get(requestId);
  if(!entry)return Promise.resolve();
  entry.cancelled=true;
  return entry.started ? invoke('chess_stop_stockfish', { requestId }) : Promise.resolve();
}
export function finishNativeStockfish(requestId: number): Promise<void> {
  return invoke('chess_finish_stockfish_search', { requestId });
}

/** Accumulate ordered MultiPV batches; do not splice different search depths together. */
export function newStockfishLineBatch(expected: number) {
  const batches = new Map<number, Map<number, AnalysisLine>>();
  return {
    append(uci: string): boolean {
      const line = parseUciAnalysis(uci);
      if (!line || line.rank <= 0 || line.rank > expected) return false;
      const atDepth = batches.get(line.depth) ?? new Map<number, AnalysisLine>();
      atDepth.set(line.rank,line);
      batches.set(line.depth,atDepth);
      // Keep the current partial depth and a complete predecessor.
      if (atDepth.size === expected) {
        for (const depth of batches.keys()) if (depth < line.depth) batches.delete(depth);
      }
      return true;
    },
    lines(): AnalysisLine[] {
      const sorted = [...batches.entries()].sort(([a],[b])=>b-a);
      const batch = (sorted.find(([,lines])=>lines.size === expected) ?? sorted[0])?.[1];
      return batch ? [...batch.values()].sort((a,b)=>a.rank-b.rank) : [];
    },
  };
}
