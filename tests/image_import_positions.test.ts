import { describe, expect, it } from 'vitest';
import { playGo } from '../src/core/go';
import { playGomoku } from '../src/core/gomoku';
import { placeReversi, reversiMoves } from '../src/core/reversi';
import {
  goPositionFromImage, gomokuPositionFromImage, reversiPositionFromImage,
  validateImportedBoard, westernPositionFromImage, type ImportedBoard,
} from '../src/core/importedBoard';

function empty(game: ImportedBoard['game'], size: number, turn: ImportedBoard['turn']='dark'):ImportedBoard {
  return {game,turn,cells:Array.from({length:size},()=>Array<string|null>(size).fill(null))};
}

describe('confirmed image positions', () => {
  it('loads Western chess with unknown castle rights, clocks and en passant removed', () => {
    const result=empty('western',8,'light');
    result.cells[0][4]='k';result.cells[7][4]='K';result.cells[7][7]='R';result.cells[6][4]='P';
    expect(validateImportedBoard(result)).toBeNull();
    const game=westernPositionFromImage(result);
    expect(game.fen()).toBe('4k3/8/8/8/8/8/4P3/4K2R w - - 0 1');
    expect(game.history()).toEqual([]);
    expect(game.moves()).not.toContain('O-O');
    game.move('e4');
    expect(game.history()).toEqual(['e4']);
    result.cells[0][4]=null;
    expect(validateImportedBoard(result)).toMatch(/各有一个王/);
    result.cells[6][3]='k';
    expect(validateImportedBoard(result)).toMatch(/非行棋方/);
  });
  it('starts Go history at the visible board and permits real captures afterward', () => {
    const result=empty('go',13);
    result.cells[0][0]='white';result.cells[0][1]='black';
    const game=goPositionFromImage(result);
    expect(game.history).toEqual([game.grid.flat().join('')]);
    expect(game.moves).toEqual([]);
    expect(game.captures).toEqual({1:0,2:0});
    const next=playGo(game,0,1)!;
    expect(next.grid[0][0]).toBe(0);
    expect(next.captures[1]).toBe(1);
    result.cells[1][0]='black';
    expect(validateImportedBoard(result)).toMatch(/无气/);
  });
  it('preserves Gomoku stones and recognizes terminal wins without inventing previous moves', () => {
    const result=empty('gomoku',15,'light');
    for(let x=1;x<=4;x++)result.cells[0][x]='white';
    const game=gomokuPositionFromImage(result);
    expect(game.history).toEqual([]);
    expect(game.moveCount).toBe(4);
    expect(game.turn).toBe(2);
    expect(playGomoku(game,5,0)?.winner).toBe(2);
    result.cells[0][5]='white';
    expect(gomokuPositionFromImage(result).winningLine).toHaveLength(5);
    for(let x=1;x<=5;x++)result.cells[1][x]='black';
    expect(validateImportedBoard(result)).toMatch(/双方/);
  });
  it('loads Reversi orientation and flips from the photographed position without a prior move', () => {
    const result=empty('reversi',8);
    result.cells[3][3]='white';result.cells[4][4]='white';
    result.cells[3][4]='black';result.cells[4][3]='black';
    const game=reversiPositionFromImage(result);
    expect(game.move).toBeNull();
    expect(reversiMoves(game.board,'black')).toHaveLength(4);
    expect(placeReversi(game,19)?.board[27]).toBe('black');
    const filled=empty('reversi',8);
    filled.cells=filled.cells.map(row=>row.map(()=> 'black'));
    expect(reversiPositionFromImage(filled).finished).toBe(true);
  });
});