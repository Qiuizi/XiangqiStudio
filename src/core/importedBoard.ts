import { Chess, SQUARES } from 'chess.js';
import { shallowRef } from 'vue';
import { newGo, type GoCell, type GoSize } from './go';
import { GOMOKU_SIZE, newGomoku, type GomokuPoint, type GomokuSide, type GomokuStone } from './gomoku';
import { reversiMoves, reversiOther, type ReversiCell, type ReversiColor, type ReversiState } from './reversi';

export type BoardImageGame = 'xiangqi' | 'western' | 'gomoku' | 'go' | 'reversi';
export type ImportedBoard = { game: BoardImageGame; cells: (string|null)[][]; turn: 'light' | 'dark' };
export const importedBoard = shallowRef<ImportedBoard|null>(null);

const stone = (piece: string|null): GoCell => {
  if (piece === null) return 0;
  if (/^(black|b)$/i.test(piece)) return 1;
  if (/^(white|w)$/i.test(piece)) return 2;
  throw new Error('有无法辨认的棋子，请在预览中修正。');
};
function shape(board: ImportedBoard, sizes: readonly number[]) {
  if (!sizes.includes(board.cells.length) || board.cells.some(row => row.length !== board.cells.length))
    throw new Error('棋盘尺寸不符合所选棋种，请重新选择。');
  if (board.turn !== 'light' && board.turn !== 'dark') throw new Error('请选择行棋方。');
}
export function westernPositionFromImage(board: ImportedBoard): Chess {
  shape(board, [8]);
  const rows = board.cells.map((row,y) => {
    let text = '', empty = 0;
    for (const piece of row) {
      if (piece === null) { empty++; continue; }
      if (!/^[PNBRQKpnbrqk]$/.test(piece)) throw new Error('有无法辨认的国际象棋棋子。');
      if ((piece === 'p' || piece === 'P') && (y === 0 || y === 7)) throw new Error('兵不能停在首末横线，请修正。');
      if (empty > 0) { text += empty; empty = 0; }
      text += piece;
    }
    return text + (empty ? empty : '');
  }).join('/');
  if ((rows.match(/K/g)?.length ?? 0) !== 1 || (rows.match(/k/g)?.length ?? 0) !== 1)
    throw new Error('白方和黑方必须各有一个王。');
  const side = board.turn === 'light' ? 'w' : 'b';
  const game = new Chess(rows + ' ' + side + ' - - 0 1');
  const previousKing = SQUARES.find(square => {
    const p = game.get(square);
    return p?.type === 'k' && p.color !== side;
  });
  if (!previousKing || game.isAttacked(previousKing, side)) throw new Error('非行棋方的王正被攻击，请检查行棋方或棋子。');
  return game;
}
export function gomokuPositionFromImage(board: ImportedBoard) {
  shape(board, [GOMOKU_SIZE]);
  const grid: GomokuStone[][] = board.cells.map(row => row.map(stone));
  const wins = new Map<GomokuSide,GomokuPoint[]>();
  let moveCount = 0;
  for (let y=0;y<grid.length;y++) for (let x=0;x<grid.length;x++) {
    const color = grid[y][x];
    if (!color) continue;
    moveCount++;
    for (const [dx,dy] of [[1,0],[0,1],[1,1],[1,-1]]) {
      if (grid[y-dy]?.[x-dx] === color) continue;
      const line: GomokuPoint[] = [];
      for (let i=0;grid[y+dy*i]?.[x+dx*i]===color;i++) line.push({x:x+dx*i,y:y+dy*i});
      if (line.length>=5 && !wins.has(color)) wins.set(color,line);
    }
  }
  if (wins.size>1) throw new Error('双方都已经连成五子，请修正棋盘。');
  const winner = [...wins.keys()][0] ?? (moveCount===GOMOKU_SIZE**2 ? 0 : null);
  return { ...newGomoku(), grid, turn: (board.turn==='dark' ? 1 : 2) as GomokuSide,
    winner, moveCount, winningLine: winner ? wins.get(winner) ?? [] : [] };
}
export function goPositionFromImage(board: ImportedBoard) {
  shape(board, [9,13,19]);
  const size = board.cells.length as GoSize;
  const grid: GoCell[][] = board.cells.map(row => row.map(stone));
  const seen = new Set<number>(), directions = [[1,0],[-1,0],[0,1],[0,-1]];
  for (let y=0;y<size;y++) for (let x=0;x<size;x++) {
    const color=grid[y][x], id=y*size+x;
    if (!color || seen.has(id)) continue;
    const queue=[[x,y]];
    seen.add(id);
    let hasLiberty=false;
    for (const [px,py] of queue) for (const [dx,dy] of directions) {
      const nx=px+dx, ny=py+dy, next=grid[ny]?.[nx], key=ny*size+nx;
      if (next===0) hasLiberty=true;
      if (next===color && !seen.has(key)) { seen.add(key); queue.push([nx,ny]); }
    }
    if (!hasLiberty) throw new Error('棋盘里有无气且尚未提掉的棋块，请修正。');
  }
  const turn: 1|2 = board.turn==='dark' ? 1 : 2;
  return { ...newGo(size), grid, turn, history: [grid.flat().join('')] };
}
export function reversiPositionFromImage(board: ImportedBoard): ReversiState {
  shape(board, [8]);
  const cells: ReversiCell[] = board.cells.flat().map(piece => {
    const color=stone(piece);
    return color===1 ? 'black' : color===2 ? 'white' : null;
  });
  if ([27,28,35,36].some(i=>cells[i]===null)) throw new Error('黑白棋中央四格必须有棋子，请修正。');
  const requested:ReversiColor=board.turn==='dark'?'black':'white';
  const other=reversiOther(requested);
  if (reversiMoves(cells,requested).length) return { board:cells,turn:requested,move:null,skipped:null,finished:false };
  if (reversiMoves(cells,other).length) return { board:cells,turn:other,move:null,skipped:requested,finished:false };
  return { board:cells,turn:requested,move:null,skipped:null,finished:true };
}
/** Null means supported dimensions, pieces, and visible legality. Xiangqi has a dedicated FEN validation. */
export function validateImportedBoard(board: ImportedBoard): string|null {
  try {
    if (board.game==='western') westernPositionFromImage(board);
    if (board.game==='gomoku') gomokuPositionFromImage(board);
    if (board.game==='go') goPositionFromImage(board);
    if (board.game==='reversi') reversiPositionFromImage(board);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : '棋盘无效，请在预览中修正。';
  }
}