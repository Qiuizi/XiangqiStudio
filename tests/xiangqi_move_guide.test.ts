import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it } from 'vitest';
import { XiangqiBoard } from '../src/core/chess/board';
import { chooseMoveGuide } from '../src/core/chess/moveGuide';
import { useGameStore } from '../src/stores/gameStore';

describe('local Xiangqi move guide', () => {
  it('suggests a legal opening move without moving or changing the board', () => {
    const board = new XiangqiBoard();
    const before = board.getFen();
    const guide = chooseMoveGuide(board, null);
    expect(guide?.piece.color).toBe('red');
    expect(guide?.notation).toMatch(/^.{4,}$/);
    expect(board.getLegalMoves(guide!.from)).toContainEqual(guide!.to);
    expect(board.getFen()).toBe(before);
    expect(board.history).toHaveLength(0);
  });

  it('limits guidance to the selected current-side piece and returns no guess for a blocked piece', () => {
    const board = new XiangqiBoard();
    const from = { file: 0, rank: 3 };
    const guide = chooseMoveGuide(board, from);
    expect(guide?.from).toEqual(from);
    expect(guide?.to).toEqual({ file: 0, rank: 4 });
    board.grid[1][0] = board.grid[3][0];
    board.grid[3][0] = null;
    expect(chooseMoveGuide(board, { file: 0, rank: 0 })).toBeNull();
    expect(chooseMoveGuide(board, { file: 0, rank: 9 })).toBeNull();
    expect(chooseMoveGuide(board, { file: 20, rank: 9 })).toBeNull();
  });

  it('does not suggest moves after a game-ending no-capture threshold', () => {
    const board = new XiangqiBoard();
    board.halfMove = 120;
    expect(chooseMoveGuide(board, null)).toBeNull();
  });

  it('works with no engine, updates after each move or selection, and can be hidden independently', async () => {
    setActivePinia(createPinia());
    const game = useGameStore();
    await game.newGame('pvp');
    expect(game.isEngineReady).toBe(false);
    expect(game.moveGuide).toBeNull();
    game.toggleMoveGuide();
    expect(game.moveGuide?.piece.color).toBe('red');
    const from = { file: 0, rank: 3 };
    game.selectSquare(from);
    expect(game.moveGuide?.from).toEqual(from);
    expect(game.moveGuide?.to).toEqual({ file: 0, rank: 4 });
    game.makeUserMove(from, game.moveGuide!.to);
    expect(game.moveGuide?.piece.color).toBe('black');
    await game.undo();
    expect(game.moveGuide?.piece.color).toBe('red');
    game.toggleMoveGuide();
    expect(game.moveGuide).toBeNull();
    expect(game.autoAnalysis).toBe(false);
  });
});
