// Go uses 0-based (x, y) intersections. Rows are indexed by y.
export type GoSize = 9 | 13 | 19;
export type GoPlayer = 1 | 2;
export type GoCell = 0 | GoPlayer;
export interface GoPoint { x: number; y: number }
/** Static move-ordering score only. This is not a win probability or a projected score lead. */
export interface GoCandidate extends GoPoint { score: number; captured: number; liberties: number }
export interface GoScore {
  black: number;
  white: number;
  komi: number;
  blackStones: number;
  whiteStones: number;
  blackTerritory: number;
  whiteTerritory: number;
  neutral: number;
}
export interface GoState {
  size: GoSize;
  grid: GoCell[][];
  turn: GoPlayer;
  /** null before the end; 0 is a draw, 1 is black, 2 is white. */
  winner: null | GoCell;
  passes: number;
  /** Number of opposing stones captured by each player. Not extra area points. */
  captures: Record<GoPlayer, number>;
  /** Provisional area score; use scoreGo on a grid with agreed dead stones removed to settle. */
  score: GoScore | null;
  lastMove: GoPoint | null;
  moveCount: number;
  /** Historical board keys for positional superko. Passes do not add keys. */
  history: readonly string[];
  /** Actual game sequence for external analysis; a null move is a pass. */
  moves: readonly (GoPoint | null)[];
}
type Grid = readonly (readonly GoCell[])[];
interface Group { stones: number[]; liberties: Set<number> }
interface Placement { board: GoCell[]; key: string; captured: number; liberties: number }
const DEFAULT_KOMI = 7.5;
const other = (p: GoPlayer): GoPlayer => p === 1 ? 2 : 1;
const validPoint = (size: number, x: number, y: number): boolean =>
  Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < size && y < size;
const unpack = (point: number, size: number): GoPoint => ({ x: point % size, y: Math.floor(point / size) });

function neighbors(p: number, n: number): number[] {
  const adj: number[] = [];
  if (p % n > 0) adj.push(p - 1);
  if (p % n < n - 1) adj.push(p + 1);
  if (p >= n) adj.push(p - n);
  if (p < n * (n - 1)) adj.push(p + n);
  return adj;
}

function chain(board: readonly GoCell[], start: number, n: number): Group {
  const color = board[start];
  const stones = [start];
  const known = new Set(stones);
  const liberties = new Set<number>();
  for (let i = 0; i < stones.length; i++) {
    for (const q of neighbors(stones[i], n)) {
      if (board[q] === 0) liberties.add(q);
      else if (board[q] === color && !known.has(q)) {
        known.add(q);
        stones.push(q);
      }
    }
  }
  return { stones, liberties };
}

export function groupAt(grid: Grid, x: number, y: number): GoPoint[] {
  const size = grid.length;
  if (!validPoint(size, x, y) || !grid[y]?.[x]) return [];
  return chain(grid.flat(), y * size + x, size).stones.map(p => unpack(p, size));
}

export function newGo(size: GoSize = 9): GoState {
  const grid = Array.from({ length: size }, () => Array<GoCell>(size).fill(0));
  return {
    size, grid, turn: 1, winner: null, passes: 0, captures: { 1: 0, 2: 0 },
    score: null, lastMove: null, moveCount: 0, history: ['0'.repeat(size * size)], moves: [],
  };
}

// Capture adjacent opponent chains first; only then check self-capture and repetition.
function place(board: readonly GoCell[], p: number, n: number, turn: GoPlayer, seen: ReadonlySet<string>): Placement | null {
  if (board[p] !== 0) return null;
  const next = board.slice();
  next[p] = turn;
  let captured = 0;
  for (const q of neighbors(p, n)) {
    if (next[q] !== other(turn)) continue;
    const g = chain(next, q, n);
    if (g.liberties.size !== 0) continue;
    captured += g.stones.length;
    for (const s of g.stones) next[s] = 0;
  }
  const liberties = chain(next, p, n).liberties.size;
  if (!liberties) return null;
  const key = next.join('');
  if (seen.has(key)) return null;
  return { board: next, key, captured, liberties };
}

export function playGo(state: GoState, x: number, y: number): GoState | null {
  const { size, turn } = state;
  if (state.winner !== null || !validPoint(size, x, y) || state.grid[y][x]) return null;
  const placed = place(state.grid.flat(), y * size + x, size, turn, new Set(state.history));
  if (!placed) return null;
  return {
    ...state,
    grid: Array.from({ length: size }, (_, row) => placed.board.slice(row * size, (row + 1) * size)),
    turn: other(turn),
    captures: { ...state.captures, [turn]: state.captures[turn] + placed.captured },
    passes: 0, lastMove: { x, y }, moveCount: state.moveCount + 1,
    history: [...state.history, placed.key],
    moves: [...state.moves, { x, y }],
  };
}

/** Area = living stones + empty regions bordered only by one color; White receives komi.
 * Any dead stones must already have been removed by agreement. Shared regions are neutral.
 */
export function scoreGo(grid: Grid, komi = DEFAULT_KOMI): GoScore {
  const n = grid.length, board = grid.flat(), known = new Set<number>();
  let blackStones = 0, whiteStones = 0, blackTerritory = 0, whiteTerritory = 0, neutral = 0;
  for (let p = 0; p < board.length; p++) {
    if (board[p] === 1) { blackStones++; continue; }
    if (board[p] === 2) { whiteStones++; continue; }
    if (known.has(p)) continue;
    const region = [p];
    const border = new Set<GoPlayer>();
    known.add(p);
    for (let i = 0; i < region.length; i++) {
      for (const q of neighbors(region[i], n)) {
        const color = board[q];
        if (color !== 0) border.add(color);
        else if (!known.has(q)) { known.add(q); region.push(q); }
      }
    }
    if (border.size === 1 && border.has(1)) blackTerritory += region.length;
    else if (border.size === 1 && border.has(2)) whiteTerritory += region.length;
    else neutral += region.length;
  }
  return {
    black: blackStones + blackTerritory,
    white: whiteStones + whiteTerritory + komi,
    komi, blackStones, whiteStones, blackTerritory, whiteTerritory, neutral,
  };
}

export function passGo(state: GoState): GoState | null {
  if (state.winner !== null) return null;
  const passes = state.passes + 1;
  const score = passes === 2 ? scoreGo(state.grid) : null;
  return {
    ...state, turn: other(state.turn), passes, score, lastMove: null,
    moveCount: state.moveCount + 1, moves: [...state.moves, null],
    winner: score ? (score.black === score.white ? 0 : score.black > score.white ? 1 : 2) : null,
  };
}

/** Heuristic local candidate ranking, not a life-and-death solver.
 * Prioritize immediate captures and escaping atari, avoid filling our eyes,
 * and use spacing/connection as light opening and endgame preferences.
 */
export function analyzeGo(state: GoState, limit = 5): GoCandidate[] {
  if (state.winner !== null || limit <= 0) return [];
  const { size: n, turn } = state;
  const board = state.grid.flat();
  const seen = new Set(state.history);
  const cached: (Group | undefined)[] = [];
  const enemy = other(turn);
  const candidates: GoCandidate[] = [];
  const mid = (n - 1) / 2;
  const opening = state.moveCount < n;
  for (let p = 0; p < board.length; p++) {
    if (board[p]) continue;
    const { x, y } = unpack(p, n);
    const adj = neighbors(p, n);
    const connected = new Set<Group>(), attacked = new Set<Group>();
    let adjacentEnemy = 0, adjacentFriendly = 0;
    for (const q of adj) {
      const color = board[q];
      if (!color) continue;
      const g = cached[q] ?? chain(board, q, n);
      if (!cached[q]) for (const s of g.stones) cached[s] = g;
      if (color === turn) { connected.add(g); adjacentFriendly++; }
      else { attacked.add(g); adjacentEnemy++; }
    }
    // A potential eye is not worth filling unless adjacent enemies can be captured.
    if (adjacentFriendly === adj.length) continue;
    const m = place(board, p, n, turn, seen);
    if (!m) continue;
    const edge = Math.min(x, y, n - 1 - x, n - 1 - y);
    let value = m.captured * 14 + Math.min(m.liberties, 7) * 0.45;
    if (m.liberties === 1) value -= 12 + adjacentFriendly * 2;
    for (const g of connected) {
      if (g.liberties.size === 1 && m.liberties > 1) value += 7 + g.stones.length * 2;
    }
    for (const g of attacked) {
      if (g.liberties.size === 2 && m.liberties > 1) value += 3.6;
    }
    if (connected.size > 1) value += (connected.size - 1) * 2;
    if (opening) {
      const preferred = n === 9 ? 2 : 3;
      value += 2 - 0.75 * Math.abs(edge - preferred);
      value -= adjacentFriendly * 0.75 + adjacentEnemy * 0.65;
      // Prefer fourth-line intersections around the corners to symmetric central stacking.
      const a = Math.min(x, n - 1 - x);
      const b = Math.min(y, n - 1 - y);
      value -= .16 * (Math.abs(a - preferred) + Math.abs(b - preferred));
    } else {
      value += adjacentEnemy * 0.8 - adjacentFriendly * 0.25;
      if (edge === 0) value -= .4;
      if (adjacentEnemy === 0 && adjacentFriendly > 0) {
        // Prefer extending toward opposing influence over interior filling.
        let nearbyEnemy = false;
        for (const q of adj) if (neighbors(q, n).some(z => board[z] === enemy)) nearbyEnemy = true;
        if (!nearbyEnemy && connected.size <= 1) value -= 2.5;
      }
    }
    value -= .003 * (Math.abs(mid - x) + Math.abs(mid - y));
    candidates.push({ x, y, score: value, captured: m.captured, liberties: m.liberties });
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Beginner local bot. Null means pass. */
export function chooseGoMove(state: GoState): GoPoint | null {
  const [best] = analyzeGo(state, 1);
  if (!best || best.score <= -6) return null;
  const { size: n, turn } = state;
  const bestScore = best.score;
  if (state.passes > 0 && state.moveCount >= n && bestScore < 3.3) {
    const s = scoreGo(state.grid);
    if (turn === 1 ? s.black > s.white : s.white > s.black) return null;
  }
  return { x: best.x, y: best.y };
}
