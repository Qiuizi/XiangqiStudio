import { describe, expect, it } from 'vitest';
import {
  analyzeGomoku, chooseGomokuMove, GOMOKU_SIZE, newGomoku, playGomoku, type GomokuState,
} from '../src/core/gomoku';

function play(moves: readonly (readonly [number, number])[], start = newGomoku()) {
  return moves.reduce((state, [x, y]) => {
    const next = playGomoku(state, x, y);
    if (!next) throw new Error(`illegal test move ${x},${y}`);
    return next;
  }, start);
}

describe('freestyle gomoku', () => {
  it('opens on 15×15, rejects illegal coordinates and leaves previous states unchanged', () => {
    const empty = newGomoku();
    expect(empty.grid).toHaveLength(GOMOKU_SIZE);
    expect(empty.grid.every(row => row.length === GOMOKU_SIZE)).toBe(true);
    expect(chooseGomokuMove(empty)).toEqual({ x: 7, y: 7 });
    const after = playGomoku(empty, 7, 7)!;
    expect(after.grid[7][7]).toBe(1);
    expect(empty.grid[7][7]).toBe(0);
    expect(after.turn).toBe(2);
    expect(after.lastMove).toEqual({ x: 7, y: 7 });
    for (const [x, y] of [[7, 7], [-1, 0], [0, 15], [0.1, 6], [NaN, 3]]) {
      expect(playGomoku(after, x, y)).toBeNull();
    }
  });

  it.each([[1, 0], [0, 1], [1, 1], [1, -1]])('wins in direction (%s,%s)', (dx, dy) => {
    const moves: [number, number][] = [];
    for (let i = 0; i < 5; i++) {
      moves.push([1 + dx * i, 5 + dy * i]);
      if (i < 4) moves.push([7 + 2 * i, 14]);
    }
    const won = play(moves);
    expect(won.winner).toBe(1);
    expect(won.winningLine).toHaveLength(5);
    expect(playGomoku(won, 14, 12)).toBeNull();
    expect(chooseGomokuMove(won)).toBeNull();
  });

  it('allows overlines in freestyle mode', () => {
    const first = play([[0, 0], [0, 14], [1, 0], [2, 14], [2, 0], [4, 14],
      [4, 0], [6, 14], [5, 0], [8, 14]]);
    const overline = playGomoku(first, 3, 0)!;
    expect(overline.winner).toBe(1);
    expect(overline.winningLine).toHaveLength(6);
  });

  it('records a draw when a full board has no five through the final move', () => {
    const state = newGomoku();
    // The 1100 diagonal bands have no runs of five in any of the four directions.
    const grid = state.grid.map((row, y) => row.map((_, x) =>
      (x === 14 && y === 14 ? 0 : (x + 2 * y) % 4 < 2 ? 1 : 2)));
    const board: GomokuState = { ...state, grid, moveCount: 224, turn: 2 };
    expect(playGomoku(board, 14, 14)?.winner).toBe(0);
  });

  it('blocks the only opposing win and takes an immediate win ahead of defense', () => {
    const threat = play([[0, 0], [0, 4], [1, 0], [2, 4], [2, 0], [4, 4], [3, 0]]);
    expect(chooseGomokuMove(threat)).toEqual({ x: 4, y: 0 });
    const both = play([[0, 0], [0, 6], [1, 0], [1, 6], [2, 0], [2, 6], [3, 0], [3, 6]], newGomoku());
    const whiteToMove: GomokuState = { ...both, turn: 2 };
    expect(chooseGomokuMove(whiteToMove)).toEqual({ x: 4, y: 6 });
    expect(playGomoku(whiteToMove, 4, 6)?.winner).toBe(2);
  });
});

describe('gomoku candidate analysis', () => {
  it('ranks the only legal tactical defense first without mutating the input', () => {
    const position = play([[0, 0], [0, 4], [1, 0], [2, 4], [2, 0], [4, 4], [3, 0]]);
    const before = JSON.stringify(position);
    const candidates = analyzeGomoku(position);
    expect(candidates[0]).toEqual({ x: 4, y: 0, score: expect.any(Number) });
    expect(candidates.every(({ x, y }, i) =>
      position.grid[y][x] === 0 && (i === 0 || candidates[i - 1].score >= candidates[i].score))).toBe(true);
    expect(JSON.stringify(position)).toBe(before);
    expect(position.history.at(-1)).toEqual(position.lastMove);
  });
});
