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

const TRIPLE_WORD = new Set([
  "0-0", "0-7", "0-14", "7-0", "7-14", "14-0", "14-7", "14-14"
]);
const DOUBLE_WORD = new Set([
  "1-1", "2-2", "3-3", "4-4",
  "1-13", "2-12", "3-11", "4-10",
  "13-1", "12-2", "11-3", "10-4",
  "13-13", "12-12", "11-11", "10-10",
  "7-7", // center is 2W
]);

/** Returns the highest word multiplier any cell of the word sits on (3, 2, or 1). */
export const getWordMultiplier = (
  startRow: number, startCol: number, length: number, direction: string
): 1 | 2 | 3 => {
  const rowD = direction === 'vertical' ? 1 : 0;
  const colD = direction === 'horizontal' ? 1 : 0;
  let best: 1 | 2 | 3 = 1;
  for (let i = 0; i < length; i++) {
    const key = `${startRow + rowD * i}-${startCol + colD * i}`;
    if (TRIPLE_WORD.has(key)) return 3; // can't beat 3
    if (DOUBLE_WORD.has(key) && best < 2) best = 2;
  }
  return best;
};

export interface ScoreAnimData {
  row: number;
  col: number;
  basePoints: number;
  multiplier: number;
  startDelay: number; // seconds from animation start
  negative?: boolean; // evil mode penalty — shown in red as -Xpt
}
