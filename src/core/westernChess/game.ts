import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';

export const PROMOTIONS = ['q', 'r', 'b', 'n'] as const;
export type Promotion = (typeof PROMOTIONS)[number];

export function promotionChoices(game: Chess, from: Square, to: Square): Promotion[] {
  const candidates = game.moves({ square: from, verbose: true });
  return PROMOTIONS.filter(piece => candidates.some(move => move.to === to && move.promotion === piece));
}

export function uciHistory(game: Chess): string[] {
  return game.history({ verbose: true }).map(move => move.lan);
}

export function applyUci(game: Chess, value: string): Move {
  if (!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(value)) {
    throw new Error('引擎返回了无法识别的走法。');
  }
  const from = value.slice(0, 2) as Square;
  const to = value.slice(2, 4) as Square;
  const promotion = value[4] as Promotion | undefined;
  const legal = game.moves({ square: from, verbose: true }).find(move =>
    move.to === to && move.promotion === promotion);
  if (!legal) throw new Error('引擎返回的走法在当前局面不合法。');
  return game.move({ from, to, promotion });
}

export function undoDecision(game: Chess, vsEngine: boolean): void {
  const undone = game.undo();
  // Human always plays White in this MVP. Restore White's decision point
  // whether the engine has already moved or is still computing.
  if (vsEngine && undone?.color === 'b') game.undo();
}

export type DrawClaim = 'threefold' | 'fiftyMoves';
export type DrawReason = DrawClaim | 'stalemate' | 'insufficient' | 'fivefold' | 'seventyFiveMoves';
export type ChessOutcome = { winner: 'w' | 'b' } | { draw: DrawReason } | null;

function positionKey(fen: string) {
  // chess.js emits the en-passant square only if there is a legal capture.
  // Ignore the two move counters, while retaining the side, castling, and en passant.
  return fen.split(' ').slice(0, 4).join(' ');
}
function halfmoves(fen: string) {
  return Number(fen.split(' ')[4]);
}
function repetitions(fen: string, history: readonly Move[]) {
  const counts = new Map<string, number>();
  const add = (position: string) => {
    const key = positionKey(position);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  };
  add(history[0]?.before ?? fen);
  for (const move of history) add(move.after);
  return counts;
}
export function chessOutcome(game: Chess, history = game.history({ verbose: true })): ChessOutcome {
  // FIDE 9.6.2: checkmate on the last move takes priority over the 75-move draw.
  if (game.isCheckmate()) return { winner: game.turn() === 'w' ? 'b' : 'w' };
  if (game.isStalemate()) return { draw: 'stalemate' };
  if (game.isInsufficientMaterial()) return { draw: 'insufficient' };
  const fen = game.fen();
  if ((repetitions(fen, history).get(positionKey(fen)) ?? 0) >= 5) return { draw: 'fivefold' };
  if (halfmoves(fen) >= 150) return { draw: 'seventyFiveMoves' };
  return null;
}
export function drawClaimOptions(game: Chess, history = game.history({ verbose: true })): {
  now: DrawClaim | null;
  intended: { move: Move; reason: DrawClaim }[];
} {
  const fen = game.fen(), count = repetitions(fen, history);
  if ((count.get(positionKey(fen)) ?? 0) >= 3) return { now: 'threefold', intended: [] };
  if (halfmoves(fen) >= 100) return { now: 'fiftyMoves', intended: [] };
  if (halfmoves(fen) < 99 && ![...count.values()].some(value => value >= 2)) {
    return { now: null, intended: [] };
  }
  // FIDE 9.2.1/9.3.1 also allow claiming by declaring a legal move before playing it.
  const intended = game.moves({ verbose: true }).flatMap(move => {
    const reason: DrawClaim | null = (count.get(positionKey(move.after)) ?? 0) >= 2 ? 'threefold' :
      halfmoves(move.after) >= 100 ? 'fiftyMoves' : null;
    return reason ? [{ move, reason }] : [];
  });
  return { now: null, intended };
}

export function exportPgn(game: Chess, claimedDraw?: DrawClaim | null): string {
  const outcome = claimedDraw ? { draw: claimedDraw } : chessOutcome(game);
  const result = !outcome ? '*' : 'winner' in outcome ? (outcome.winner === 'w' ? '1-0' : '0-1') : '1/2-1/2';
  game.setHeader('Event', 'XiangqiStudio · Western Chess');
  game.setHeader('Result', result);
  return game.pgn({ newline: '\n', maxWidth: 80 });
}

export const PIECE_LABELS: Record<PieceSymbol, string> = {
  k: '王', q: '后', r: '车', b: '象', n: '马', p: '兵',
};
