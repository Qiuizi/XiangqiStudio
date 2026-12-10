import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { applyUci, PIECE_LABELS } from './game';
import type { AnalysisLine } from './stockfishWeb';

export interface WesternHint {
  rank: number;
  uci: string;
  from: Square;
  to: Square;
  san: string;
  piece: PieceSymbol;
  color: Color;
  detail?: string;
}

/** Only legal engine suggestions. Different promotions to the same square stay distinct. */
export function rankedWesternHints(fen: string, lines: readonly AnalysisLine[]): WesternHint[] {
  const seen = new Set<string>();
  const ranks = new Set<number>();
  const hints: WesternHint[] = [];
  for (const line of [...lines].sort((a, b) => a.rank - b.rank)) {
    const uci = line.moves[0];
    if (!uci || ![1, 2, 3].includes(line.rank) || seen.has(uci) || ranks.has(line.rank)) continue;
    try {
      const move = applyUci(new Chess(fen), uci);
      const { from, to, san, piece, color, promotion } = move;
      const detail = promotion ? `升变为${PIECE_LABELS[promotion]}`
        : move.isKingsideCastle() ? '王翼易位'
        : move.isQueensideCastle() ? '后翼易位'
        : move.isEnPassant() ? '吃过路兵'
        : move.captured ? `吃${PIECE_LABELS[move.captured]}` : undefined;
      hints.push({ rank: line.rank, uci, from, to, san, piece, color, ...(detail ? { detail } : {}) });
      seen.add(uci);
      ranks.add(line.rank);
    } catch { /* a stale/illegal line isn't a recommendation */ }
  }
  return hints;
}

export function westernHintDescription(pick: WesternHint): string {
  const side = pick.color === 'w' ? '白' : '黑';
  return `${side}${PIECE_LABELS[pick.piece]} ${pick.from} → ${pick.to}${pick.detail ? `，${pick.detail}` : ''}`;
}

/** Board SVG coordinates are cell units, not CSS pixels. */
export function westernHintArrow(pick: Pick<WesternHint, 'from' | 'to'>, flipped: boolean) {
  const point = (sq: Square) => {
    const x = sq.charCodeAt(0) - 97 + .5;
    const y = 8 - Number(sq[1]) + .5;
    return flipped ? { x: 8 - x, y: 8 - y } : { x, y };
  };
  const from = point(pick.from);
  const to = point(pick.to);
  const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const dx = (to.x - from.x) / length;
  const dy = (to.y - from.y) / length;
  // Shortest arrows still have a shaft, and normally the line doesn't cover the piece.
  return {
    from, to,
    x1: from.x + dx * .33, y1: from.y + dy * .33,
    x2: to.x - dx * .16, y2: to.y - dy * .16,
  };
}
