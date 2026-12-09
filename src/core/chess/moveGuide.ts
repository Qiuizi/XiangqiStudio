import { moveToUci } from './fen';
import { moveToChineseNotation } from './notation';
import { getAllLegalMoves, isInsideBoard } from './rules';
import type { XiangqiBoard } from './board';
import type { Move, PieceType, Position } from './types';

const captureValue: Record<PieceType, number> = { k: 100, r: 9, c: 5, n: 4, b: 2, a: 2, p: 1 };

function movesForPiece(board: XiangqiBoard, from: Position): Move[] {
  if (!Number.isInteger(from.file) || !Number.isInteger(from.rank) || !isInsideBoard(from)) return [];
  const piece = board.grid[from.rank][from.file];
  if (!piece || piece.color !== board.activeColor) return [];
  return board.getLegalMoves(from).map(to => ({
    from, to, piece, captured: board.grid[to.rank][to.file] ?? undefined, uci: moveToUci(from, to),
  }));
}

/** Suggest one legal move, not a searched or necessarily best move. */
export function chooseMoveGuide(board: XiangqiBoard, selected: Position | null): Move | null {
  if (board.halfMove >= 120) return null;
  const moves = selected ? movesForPiece(board, selected) : getAllLegalMoves(board.grid, board.activeColor);
  let best: Move | null = null;
  let bestScore = -Infinity;
  for (const move of moves) {
    const { from, to, piece, captured } = move;
    const forward = (to.rank - from.rank) * (piece.color === 'red' ? 1 : -1);
    const towardCenter = Math.abs(from.file - 4) - Math.abs(to.file - 4);
    const score = (captured ? 10 + captureValue[captured.type] : 0)
      + towardCenter * 0.6 + (piece.type === 'n' || piece.type === 'p' ? forward * 0.4 : 0)
      - (piece.type === 'k' || piece.type === 'a' || piece.type === 'b' ? 1.6 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }
  return best ? { ...best, notation: moveToChineseNotation(board.grid, best) } : null;
}
