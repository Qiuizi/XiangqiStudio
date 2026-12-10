export type ReversiColor = 'black' | 'white';
export type ReversiCell = ReversiColor | null;
export type ReversiBoard = readonly ReversiCell[];
export type ReversiMove = { index: number; side: ReversiColor; flips: readonly number[] };
export type ReversiState = {
  board: ReversiBoard;
  turn: ReversiColor;
  move: ReversiMove | null;
  skipped: ReversiColor | null;
  finished: boolean;
};

export const reversiOther = (side: ReversiColor): ReversiColor => side === 'black' ? 'white' : 'black';
const directions = [-1, 0, 1].flatMap(dy => [-1, 0, 1].filter(dx => dx || dy).map(dx => [dx, dy] as const));
const rays = Array.from({length: 64}, (_, index) => directions.map(([dx, dy]) => {
  const ray: number[] = [];
  for (let x = index % 8 + dx, y = Math.floor(index / 8) + dy; x >= 0 && x < 8 && y >= 0 && y < 8; x += dx, y += dy) {
    ray.push(y * 8 + x);
  }
  return ray;
}));
export function reversiCoordinate(index: number): string {
  return String.fromCharCode(65 + index % 8) + (1 + Math.floor(index / 8));
}
export function createReversi(): ReversiState {
  const board = Array<ReversiCell>(64).fill(null);
  board[27] = board[36] = 'white';
  board[28] = board[35] = 'black';
  return { board, turn: 'black', move: null, skipped: null, finished: false };
}
export function reversiFlips(board: ReversiBoard, side: ReversiColor, index: number): number[] {
  if (!Number.isInteger(index) || index < 0 || index > 63 || board[index] !== null) return [];
  const other = reversiOther(side);
  const flips: number[] = [];
  for (const ray of rays[index]) {
    let i = 0;
    while (board[ray[i]] === other) i++;
    if (i && board[ray[i]] === side) {
      for (let f = 0; f < i; f++) flips.push(ray[f]);
    }
  }
  return flips;
}
export function reversiMoves(board: ReversiBoard, side: ReversiColor): ReversiMove[] {
  const moves: ReversiMove[] = [];
  for (let i = 0; i < 64; i++) {
    if (board[i] !== null) continue;
    const flips = reversiFlips(board, side, i);
    if (flips.length) moves.push({index: i, side, flips});
  }
  return moves;
}
export function applyReversiMove(board: ReversiBoard, move: ReversiMove): ReversiCell[] {
  const next = board.slice();
  next[move.index] = move.side;
  for (const i of move.flips) next[i] = move.side;
  return next;
}
export function placeReversi(state: ReversiState, index: number): ReversiState | null {
  if (state.finished) return null;
  const flips = reversiFlips(state.board, state.turn, index);
  if (!flips.length) return null;
  const move = {index, side:state.turn, flips};
  const board = applyReversiMove(state.board, move);
  const other = reversiOther(state.turn);
  if (reversiMoves(board, other).length) return {board, turn: other, move, skipped: null, finished: false};
  if (reversiMoves(board, state.turn).length) return {board, turn: state.turn, move, skipped: other, finished: false};
  return {board, turn: other, move, skipped: null, finished: true};
}
export function countReversi(board: ReversiBoard) {
  let black = 0, white = 0;
  for (const piece of board) {
    if (piece === 'black') black++;
    else if (piece === 'white') white++;
  }
  return {black, white, empty:64-black-white, difference:black-white};
}
