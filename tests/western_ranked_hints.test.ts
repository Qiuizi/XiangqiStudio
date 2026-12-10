import { describe, expect, test } from 'vitest';
import { Chess } from 'chess.js';
import { sharesWesternHintRay, rankedWesternHints, westernHintArrow, westernHintDescription } from '../src/core/westernChess/rankedHints';
import { parseUciAnalysis } from '../src/core/westernChess/stockfishWeb';
import { hintWinPercent } from '../src/core/hintOutcomes';
import type { AnalysisLine } from '../src/core/westernChess/stockfishWeb';

function line(rank: number, moves: string[]): AnalysisLine {
  return { rank, moves, depth: 12, score: { kind: 'cp', value: 42 } };
}

describe('western chess board recommendations', () => {
  test('retains ordered real legal candidates, without duplicated, malformed or illegal choices', () => {
    expect(rankedWesternHints(new Chess().fen(), [
      line(3, ['g1f3']), line(2, ['e2e5']), line(1, ['e2e4']), line(2, ['e2e4']), line(5, ['a2a3']),
    ])).toEqual([
      { rank: 1, uci: 'e2e4', from: 'e2', to: 'e4', san: 'e4', piece: 'p', color: 'w' },
      { rank: 3, uci: 'g1f3', from: 'g1', to: 'f3', san: 'Nf3', piece: 'n', color: 'w' },
    ]);
  });
  test('keeps candidate four and uses the real WDL from the moving side, not score', () => {
    const parsed = parseUciAnalysis('info depth 18 multipv 4 score cp 42 wdl 13 951 36 pv a2a3');
    expect(parsed?.wdl).toEqual([13,951,36]);
    expect(rankedWesternHints(new Chess().fen(), [parsed!])[0]).toMatchObject({ rank:4, winPercent:1.3 });
    expect(hintWinPercent([0,1000,0])).toBe(0);
    expect(hintWinPercent([30,30,30])).toBeNull();
    expect(hintWinPercent(undefined)).toBeNull();
    expect(parseUciAnalysis('info depth 18 score cp 42 lowerbound wdl 13 951 36 pv a2a3')).toBeNull();
  });
  test('multiple promotions to one destination retain separate labels', () => {
    const fen = '7k/P7/8/8/8/8/8/7K w - - 0 1';
    const hints = rankedWesternHints(fen, [line(2, ['a7a8n']), line(1, ['a7a8q'])]);
    expect(hints.map(hint => [hint.rank, hint.to, hint.san])).toEqual([[1, 'a8', 'a8=Q+'], [2, 'a8', 'a8=N']]);
    expect(hints.map(westernHintDescription)).toEqual(['白兵 a7 → a8，升变为后','白兵 a7 → a8，升变为马']);
  });
  test('splits pawn moves sharing a ray but not different pieces', () => {
    const [one,two,other] = rankedWesternHints(new Chess().fen(), [line(1,['e2e3']),line(2,['e2e4']),line(3,['d2d4'])]);
    expect(sharesWesternHintRay(one,two)).toBe(true);
    expect(sharesWesternHintRay(two,other)).toBe(false);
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
