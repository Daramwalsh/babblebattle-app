import { describe, expect, it } from "vitest";
import {
  buildFeedbackCellMap,
  getLatestGuess,
  getPremiumLabel,
  getPremiumSquare,
  getNextUnsolvedWord,
  getSolvedCellKeys,
  getWordCellKeys,
  mapGameWordsToBoardWords,
} from "../boardPresentation";
import type { GameWord, GuessRecord } from "@babblebattle/game-engine";

const words: GameWord[] = [
  {
    id: "w1",
    word: "BOARD",
    word_length: 5,
    start_row: 1,
    start_col: 2,
    direction: "horizontal",
    is_solved: true,
    solved_by_user_id: "u1",
    points: 10,
  },
  {
    id: "w2",
    word: null,
    word_length: 4,
    start_row: 0,
    start_col: 2,
    direction: "vertical",
    is_solved: false,
    solved_by_user_id: null,
    points: 8,
  },
];

describe("board presentation helpers", () => {
  it("maps database words into native board words", () => {
    const mapped = mapGameWordsToBoardWords(words);

    expect(mapped[0].word).toBe("BOARD");
    expect(mapped[1].word).toBe("    ");
    expect(mapped[1].startRow).toBe(0);
  });

  it("derives active and solved cells", () => {
    const mapped = mapGameWordsToBoardWords(words);

    expect(getWordCellKeys(mapped[0]).has("1-2")).toBe(true);
    expect(getSolvedCellKeys(words).has("1-2")).toBe(true);
    expect(getNextUnsolvedWord(mapped)?.id).toBe("w2");
  });

  it("maps feedback indexes to board cells", () => {
    const feedback = new Map<string, Map<number, "correct" | "present" | "absent">>();
    feedback.set("w1", new Map([[0, "correct"], [2, "present"]]));

    const cells = buildFeedbackCellMap(words, feedback);

    expect(cells.get("1-2")).toBe("correct");
    expect(cells.get("1-4")).toBe("present");
  });

  it("finds the latest guess by timestamp", () => {
    const guesses: GuessRecord[] = [
      {
        word_id: "w1",
        guess: "BOARS",
        feedback: ["correct", "correct", "correct", "correct", "absent"],
        is_correct: false,
        user_id: "u1",
        created_at: "2026-01-01T00:00:00Z",
      },
      {
        word_id: "w1",
        guess: "BOARD",
        feedback: ["correct", "correct", "correct", "correct", "correct"],
        is_correct: true,
        user_id: "u2",
        created_at: "2026-01-02T00:00:00Z",
      },
    ];

    expect(getLatestGuess(guesses)?.guess).toBe("BOARD");
  });

  it("identifies premium squares", () => {
    expect(getPremiumLabel(getPremiumSquare(0, 0))).toBe("3W");
    expect(getPremiumLabel(getPremiumSquare(7, 7))).toBe("2W");
    expect(getPremiumLabel(getPremiumSquare(1, 5))).toBe("3L");
    expect(getPremiumLabel(getPremiumSquare(0, 3))).toBe("2L");
    expect(getPremiumLabel(getPremiumSquare(5, 7))).toBe("");
  });
});
