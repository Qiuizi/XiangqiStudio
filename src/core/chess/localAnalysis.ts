import { fenToBoard } from './fen';
import { findKing, getAllLegalMoves, hasLegalMove } from './rules';
import type { BoardGrid, Move, PieceColor, PieceType } from './types';

const VALUES: Record<PieceType, number> = { k: 0, r: 900, c: 460, n: 420, b: 210, a: 210, p: 120 };
const MATE = 50_000;
const STOP = Symbol('budget');
const other = (side: PieceColor): PieceColor => side === 'red' ? 'black' : 'red';

export interface LocalAnalysisLine {
  scoreCp: number | null;
  scoreMate: number | null;
  pv: string[];
}
export interface LocalAnalysisResult {
  depth: number;
  nodes: number;
  timeMs: number;
  lines: LocalAnalysisLine[];
}
export interface LocalAnalysisOptions {
  maxDepth?: number;
  maxNodes?: number;
  maxTimeMs?: number;
  multiPv?: number;
}
interface SearchLine { value:number; pv:string[] }

function evaluate(grid: BoardGrid, side: PieceColor): number {
  let total = 0;
  for (let rank = 0; rank < 10; rank++) {
    for (let file = 0; file < 9; file++) {
      const piece = grid[rank][file];
      if (!piece) continue;
      const advance = piece.color === 'red' ? rank : 9 - rank;
      const centre = 4 - Math.abs(file - 4);
      let position = 0;
      if (piece.type === 'p') position = Math.min(advance, 8) * 6 + (advance >= 5 ? 30 + centre * 3 : 0);
      if (piece.type === 'n' || piece.type === 'c') position = centre * 6 + Math.min(advance, 5) * 4;
      if (piece.type === 'r') position = centre * 2 + advance * 2;
      total += (piece.color === side ? 1 : -1) * (VALUES[piece.type] + position);
    }
  }
  return total;
}

const orderScore = (m: Move): number => m.captured
  ? (m.captured.type === 'k' ? MATE : VALUES[m.captured.type] * 10 - VALUES[m.piece.type]) : 0;

function materialize(line: SearchLine): LocalAnalysisLine {
  const isMate = Math.abs(line.value) >= MATE - 100;
  return {
    scoreCp: isMate ? null : line.value,
    scoreMate: isMate ? Math.sign(line.value) * Math.max(1, Math.ceil((MATE - Math.abs(line.value)) / 2)) : null,
    pv: line.pv,
  };
}

/** Depth is counted in plies. Only completed iterations are displayed. */
export function analyseLocally(fen: string, options: LocalAnalysisOptions = {}, progress?: (r: LocalAnalysisResult) => void): LocalAnalysisResult {
  const { grid, activeColor, halfMove } = fenToBoard(fen);
  const start = performance.now();
  const maxDepth = Math.min(4, Math.max(1, options.maxDepth ?? 4));
  const maxNodes = Math.min(40_000, Math.max(1, options.maxNodes ?? 20_000));
  const maxTimeMs = Math.min(1800, Math.max(1, options.maxTimeMs ?? 1050));
  const multiPv = Math.min(5, Math.max(1, options.multiPv ?? 3));
  let nodes = 0, bounded = false;
  const roots = getAllLegalMoves(grid, activeColor).sort((a,b) => orderScore(b)-orderScore(a));
  let best: LocalAnalysisResult = { depth: 0, nodes: 0, timeMs: 0, lines: [] };
  if (!roots.length || halfMove >= 120) return best;

  function withMove<T>(move: Move, body: () => T): T {
    const { from, to, piece } = move;
    grid[from.rank][from.file] = null;
    grid[to.rank][to.file] = piece;
    try {
      return body();
    } finally {
      grid[from.rank][from.file] = piece;
      grid[to.rank][to.file] = move.captured ?? null;
    }
  }

  function search(side: PieceColor, depth: number, ply: number, clock: number, alpha: number, beta: number): SearchLine {
    nodes++;
    if (bounded && (nodes > maxNodes || ((nodes & 15) === 0 && performance.now() - start >= maxTimeMs))) throw STOP;
    if (!findKing(grid, side)) return { value: -MATE + ply, pv: [] };
    if (clock >= 120) return { value: 0, pv: [] };
    if (depth === 0) {
      return { value: hasLegalMove(grid, side) ? evaluate(grid, side) : -MATE + ply, pv: [] };
    }
    const moves = getAllLegalMoves(grid, side).sort((a,b) => orderScore(b)-orderScore(a));
    if (!moves.length) return { value: -MATE + ply, pv: [] };

    let bestValue = -Infinity, bestPv: string[] = [];
    for (const move of moves) {
      const nextClock = move.captured || move.piece.type === 'p' ? 0 : clock + 1;
      const next = withMove(move, () => search(other(side), depth - 1, ply + 1, nextClock, -beta, -alpha));
      const value = -next.value;
      if (value > bestValue) {
        bestValue = value;
        bestPv = [move.uci, ...next.pv];
      }
      alpha = Math.max(alpha, value);
      if (alpha >= beta) break;
    }
    return { value: bestValue, pv: bestPv };
  }

  for (let depth = 1; depth <= maxDepth; depth++) {
    if (depth > 1 && (nodes >= maxNodes || performance.now() - start >= maxTimeMs)) break;
    bounded = depth > 1;
    try {
      const scores = roots.map((move) => {
        const nextClock = move.captured || move.piece.type === 'p' ? 0 : halfMove + 1;
        // Each root gets a full window so every displayed candidate has a true score.
        const next = withMove(move, () => search(other(activeColor), depth - 1, 1, nextClock, -Infinity, Infinity));
        return { move, value: -next.value, pv: [move.uci, ...next.pv] };
      }).sort((a,b) => b.value - a.value);
      roots.splice(0, roots.length, ...scores.map(s => s.move));
      best = { depth, nodes, timeMs: Math.round(performance.now() - start), lines: scores.slice(0, multiPv).map(materialize) };
      progress?.(best);
      if (best.lines[0].scoreMate === 1) break;
    } catch (error) {
      if (error !== STOP) throw error;
      break;
    }
  }
  return { ...best, nodes, timeMs: Math.round(performance.now() - start) };
}
