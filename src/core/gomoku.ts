export const GOMOKU_SIZE = 15;
export type GomokuSide = 1 | 2;
export type GomokuStone = 0 | GomokuSide;
export type GomokuPoint = { x: number; y: number };

export interface GomokuState {
  grid: GomokuStone[][];
  turn: GomokuSide;
  winner: GomokuStone | null;
  lastMove: GomokuPoint | null;
  moveCount: number;
  winningLine: GomokuPoint[];
}

const DIRECTIONS = [[1, 0], [0, 1], [1, 1], [1, -1]] as const;

export function newGomoku(): GomokuState {
  return {
    grid: Array.from({ length: GOMOKU_SIZE }, () => Array<GomokuStone>(GOMOKU_SIZE).fill(0)),
    turn: 1,
    winner: null,
    lastMove: null,
    moveCount: 0,
    winningLine: [],
  };
}

function other(side: GomokuSide): GomokuSide {
  return side === 1 ? 2 : 1;
}

function inside(x: number, y: number) {
  return x >= 0 && x < GOMOKU_SIZE && y >= 0 && y < GOMOKU_SIZE;
}

function stoneAt(grid: GomokuStone[][], x: number, y: number) {
  return inside(x, y) ? grid[y][x] : undefined;
}

function run(
  grid: GomokuStone[][], x: number, y: number, dx: number, dy: number,
  side: GomokuSide,
): number {
  let len = 0;
  while (stoneAt(grid, x + dx * (len + 1), y + dy * (len + 1)) === side) len++;
  return len;
}

export function playGomoku(state: GomokuState, x: number, y: number): GomokuState | null {
  if (state.winner !== null || !Number.isInteger(x) || !Number.isInteger(y) ||
      !inside(x, y) || state.grid[y][x] !== 0) return null;

  let winningLine: GomokuPoint[] = [];
  const grid = state.grid.slice();
  grid[y] = state.grid[y].slice();
  grid[y][x] = state.turn;
  for (const [dx, dy] of DIRECTIONS) {
    const back = run(grid, x, y, -dx, -dy, state.turn);
    const count = back + 1 + run(grid, x, y, dx, dy, state.turn);
    if (count < 5) continue;
    winningLine = Array.from({ length: count }, (_, i) => ({
      x: x + dx * (i - back),
      y: y + dy * (i - back),
    }));
    break;
  }
  const moveCount = state.moveCount + 1;
  const winner = winningLine.length ? state.turn
    : moveCount === GOMOKU_SIZE ** 2 ? 0 : null;
  return {
    grid, turn: winner === null ? other(state.turn) : state.turn,
    winner, lastMove: { x, y }, moveCount, winningLine,
  };
}

const OPEN_SCORE = [0, 0, 10, 120, 2600];
const CLOSED_SCORE = [0, 0, 3, 28, 390];
const WINDOW_SCORE = [0, 0, 1, 8, 48];

function scoreMove(grid: GomokuStone[][], x: number, y: number, side: GomokuSide) {
  let rating = 0;
  let forcing = 0;
  for (const [dx, dy] of DIRECTIONS) {
    const back = run(grid, x, y, -dx, -dy, side);
    const front = run(grid, x, y, dx, dy, side);
    const amount = back + 1 + front;
    if (amount >= 5) return { win: true, rating: 0 };
    const openEnds =
      Number(stoneAt(grid, x - dx * (back + 1), y - dy * (back + 1)) === 0) +
      Number(stoneAt(grid, x + dx * (front + 1), y + dy * (front + 1)) === 0);
    rating += openEnds === 2 ? OPEN_SCORE[amount] : openEnds === 1 ? CLOSED_SCORE[amount] : 0;

    // Count the strongest unblocked five-point window through this point,
    // including patterns that have a gap between groups of stones.
    let strongest = 0;
    for (let offset = -4; offset <= 0; offset++) {
      let allies = 1;
      let blocked = false;
      for (let i = offset; i < offset + 5; i++) {
        if (i === 0) continue;
        const value = stoneAt(grid, x + dx * i, y + dy * i);
        if (value === undefined || value === other(side)) {
          blocked = true;
          break;
        }
        if (value === side) allies++;
      }
      if (!blocked && allies > strongest) strongest = allies;
    }
    if (strongest === 4 || (amount === 3 && openEnds === 2)) forcing++;
    rating += WINDOW_SCORE[strongest];
  }
  return { win: false, rating: rating + Math.max(0, forcing - 1) * 420 };
}

/** Single-ply pattern player, with a guaranteed win or single-threat defense if available. */
export function chooseGomokuMove(state: GomokuState): GomokuPoint | null {
  if (state.winner !== null) return null;
  const mid = (GOMOKU_SIZE - 1) / 2;
  if (state.moveCount === 0) return { x: mid, y: mid };

  let choice: GomokuPoint | null = null;
  let best = -Infinity;
  const opponent = other(state.turn);
  for (let y = 0; y < GOMOKU_SIZE; y++) {
    for (let x = 0; x < GOMOKU_SIZE; x++) {
      if (state.grid[y][x] !== 0) continue;
      const attacking = scoreMove(state.grid, x, y, state.turn);
      if (attacking.win) return { x, y };
      const defending = scoreMove(state.grid, x, y, opponent);
      const centrality = -(Math.abs(x - mid) + Math.abs(y - mid)) * 0.025;
      const value = (defending.win ? 1_000_000 : 0) +
        attacking.rating + defending.rating * 0.9 + centrality;
      if (value > best) {
        best = value;
        choice = { x, y };
      }
    }
  }
  return choice;
}
