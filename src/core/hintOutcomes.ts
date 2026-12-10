export const HINT_RANKS = [1, 2, 3, 4] as const;
export const HINT_COLORS = ['#14654d', '#315e88', '#744d82', '#8a4a1d'];
/** UCI WDL totals 1000 and is from the root side to move, not a ranking weight. */
export function hintWinPercent(wdl: unknown): number | null {
  if (!Array.isArray(wdl) || wdl.length !== 3 ||
      !wdl.every(n => Number.isInteger(n) && n >= 0 && n <= 1000) ||
      wdl[0] + wdl[1] + wdl[2] !== 1000) return null;
  return wdl[0] / 10;
}
export function formatHintWin(winPercent: number | null | undefined): string {
  return winPercent == null ? '胜率 —' : `估胜 ${winPercent}%`;
}
