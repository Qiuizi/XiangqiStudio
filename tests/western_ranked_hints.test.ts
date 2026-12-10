import { describe, expect, test } from 'vitest';
import { Chess } from 'chess.js';
import { rankedWesternHints, westernHintArrow, westernHintDescription } from '../src/core/westernChess/rankedHints';
import type { AnalysisLine } from '../src/core/westernChess/stockfishWeb';

function line(rank: number, moves: string[]): AnalysisLine {
  return { rank, moves, depth: 12, score: { kind: 'cp', value: 42 } };
}

describe('western chess board recommendations', () => {
  test('retains ordered real legal candidates, without duplicated, malformed or illegal choices', () => {
    expect(rankedWesternHints(new Chess().fen(), [
      line(3, ['g1f3']), line(2, ['e2e5']), line(1, ['e2e4']), line(2, ['e2e4']), line(4, ['a2a3']),
    ])).toEqual([
      { rank: 1, uci: 'e2e4', from: 'e2', to: 'e4', san: 'e4', piece: 'p', color: 'w' },
      { rank: 3, uci: 'g1f3', from: 'g1', to: 'f3', san: 'Nf3', piece: 'n', color: 'w' },
    ]);
  });
  test('multiple promotions to one destination retain separate labels', () => {
    const fen = '7k/P7/8/8/8/8/8/7K w - - 0 1';
    const hints = rankedWesternHints(fen, [line(2, ['a7a8n']), line(1, ['a7a8q'])]);
    expect(hints.map(hint => [hint.rank, hint.to, hint.san])).toEqual([[1, 'a8', 'a8=Q+'], [2, 'a8', 'a8=N']]);
    expect(hints.map(westernHintDescription)).toEqual(['白兵 a7 → a8，升变为后','白兵 a7 → a8，升变为马']);
  });
  test('castle explains the moving king and arrow rotates 180 degrees with the board', () => {
    const fen = 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1';
    const [move] = rankedWesternHints(fen, [line(1,['e1g1'])]);
    expect(westernHintDescription(move)).toBe('白王 e1 → g1，王翼易位');
    const upright=westernHintArrow(move,false), flipped=westernHintArrow(move,true);
    expect(upright.from).toEqual({x:4.5,y:7.5});
    expect(upright.to).toEqual({x:6.5,y:7.5});
    expect(flipped.from).toEqual({x:3.5,y:.5});
    expect(flipped.to).toEqual({x:1.5,y:.5});
    expect(flipped.x1).toBeCloseTo(8-upright.x1);
  });
});
