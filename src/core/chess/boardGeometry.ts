import type { Position } from './types';

const PAD = 0.8;

export function boardPoint(file: number, rank: number, step: number, flipped = false) {
  return {
    x: (PAD + (flipped ? 8 - file : file)) * step,
    y: (PAD + (flipped ? rank : 9 - rank)) * step,
  };
}

export function boardPosition(x: number, y: number, step: number, flipped = false): Position | null {
  if (step <= 0 || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  const col = Math.round(x / step - PAD);
  const row = Math.round(y / step - PAD);
  if (col < 0 || col > 8 || row < 0 || row > 9) return null;
  return { file: flipped ? 8 - col : col, rank: flipped ? row : 9 - row };
}
