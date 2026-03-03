// Scrabble letter values and board multiplier lookups (client-side mirror of DB functions)

const SCRABBLE_VALUES: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8,
  K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1,
  U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

export const getScrabbleLetterValue = (letter: string): number =>
  SCRABBLE_VALUES[letter.toUpperCase()] ?? 0;

const TRIPLE_LETTER = new Set([
  "1-5", "1-9", "5-1", "5-5", "5-9", "5-13",
  "9-1", "9-5", "9-9", "9-13", "13-5", "13-9",
]);

const DOUBLE_LETTER = new Set([
  "0-3", "0-11", "2-6", "2-8", "3-0", "3-7", "3-14",
  "6-2", "6-6", "6-8", "6-12", "7-3", "7-11",
  "8-2", "8-6", "8-8", "8-12", "11-0", "11-7", "11-14",
  "12-6", "12-8", "14-3", "14-11",
]);

export const getLetterMultiplier = (row: number, col: number): number => {
  const key = `${row}-${col}`;
  if (TRIPLE_LETTER.has(key)) return 3;
  if (DOUBLE_LETTER.has(key)) return 2;
  return 1;
};

export interface ScoreAnimData {
  row: number;
  col: number;
  basePoints: number;
  multiplier: number;
  startDelay: number; // seconds from animation start
}
