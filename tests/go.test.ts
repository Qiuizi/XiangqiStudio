import { describe, expect, it } from 'vitest';
import { analyzeGo, chooseGoMove, groupAt, newGo, passGo, playGo, scoreGo, type GoState } from '../src/core/go';

function moves(seq: [number, number][], state = newGo()): GoState {
  for (const [x, y] of seq) {
    const next = playGo(state, x, y);
    if (!next) throw new Error('illegal fixture ' + [x, y] + ' on ply ' + (state.moveCount + 1));
    state = next;
  }
  return state;
}

describe('Go rules', () => {
  it('starts Black on all three board sizes and rejects invalid or occupied locations', () => {
    for (const size of [9, 13, 19] as const) {
      const board = newGo(size);
      expect(board.turn).toBe(1);
      expect(board.grid).toHaveLength(size);
      expect(board.grid.every(row => row.length === size && row.every(c => c === 0))).toBe(true);
      expect(playGo(board, size, 0)).toBeNull();
      expect(playGo(board, 1.5, 0)).toBeNull();
      const after = moves([[0, 0]], board);
      expect(board.grid[0][0]).toBe(0);
      expect(after.turn).toBe(2);
      expect(playGo(after, 0, 0)).toBeNull();
    }
  });

  it('captures a connected chain and retains immutable history', () => {
    const start = moves([[0, 1], [0, 0], [2, 0], [1, 0]]);
    expect(groupAt(start.grid, 0, 0)).toEqual([{ x: 0, y: 0 }, { x: 1, y: 0 }]);
    const after = playGo(start, 1, 1)!;
    expect(after.captures[1]).toBe(2);
    expect(after.grid[0].slice(0, 3)).toEqual([0, 0, 1]);
    expect(start.grid[0].slice(0, 3)).toEqual([2, 2, 1]);
    expect(start.history.length).toBe(5);
    expect(after.history.length).toBe(6);
  });

  it('rejects suicide but allows a move whose capture creates new liberties', () => {
    const suicide = moves([[1, 0], [8, 8], [0, 1]]);
    expect(playGo(suicide, 0, 0)).toBeNull();
    const capture = moves([[1, 0], [2, 0], [8, 8], [1, 1], [0, 1]]);
    const black = passGo(capture)!;
    // White has surrounded (1,0); placing Black at (0,0) would not capture because
    // White still has liberties. Verify the distinct capture case with a ko fixture below.
    expect(black.turn).toBe(1);
    const ko = moves([[1, 1], [2, 1], [3, 1], [1, 2], [2, 0], [3, 2], [7, 7], [2, 3]]);
    const placed = playGo(ko, 2, 2)!;
    expect(placed.captures[1]).toBe(1);
    expect(placed.grid[1][2]).toBe(0);
  });

  it('enforces positional superko and allows a recapture after the board changes', () => {
    const pre = moves([[1, 1], [2, 1], [3, 1], [1, 2], [2, 0], [3, 2], [7, 7], [2, 3]]);
    const ko = moves([[2, 2]], pre);
    expect(playGo(ko, 2, 1)).toBeNull();
    const changed = moves([[7, 6], [8, 7]], ko);
    const recapture = playGo(changed, 2, 1)!;
    expect(recapture.grid[2][2]).toBe(0);
    expect(recapture.captures[2]).toBe(1);
    // The check must consult older positions, not merely the immediately previous one.
    expect(playGo({ ...pre, history: [ko.history.at(-1)!, ...pre.history] }, 2, 2)).toBeNull();
  });

  it('resets a single pass on placement and ends after two consecutive passes', () => {
    const start = newGo();
    const one = passGo(start)!;
    expect(one.passes).toBe(1);
    expect(one.history).toBe(start.history);
    expect(one.winner).toBeNull();
    expect(playGo(one, 0, 0)?.passes).toBe(0);
    const done = passGo(one)!;
    expect(done.winner).toBe(2);
    expect(done.score).toMatchObject({ black: 0, white: 7.5, neutral: 81 });
    expect(passGo(done)).toBeNull();
    expect(playGo(done, 0, 0)).toBeNull();
    expect(chooseGoMove(done)).toBeNull();
  });

  it('counts stones plus single-color empty regions, not neutral areas; adds White komi', () => {
    const grid = [[0, 1, 0], [1, 0, 2], [0, 2, 0]] as const;
    expect(scoreGo(grid)).toEqual({
      black: 3, white: 10.5, blackStones: 2, whiteStones: 2,
      blackTerritory: 1, whiteTerritory: 1, neutral: 3, komi: 7.5,
    });
  });

  it('produces deterministic, legal bot moves and takes an immediate two-stone capture', () => {
    const board = moves([[0, 1], [0, 0], [2, 0], [1, 0]]);
    expect(chooseGoMove(board)).toEqual({ x: 1, y: 1 });
    const candidates = analyzeGo(board, 3);
    expect(candidates).toHaveLength(3);
    expect(candidates[0]).toMatchObject({ x: 1, y: 1, captured: 2 });
    expect(candidates.every(({ x, y }, i) => playGo(board, x, y) && (i === 0 || candidates[i].score <= candidates[i - 1].score))).toBe(true);
    const large = newGo(19);
    const move = chooseGoMove(large)!;
    expect(move).toEqual(chooseGoMove(large));
    expect(playGo(large, move.x, move.y)).not.toBeNull();
  });

  it('retains the real move order including passes for external analysis', () => {
    const one = moves([[2, 2]]);
    const two = passGo(one)!;
    const three = moves([[5, 5]], two);
    expect(three.moves).toEqual([{ x: 2, y: 2 }, null, { x: 5, y: 5 }]);
    expect(one.moves).toEqual([{ x: 2, y: 2 }]);
  });
});
