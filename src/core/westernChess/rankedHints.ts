import { Chess, type Square } from 'chess.js';
import { applyUci } from './game';
import type { AnalysisLine } from './stockfishWeb';

export interface WesternHint {
  rank: number;
  uci: string;
  from: Square;
  to: Square;
  san: string;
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
      const { from, to, san } = applyUci(new Chess(fen), uci);
      hints.push({ rank: line.rank, uci, from, to, san });
      seen.add(uci);
      ranks.add(line.rank);
    } catch { /* a stale/illegal line isn't a recommendation */ }
  }
  return hints;
}
