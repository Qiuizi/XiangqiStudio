import { Chess, type Move, type PieceSymbol, type Square } from 'chess.js';

export const PROMOTIONS = ['q', 'r', 'b', 'n'] as const;
export type Promotion = (typeof PROMOTIONS)[number];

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

export function exportPgn(game: Chess): string {
  const result = game.isCheckmate() ? (game.turn() === 'w' ? '0-1' : '1-0') :
    game.isDraw() ? '1/2-1/2' : '*';
  game.setHeader('Event', 'XiangqiStudio · Western Chess');
  game.setHeader('Result', result);
  return game.pgn({ newline: '\n', maxWidth: 80 });
}

export const PIECE_LABELS: Record<PieceSymbol, string> = {
  k: '王', q: '后', r: '车', b: '象', n: '马', p: '兵',
};
