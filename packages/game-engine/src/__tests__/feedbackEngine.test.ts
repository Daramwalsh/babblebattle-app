import { describe, expect, it } from "vitest";
import {
  mergeKeyboardFeedback,
  resolveCrossoverTileColor,
} from "../feedbackEngine";

describe("feedback engine", () => {
  it("keeps the highest priority keyboard feedback", () => {
    expect(mergeKeyboardFeedback(undefined, "absent")).toBe("absent");
    expect(mergeKeyboardFeedback("absent", "present")).toBe("present");
    expect(mergeKeyboardFeedback("present", "correct")).toBe("correct");
    expect(mergeKeyboardFeedback("correct", "absent")).toBe("correct");
  });

  it("resolves crossover tile colors", () => {
    expect(resolveCrossoverTileColor("correct", "absent")).toBe("correct");
    expect(resolveCrossoverTileColor("present", "present")).toBe("present");
    expect(resolveCrossoverTileColor("present", "absent")).toBe("purple");
    expect(resolveCrossoverTileColor("absent", "present")).toBe("purple");
  });
});
