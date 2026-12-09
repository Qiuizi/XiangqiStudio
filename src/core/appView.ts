export type AppView = 'lobby' | 'game' | 'replay' | 'study' | 'westernChess' | 'gomoku' | 'go';
export const gameEntries = [
  { view: 'game', name: '中国象棋', mark: '象', detail: '对战 · 棋谱复盘 · 残局研究' },
  { view: 'westernChess', name: '国际象棋', mark: '♞', detail: '标准 8×8 · 可选 Stockfish' },
  { view: 'gomoku', name: '五子棋', mark: '五', detail: '15 路自由五子棋 · 同屏 / 人机' },
  { view: 'go', name: '围棋', mark: '围', detail: '9 / 13 / 19 路 · 同屏 / 人机' },
] as const satisfies ReadonlyArray<{view: AppView; name: string; mark: string; detail: string}>;
