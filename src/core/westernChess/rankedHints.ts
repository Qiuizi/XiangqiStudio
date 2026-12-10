import { Chess, type Color, type PieceSymbol, type Square } from 'chess.js';
import { applyUci, PIECE_LABELS } from './game';
import { HINT_RANKS, hintWinPercent } from '../hintOutcomes';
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
  winPercent?: number;
}

/** Only legal engine suggestions. Different promotions to the same square stay distinct. */
export function rankedWesternHints(fen: string, lines: readonly AnalysisLine[]): WesternHint[] {
  const seen = new Set<string>();
  const ranks = new Set<number>();
  const hints: WesternHint[] = [];
  for (const line of [...lines].sort((a, b) => a.rank - b.rank)) {
    const uci = line.moves[0];
    if (!uci || !HINT_RANKS.some(rank => rank === line.rank) || seen.has(uci) || ranks.has(line.rank)) continue;
    try {
      const move = applyUci(new Chess(fen), uci);
      const { from, to, san, piece, color, promotion } = move;
      const detail = promotion ? `升变为${PIECE_LABELS[promotion]}`
        : move.isKingsideCastle() ? '王翼易位'
        : move.isQueensideCastle() ? '后翼易位'
        : move.isEnPassant() ? '吃过路兵'
        : move.captured ? `吃${PIECE_LABELS[move.captured]}` : undefined;
      const winPercent = hintWinPercent(line.wdl);
      hints.push({ ...(winPercent === null ? {} : { winPercent }), rank: line.rank, uci, from, to, san, piece, color, ...(detail ? { detail } : {}) });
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


/** Split arrows on the same ray, including same-square promotions and pawn advances. */
export function sharesWesternHintRay(a: WesternHint, b: WesternHint): boolean {
  if (a.from !== b.from) return false;
  const ax = a.to.charCodeAt(0) - a.from.charCodeAt(0), ay = Number(a.to[1]) - Number(a.from[1]);
  const bx = b.to.charCodeAt(0) - b.from.charCodeAt(0), by = Number(b.to[1]) - Number(b.from[1]);
  return ax * by === ay * bx && ax * bx + ay * by > 0;
}
