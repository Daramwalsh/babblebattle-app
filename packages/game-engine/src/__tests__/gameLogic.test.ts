import { describe, expect, it } from "vitest";
import { deriveGuessState } from "../gameLogic";
import type { GameWord, GuessRecord } from "../types";

describe("deriveGuessState", () => {
  it("derives previous guesses, feedback, keyboard state, and history", () => {
    const words: GameWord[] = [
      {
        id: "word-1",
        word: null,
        word_length: 5,
        start_row: 0,
        start_col: 0,
        direction: "horizontal",
        is_solved: false,
        solved_by_user_id: null,
        points: 8,
      },
    ];
    const guesses: GuessRecord[] = [
      {
        word_id: "word-1",
        guess: "CRANE",
        feedback: ["absent", "present", "correct", "absent", "absent"],
        is_correct: false,
        user_id: "user-1",
        created_at: "2026-01-01T00:00:00Z",
      },
    ];

    const state = deriveGuessState(guesses, words, "user-1");

    expect(state.previousGuesses.get("word-1")).toBe("CRANE");
    expect(state.previousFeedback.get("word-1")?.get(2)).toBe("correct");
    expect(state.perWordUsedKeys.get("word-1")?.get("A")).toBe("correct");
    expect(state.allGuessHistory.get("word-1")).toHaveLength(1);
  });
});
