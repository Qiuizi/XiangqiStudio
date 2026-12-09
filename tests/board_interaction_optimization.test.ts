import { describe, expect, it } from 'vitest';
import { boardPoint, boardPosition } from '../src/core/chess/boardGeometry';
import { XiangqiBoard } from '../src/core/chess/board';
import {
  getAllLegalMoves, getLegalMovesForPosition, getPseudoLegalMoves, hasLegalMove,
  isKingInCheck, simulateMove,
} from '../src/core/chess/rules';

describe('delegated board coordinates', () => {
  it('round-trips all 90 points at three sizes in both orientations', () => {
    for (const step of [26.7, 50, 82.3]) {
      for (const flipped of [false, true]) {
        for (let file = 0; file < 9; file++) {
          for (let rank = 0; rank < 10; rank++) {
            const { x, y } = boardPoint(file, rank, step, flipped);
            expect(boardPosition(x, y, step, flipped)).toEqual({ file, rank });
          }
        }
      }
    }
  });

  it('ignores clicks off the board and accepts clicks near an intersection', () => {
    expect(boardPosition(0, 0, 50)).toBeNull();
    expect(boardPosition(500, 50, 50)).toBeNull();
    expect(boardPosition(40 + 24, 40 + 24, 50)).toEqual({ file: 0, rank: 9 });
    expect(boardPosition(40 + 26, 40 + 26, 50, true)).toEqual({ file: 7, rank: 1 });
  });
});

describe('allocation-light move validation', () => {
  it('matches independent clone-per-candidate checks without mutating the board across 96 plies', () => {
    const board = new XiangqiBoard();
    let seed = 1127;
    for (let ply = 0; ply < 96; ply++) {
      const before = board.getFen();
      const grid = board.grid.map(row => Object.freeze(row.slice()));
      const readOnlyGrid = grid as unknown as typeof board.grid;
      Object.freeze(grid);
      for (const color of ['red', 'black'] as const) {
        let count = 0;
        for (let rank = 0; rank < 10; rank++) {
          for (let file = 0; file < 9; file++) {
            const piece = grid[rank][file];
            if (piece?.color !== color) continue;
            const from = { file, rank };
            const baseline = getPseudoLegalMoves(readOnlyGrid, from).filter(to =>
              !isKingInCheck(simulateMove(readOnlyGrid, from, to), color),
            );
            expect(getLegalMovesForPosition(readOnlyGrid, from)).toEqual(baseline);
            count += baseline.length;
          }
        }
        expect(hasLegalMove(readOnlyGrid, color)).toBe(count > 0);
      }
      expect(board.getFen()).toBe(before);
      const moves = getAllLegalMoves(board.grid, board.activeColor);
      if (!moves.length) { board.reset(); continue; }
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const move = moves[seed % moves.length];
      expect(board.makeMove(move.from, move.to)).not.toBeNull();
    }
  });
});
