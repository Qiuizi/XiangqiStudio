import { expect, test } from 'vitest';
import { newGomoku, playGomoku } from '../src/core/gomoku';
import { parseRapfiMove, rapfiBoardCommand } from '../src/core/gomokuRapfi';

test('Rapfi command uses chronological x,y and relative engine colors', () => {
  const empty = newGomoku();
  const one = playGomoku(empty, 7, 7)!;
  const two = playGomoku(one, 3, 5)!;
  expect(rapfiBoardCommand(empty)).toBe('BEGIN');
  expect(rapfiBoardCommand(one)).toBe('BOARD\n7,7,2\nDONE');
  expect(rapfiBoardCommand(two)).toBe('BOARD\n7,7,1\n3,5,2\nDONE');
  expect(() => rapfiBoardCommand({ ...two, history: [{ x: 7, y: 7 }, { x: 7, y: 7 }] })).toThrow();
  expect(() => rapfiBoardCommand({ ...two, winner: 1 })).toThrow();
});

test('Rapfi output is rejected on occupied, out-of-bounds or malformed coordinates', () => {
  const state = playGomoku(newGomoku(), 7, 7)!;
  expect(parseRapfiMove(' 3,5 ', state)).toEqual({ x: 3, y: 5 });
  for (const invalid of ['7,7', '15,0', '0,15', '0,-1', '1,2,3', 'DEBUG 3,5', '4,5\n6,7', null]) {
    expect(parseRapfiMove(invalid, state)).toBeNull();
  }
});
