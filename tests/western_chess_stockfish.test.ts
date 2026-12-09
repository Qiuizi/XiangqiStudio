import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { analysisSan, formatAnalysisScore, parseUciAnalysis } from '../src/core/westernChess/stockfishWeb';

describe('browser Stockfish UCI analysis output', () => {
  it('reads ranked exact MultiPV output, including promotion', () => {
    expect(parseUciAnalysis('info depth 16 seldepth 17 multipv 2 score cp -29 nodes 80000 pv e2e4 e7e5')).toEqual({
      rank:2, depth:16, score:{ kind:'cp', value:-29 }, moves:['e2e4','e7e5'],
    });
    expect(parseUciAnalysis('info depth 18 multipv 1 score mate -3 pv b7a8n h8g7')?.moves[0]).toBe('b7a8n');
  });
  it('does not display search bounds, non-PV progress, or invalid moves as exact scores', () => {
    for (const line of [
      'bestmove a2a4 ponder e7e5',
      'info depth 18 currmove e2e4',
      'info depth 18 score cp 50 lowerbound pv e2e4',
      'info depth 18 score cp 50 pv e2e4 (none)',
    ]) expect(parseUciAnalysis(line)).toBeNull();
  });
  it('normalizes score to white perspective and renders legally replayable SAN', () => {
    expect(formatAnalysisScore({kind:'cp',value:29}, 'b')).toBe('-0.29');
    expect(formatAnalysisScore({kind:'mate',value:-3}, 'b')).toBe('白方 3 步将杀');
    expect(analysisSan(new Chess().fen(), ['e2e4','e7e5','g1f3','a8b7','f1c4'])).toEqual(['e4','e5','Nf3']);
  });
});
