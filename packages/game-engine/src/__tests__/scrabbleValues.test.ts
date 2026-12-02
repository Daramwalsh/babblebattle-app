import { describe, expect, it } from "vitest";
import {
  getLetterMultiplier,
  getScrabbleLetterValue,
  getWordMultiplier,
} from "../scrabbleValues";

describe("scrabble values", () => {
  it("returns standard letter values", () => {
    expect(getScrabbleLetterValue("A")).toBe(1);
    expect(getScrabbleLetterValue("z")).toBe(10);
  });

  it("returns board multipliers", () => {
    expect(getLetterMultiplier(1, 5)).toBe(3);
    expect(getLetterMultiplier(0, 3)).toBe(2);
    expect(getWordMultiplier(0, 0, 3, "horizontal")).toBe(3);
    expect(getWordMultiplier(7, 7, 4, "vertical")).toBe(2);
  });
});
