import { describe, expect, test } from 'vitest';
import { Chess } from 'chess.js';
import { rankedWesternHints } from '../src/core/westernChess/rankedHints';
import type { AnalysisLine } from '../src/core/westernChess/stockfishWeb';

function line(rank: number, moves: string[]): AnalysisLine {
  return { rank, moves, depth: 12, score: { kind: 'cp', value: 42 } };
}

describe('western chess board recommendations', () => {
  test('retains ordered real legal candidates, without duplicated, malformed or illegal choices', () => {
    expect(rankedWesternHints(new Chess().fen(), [
      line(3, ['g1f3']), line(2, ['e2e5']), line(1, ['e2e4']), line(2, ['e2e4']), line(4, ['a2a3']),
    ])).toEqual([
      { rank: 1, uci: 'e2e4', from: 'e2', to: 'e4', san: 'e4' },
      { rank: 3, uci: 'g1f3', from: 'g1', to: 'f3', san: 'Nf3' },
    ]);
  });
  test('multiple promotions to one destination retain separate labels', () => {
    const fen = '7k/P7/8/8/8/8/8/7K w - - 0 1';
    const hints = rankedWesternHints(fen, [line(2, ['a7a8n']), line(1, ['a7a8q'])]);
    expect(hints.map(hint => [hint.rank, hint.to, hint.san])).toEqual([[1, 'a8', 'a8=Q+'], [2, 'a8', 'a8=N']]);
  });
});
