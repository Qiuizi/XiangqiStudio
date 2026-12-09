import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { applyUci, chessOutcome, drawClaimOptions, exportPgn, PROMOTIONS, promotionChoices } from '../src/core/westernChess/game';

describe('Western chess standard moves and adjudication', () => {
  it.each(PROMOTIONS)('accepts %s on straight/diagonal promotion for white and black', piece => {
    const white = new Chess('1r2k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(promotionChoices(white, 'a7', 'a8')).toEqual(PROMOTIONS);
    expect(promotionChoices(white, 'a7', 'b8')).toEqual(PROMOTIONS);
    expect(promotionChoices(white, 'a7', 'b7')).toEqual([]);
    applyUci(white, `a7a8${piece}`);
    expect(white.get('a8')).toEqual({ type:piece, color:'w' });
    const black = new Chess('4k3/8/8/8/8/8/p7/1R2K3 b - - 0 1');
    expect(promotionChoices(black, 'a2', 'a1')).toEqual(PROMOTIONS);
    expect(promotionChoices(black, 'a2', 'b1')).toEqual(PROMOTIONS);
    expect(applyUci(black, `a2b1${piece}`).captured).toBe('r');
    expect(black.get('b1')).toEqual({ type:piece, color:'b' });
  });

  it('rejects castling through check, and permits black queenside castle when legal', () => {
    const throughCheck = new Chess('k4r2/8/8/8/8/8/8/4K2R w K - 0 1');
    expect(() => applyUci(throughCheck, 'e1g1')).toThrow();
    const chess = new Chess('r3k3/8/8/8/8/8/8/4K2R b q - 0 1');
    applyUci(chess, 'e8c8');
    expect(chess.get('c8')?.type).toBe('k');
    expect(chess.get('d8')?.type).toBe('r');
  });

  it('rejects en passant while pinned or after the first opportunity', () => {
    const pinned = new Chess('k3r3/8/8/3pP3/8/8/8/4K3 w - d6 0 1');
    expect(() => applyUci(pinned, 'e5d6')).toThrow();
    const chess = new Chess();
    ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'g1f3', 'g8f6'].forEach(m => applyUci(chess,m));
    expect(() => applyUci(chess, 'e5d6')).toThrow();
  });

  it('detects stalemate and common insufficient-material endings', () => {
    expect(chessOutcome(new Chess('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'))).toEqual({ draw:'stalemate' });
    expect(chessOutcome(new Chess('7k/8/6K1/8/8/8/2B5/8 w - - 0 1'))).toEqual({ draw:'insufficient' });
  });

  it('allows repetition to be claimed before or at the third instance, and ends automatically only at the fifth', () => {
    const chess = new Chess(), cycle = ['g1f3','g8f6','f3g1','f6g8'];
    [...cycle, ...cycle.slice(0,3)].forEach(m => applyUci(chess,m));
    const before = chess.fen();
    const choice = drawClaimOptions(chess);
    expect(choice.now).toBeNull();
    expect(choice.intended).toEqual(expect.arrayContaining([expect.objectContaining({ move:expect.objectContaining({lan:'f6g8'}), reason:'threefold' })]));
    expect(chess.fen()).toBe(before);
    applyUci(chess, 'f6g8');
    expect(drawClaimOptions(chess).now).toBe('threefold');
    expect(chessOutcome(chess)).toBeNull();
    expect(exportPgn(chess)).toContain('[Result "*"]');
    expect(exportPgn(chess,'threefold')).toContain('[Result "1/2-1/2"]');
    cycle.forEach(m => applyUci(chess,m));
    expect(chessOutcome(chess)).toBeNull();
    cycle.forEach(m => applyUci(chess,m));
    expect(chessOutcome(chess)).toEqual({draw:'fivefold'});
  });

  it('handles intended/current 50-move claims and mandatory 75-move draw', () => {
    const at = (n:number) => new Chess(`4k3/8/8/8/8/8/P7/R3K3 w - - ${n} 80`);
    const before = at(99);
    expect(drawClaimOptions(before).now).toBeNull();
    expect(drawClaimOptions(before).intended.map(c => c.move.lan)).toContain('a1b1');
    expect(drawClaimOptions(before).intended.map(c => c.move.lan)).not.toContain('a2a3');
    applyUci(before, 'a1b1');
    expect(drawClaimOptions(before).now).toBe('fiftyMoves');
    expect(chessOutcome(before)).toBeNull();
    const automatic = at(149);
    applyUci(automatic, 'a1b1');
    expect(chessOutcome(automatic)).toEqual({draw:'seventyFiveMoves'});
    const mate = new Chess('7k/8/5KQ1/8/8/8/8/8 w - - 149 80');
    applyUci(mate,'g6g7');
    expect(mate.fen()).toContain(' 150 ');
    expect(chessOutcome(mate)).toEqual({winner:'w'});
  });
});
