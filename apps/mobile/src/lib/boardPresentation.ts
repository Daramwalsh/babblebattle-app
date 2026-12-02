import {
  getCellsForWord,
  type BoardCell,
  type GameWord,
  type GuessRecord,
  type WordPlacement,
} from "@babblebattle/game-engine";

export type FeedbackStatus = "correct" | "present" | "absent" | "purple";
export type PremiumSquare = "normal" | "center" | "triple-word" | "double-word" | "triple-letter" | "double-letter";

export type BoardWord = WordPlacement & {
  id?: string;
  isSolved?: boolean;
};

export function mapGameWordsToBoardWords(words: GameWord[]): BoardWord[] {
  return words.map((word) => ({
    id: word.id,
    word: word.word ?? "".padEnd(word.word_length, " "),
    startRow: word.start_row,
    startCol: word.start_col,
    direction: word.direction as "horizontal" | "vertical",
    points: word.points,
    isSolved: word.is_solved,
  }));
}

export function getWordCellKeys(word: BoardWord): Set<string> {
  return new Set(
    getCellsForWord(
      word.startRow,
      word.startCol,
      word.word,
      word.direction,
    ).map((cell) => `${cell.row}-${cell.col}`),
  );
}

export function getSolvedCellKeys(words: GameWord[]): Set<string> {
  const keys = new Set<string>();
  for (const word of words) {
    if (!word.is_solved) continue;
    getCellsForWord(
      word.start_row,
      word.start_col,
      word.word ?? word.word_length,
      word.direction,
    ).forEach((cell) => keys.add(`${cell.row}-${cell.col}`));
  }
  return keys;
}

export function buildFeedbackCellMap(
  words: GameWord[],
  previousFeedback: Map<string, Map<number, FeedbackStatus>>,
): Map<string, FeedbackStatus> {
  const cellMap = new Map<string, FeedbackStatus>();

  for (const word of words) {
    const wordFeedback = previousFeedback.get(word.id);
    if (!wordFeedback) continue;

    const cells = getCellsForWord(
      word.start_row,
      word.start_col,
      word.word ?? word.word_length,
      word.direction,
    );

    cells.forEach((cell, index) => {
      const feedback = wordFeedback.get(index);
      if (feedback) cellMap.set(`${cell.row}-${cell.col}`, feedback);
    });
  }

  return cellMap;
}

export function getCellLetter(cell: BoardCell): string {
  return cell.isWordCell && cell.letter.trim() ? cell.letter : "";
}

export function getLatestGuess(guesses: GuessRecord[]): GuessRecord | null {
  if (guesses.length === 0) return null;
  return [...guesses].sort((a, b) =>
    String(b.created_at ?? "").localeCompare(String(a.created_at ?? "")),
  )[0];
}

export function getNextUnsolvedWord(words: BoardWord[]): BoardWord | null {
  return words.find((word) => !word.isSolved) ?? words[0] ?? null;
}

const tripleWord = new Set([
  "0-0", "0-7", "0-14", "7-0", "7-14", "14-0", "14-7", "14-14",
]);
const doubleWord = new Set([
  "1-1", "2-2", "3-3", "4-4",
  "1-13", "2-12", "3-11", "4-10",
  "13-1", "12-2", "11-3", "10-4",
  "13-13", "12-12", "11-11", "10-10",
]);
const tripleLetter = new Set([
  "1-5", "1-9", "5-1", "5-5", "5-9", "5-13",
  "9-1", "9-5", "9-9", "9-13", "13-5", "13-9",
]);
const doubleLetter = new Set([
  "0-3", "0-11", "2-6", "2-8", "3-0", "3-7", "3-14",
  "6-2", "6-6", "6-8", "6-12", "7-3", "7-11",
  "8-2", "8-6", "8-8", "8-12", "11-0", "11-7", "11-14",
  "12-6", "12-8", "14-3", "14-11",
]);

export function getPremiumSquare(row: number, col: number): PremiumSquare {
  if (row === 7 && col === 7) return "center";
  const key = `${row}-${col}`;
  if (tripleWord.has(key)) return "triple-word";
  if (doubleWord.has(key)) return "double-word";
  if (tripleLetter.has(key)) return "triple-letter";
  if (doubleLetter.has(key)) return "double-letter";
  return "normal";
}

export function getPremiumLabel(square: PremiumSquare): string {
  switch (square) {
    case "center":
    case "double-word":
      return "2W";
    case "triple-word":
      return "3W";
    case "double-letter":
      return "2L";
    case "triple-letter":
      return "3L";
    default:
      return "";
  }
}
