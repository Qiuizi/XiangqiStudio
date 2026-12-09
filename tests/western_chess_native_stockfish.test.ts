import { describe, expect, it } from 'vitest';
import { newStockfishLineBatch, newStockfishRequestId } from '../src/core/westernChess/stockfishNative';

describe('native Stockfish adapter', () => {
  it('retains coherent ordered MultiPV lines even while the next depth is incomplete', () => {
    const batch = newStockfishLineBatch(2);
    batch.append('info depth 10 multipv 2 score cp 41 pv e2e4 e7e5');
    batch.append('info depth 10 multipv 1 score cp 42 pv d2d4 d7d5');
    batch.append('info depth 11 multipv 1 score cp 43 pv d2d4 g8f6');
    batch.append('info depth 11 multipv 2 score cp 40 upperbound pv e2e4 e7e5');
    expect(batch.lines().map(line => [line.depth,line.rank,line.score.value])).toEqual([[10,1,42],[10,2,41]]);
    batch.append('info depth 11 multipv 2 score cp 41 pv e2e4 e7e5');
    expect(batch.lines().map(line => [line.depth,line.rank,line.score.value])).toEqual([[11,1,43],[11,2,41]]);
  });

  it('creates unique safe-integer request IDs for interleaved desktop analysis and play', () => {
    const ids = Array.from({length:1000}, () => newStockfishRequestId());
    expect(ids.every(Number.isSafeInteger)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
  });
});
