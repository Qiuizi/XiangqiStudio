export type AppView = 'lobby' | 'game' | 'replay' | 'study' | 'westernChess' | 'gomoku' | 'go' | 'reversi';
export const gameEntries = [
  { view: 'game', name: '中国象棋' },
  { view: 'westernChess', name: '国际象棋' },
  { view: 'gomoku', name: '五子棋' },
  { view: 'go', name: '围棋' },
  { view: 'reversi', name: '黑白棋' },
] as const satisfies ReadonlyArray<{view: AppView; name: string}>;
