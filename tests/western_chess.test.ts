import { Chess } from 'chess.js';
import { describe, expect, it } from 'vitest';
import { applyUci, exportPgn, uciHistory, undoDecision } from '../src/core/westernChess/game';

describe('Western chess session', () => {
  it('exports and reloads playable PGN with a correct checkmate result', () => {
    const chess = new Chess();
    ['f2f3', 'e7e5', 'g2g4', 'd8h4'].forEach(move => applyUci(chess, move));
    expect(chess.isCheckmate()).toBe(true);
    const pgn = exportPgn(chess);
    expect(pgn).toContain('[Result "0-1"]');
    const replay = new Chess();
    replay.loadPgn(pgn);
    expect(replay.fen()).toBe(chess.fen());
  });

  it('accepts castling and en passant, but never mutates the position on invalid engine output', () => {
    const chess = new Chess();
    ['e2e4', 'e7e5', 'g1f3', 'g8f6', 'f1c4', 'f8c5', 'e1g1'].forEach(move => applyUci(chess, move));
    expect(chess.get('f1')?.type).toBe('r');
    expect(chess.get('g1')?.type).toBe('k');
    const fen = chess.fen();
    for (const move of ['a7a4', 'h2h4', 'a2a3\nuci', 'a7a6q', '(none)']) {
      expect(() => applyUci(chess, move)).toThrow();
      expect(chess.fen()).toBe(fen);
    }
    chess.reset();
    ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'e5d6'].forEach(move => applyUci(chess, move));
    expect(chess.get('d5')).toBeUndefined();
    expect(chess.get('d6')?.type).toBe('p');
  });

  it('requires an explicit promotion piece and records it in UCI history', () => {
    const chess = new Chess('4k3/P7/8/8/8/8/8/4K3 w - - 0 1');
    expect(() => applyUci(chess, 'a7a8')).toThrow();
    applyUci(chess, 'a7a8n');
    expect(chess.get('a8')?.type).toBe('n');
    expect(uciHistory(chess)).toEqual(['a7a8n']);
  });

  it('undoes one local ply or returns to the previous human turn in engine mode', () => {
    const chess = new Chess();
    applyUci(chess, 'e2e4');
    expect(uciHistory(chess)).toEqual(['e2e4']);
    undoDecision(chess, true);
    expect(uciHistory(chess)).toEqual([]);
    for (const move of ['e2e4', 'e7e5', 'g1f3', 'b8c6']) applyUci(chess, move);
    undoDecision(chess, true);
    expect(uciHistory(chess)).toEqual(['e2e4', 'e7e5']);
    undoDecision(chess, false);
    expect(chess.turn()).toBe('b');
  });
});
