import { parseUciMove } from './fen';
import { moveToChineseNotation } from './notation';
import type { XiangqiBoard } from './board';
import type { Move } from './types';

/** Turn an engine's best move into a board arrow. Never substitute a different move. */
export function formatEngineGuide(board: XiangqiBoard, uci: string | undefined): Move | null {
  if (!uci || !/^[a-i][0-9][a-i][0-9]$/.test(uci)) return null;
  const { from, to } = parseUciMove(uci);
  const piece = board.grid[from.rank]?.[from.file];
  if (!piece || piece.color !== board.activeColor ||
    !board.getLegalMoves(from).some(move => move.file === to.file && move.rank === to.rank)) return null;
  const move = { from, to, piece, captured: board.grid[to.rank][to.file] ?? undefined, uci };
  return { ...move, notation: moveToChineseNotation(board.grid, move) };
}

/** The native opponent and hint must share the same finite search budget. */
export function matchSearchLimits(settings: {
  matchSearchType: string; matchMovetimeMs: number; matchDepth: number; matchNodes: number;
}) {
  if (settings.matchSearchType === 'depth')
    return { searchType: 'depth', limitValue: Math.max(1, settings.matchDepth || 15), expectedTimeMs: 12000 };
  if (settings.matchSearchType === 'nodes')
    return { searchType: 'nodes', limitValue: Math.max(10000, settings.matchNodes || 200000), expectedTimeMs: 12000 };
  const limitValue = Math.max(500, settings.matchMovetimeMs || 1500);
  return { searchType: 'movetime', limitValue, expectedTimeMs: limitValue };
}
