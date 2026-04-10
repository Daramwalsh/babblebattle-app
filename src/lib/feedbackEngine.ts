/**
 * Centralized feedback engine — single source of truth for all letter validation,
 * color-coding, keyboard state, and crossover tile resolution.
 *
 * Eliminates duplicated feedback logic previously scattered across Game.tsx,
 * useGameRealtime.ts, gameLogic.ts, and WordSearchGrid.tsx.
 *
 * @module lib/feedbackEngine
 */
import { getCellsForWord } from '@/lib/wordSearchGenerator';
import type { GameWord, CrossoverFeedbackEntry } from '@/types/game';
import { getWordLen, wordOrLen } from '@/types/game';

// ─── Types ───

/** Extended feedback type that includes 'purple' for crossover tiles. */
export type FeedbackStatus = 'correct' | 'present' | 'absent' | 'purple';

/** Base feedback from server (no purple — that's derived client-side). */
export type ServerFeedback = 'correct' | 'present' | 'absent';

// ─── Priority constant ───

/**
 * Priority hierarchy for merging keyboard/tile feedback.
 * Higher number = higher priority. A status is never downgraded.
 *
 * correct (3) > purple (2.5) > present (2) > absent (1)
 */
export const FEEDBACK_PRIORITY: Record<FeedbackStatus, number> = {
  correct: 3,
  purple: 2.5,
  present: 2,
  absent: 1,
};

// ─── Core helpers ───

/**
 * Priority-aware merge of a single keyboard letter's feedback status.
 * Replaces the 5+ inline implementations of:
 *   if (correct) set; else if (present && !correct) set; else if (!existing) absent
 *
 * @param existing - Current feedback for this letter (undefined if unseen)
 * @param incoming - New feedback to merge in
 * @returns The winning feedback status
 */
export function mergeKeyboardFeedback(
  existing: FeedbackStatus | undefined,
  incoming: FeedbackStatus,
): FeedbackStatus {
  if (!existing) return incoming;
  return (FEEDBACK_PRIORITY[incoming] > FEEDBACK_PRIORITY[existing]) ? incoming : existing;
}

/**
 * Resolve the tile color at a crossover position given feedback from both directions.
 *
 * Rules:
 * - Either is 'correct' → 'correct' (green)
 * - Both are 'present' → 'present' (orange — letter exists in BOTH words)
 * - Exactly one is 'present' → 'purple' (letter exists in ONE word only)
 * - Otherwise → fallback to whichever has feedback
 *
 * @param activeFb - Feedback from the active/primary word at this position
 * @param crossFb - Feedback from the crossing word at this position
 * @returns Resolved feedback status for the tile
 */
export function resolveCrossoverTileColor(
  activeFb: ServerFeedback | undefined | null,
  crossFb: ServerFeedback | undefined | null,
): FeedbackStatus | undefined {
  // Green trumps all
  if (activeFb === 'correct' || crossFb === 'correct') return 'correct';

  // Both present → orange (letter in both words)
  if (activeFb === 'present' && crossFb === 'present') return 'present';

  // Exactly one present → purple (letter in one word only, don't reveal which)
  if (activeFb === 'present' && crossFb !== 'present') return 'purple';
  if (crossFb === 'present' && activeFb !== 'present') return 'purple';

  // Fallback: return whichever has feedback, or undefined
  return (activeFb ?? crossFb ?? undefined) as FeedbackStatus | undefined;
}

/**
 * Apply crossover_updates from the server RPC result to state Maps.
 * Returns deltas that callers apply via setState. Replaces ~80 lines of
 * duplicated logic in Game.tsx (correct + incorrect branches) and useGameRealtime.ts.
 *
 * @param crossoverUpdates - Array from submit_game_guess RPC result
 * @param currentWords - Current word list for looking up word lengths
 * @param existingPrevGuesses - Current previousGuesses Map
 * @param existingPrevFeedback - Current previousFeedback Map
 * @param existingConfirmed - Current confirmedCorrect Map
 * @param existingPerWordKeys - Current perWordUsedKeys Map
 * @returns Object with updated Maps ready to merge into state
 */
export function applyCrossoverUpdates(
  crossoverUpdates: Array<{ word_id: string; index: number; letter: string; feedback: ServerFeedback }>,
  currentWords: GameWord[],
  existingPrevGuesses: Map<string, string>,
  existingPrevFeedback: Map<string, Map<number, ServerFeedback>>,
  existingConfirmed: Map<string, Map<number, string>>,
  existingPerWordKeys: Map<string, Map<string, FeedbackStatus>>,
): {
  previousGuesses: Map<string, string>;
  previousFeedback: Map<string, Map<number, ServerFeedback>>;
  confirmedCorrect: Map<string, Map<number, string>>;
  perWordUsedKeys: Map<string, Map<string, FeedbackStatus>>;
} {
  const nextPrevGuesses = new Map(existingPrevGuesses);
  const nextPrevFeedback = new Map(existingPrevFeedback);
  const nextConfirmed = new Map(existingConfirmed);
  const nextPerWordKeys = new Map(existingPerWordKeys);

  for (const cu of crossoverUpdates) {
    // --- previousGuesses: write the letter at the crossover position ---
    const otherWord = currentWords.find(w => w.id === cu.word_id);
    const wLen = otherWord ? getWordLen(otherWord) : cu.index + 1;
    let existingGuess = nextPrevGuesses.get(cu.word_id) || '';
    if (existingGuess.length < wLen) existingGuess = existingGuess.padEnd(wLen, ' ');
    const arr = existingGuess.split('');
    arr[cu.index] = cu.letter;
    nextPrevGuesses.set(cu.word_id, arr.join(''));

    // --- previousFeedback: set feedback at crossover position (don't overwrite correct) ---
    const existingFb = nextPrevFeedback.get(cu.word_id) || new Map<number, ServerFeedback>();
    const fbCopy = new Map(existingFb);
    if (fbCopy.get(cu.index) !== 'correct') {
      fbCopy.set(cu.index, cu.feedback);
    }
    nextPrevFeedback.set(cu.word_id, fbCopy);

    // --- confirmedCorrect: add if feedback is correct ---
    if (cu.feedback === 'correct') {
      const existingCC = nextConfirmed.get(cu.word_id) || new Map<number, string>();
      const ccCopy = new Map(existingCC);
      ccCopy.set(cu.index, cu.letter);
      nextConfirmed.set(cu.word_id, ccCopy);
    }

    // --- perWordUsedKeys: merge keyboard state with priority ---
    const letterUpper = cu.letter.toUpperCase();
    const existingKeys = nextPerWordKeys.get(cu.word_id) || new Map<string, FeedbackStatus>();
    const keysCopy = new Map(existingKeys);
    keysCopy.set(letterUpper, mergeKeyboardFeedback(keysCopy.get(letterUpper), cu.feedback));
    nextPerWordKeys.set(cu.word_id, keysCopy);
  }

  return {
    previousGuesses: nextPrevGuesses,
    previousFeedback: nextPrevFeedback,
    confirmedCorrect: nextConfirmed,
    perWordUsedKeys: nextPerWordKeys,
  };
}

/**
 * Build the full keyboard state Map for a single word, including purple propagation
 * at crossover tiles. Replaces the 40-line usedKeys memo in Game.tsx.
 *
 * Purple propagation rule:
 * - At a crossover tile, if the active word has 'present' and the crossing word
 *   does NOT also have 'present', mark the letter 'purple' in the keyboard.
 * - This tells the player the letter exists in one direction but not (known) in the other.
 *
 * @param wordId - The active word ID
 * @param words - All game words
 * @param perWordUsedKeys - Per-word keyboard state from guess history
 * @param previousFeedback - Per-word tile feedback from previous guesses
 * @param previousGuesses - Per-word previous guess strings
 * @param prefilledGuess - The prefilled guess string (from solved crossover letters)
 * @returns Keyboard Map with correct > purple > present > absent priority
 */
export function buildKeyboardStateForWord(
  wordId: string,
  words: GameWord[],
  perWordUsedKeys: Map<string, Map<string, FeedbackStatus>>,
  previousFeedback: Map<string, Map<number, ServerFeedback>>,
  previousGuesses: Map<string, string>,
  prefilledGuess: string,
): Map<string, FeedbackStatus> {
  // Start with the base keyboard state for this word
  const base = new Map<string, FeedbackStatus>(perWordUsedKeys.get(wordId) || new Map());

  // Prefilled letters (from solved crossover words) are always correct
  for (let i = 0; i < prefilledGuess.length; i++) {
    if (prefilledGuess[i] !== ' ') {
      base.set(prefilledGuess[i].toUpperCase(), 'correct');
    }
  }

  // Purple propagation pass: check crossover tiles for the active word
  const activeWord = words.find(w => w.id === wordId);
  if (!activeWord) return base;

  const activeCells = getCellsForWord(
    activeWord.start_row, activeWord.start_col, wordOrLen(activeWord), activeWord.direction
  );
  const activePrevFb = previousFeedback.get(wordId);
  const activePrevGuess = previousGuesses.get(wordId);

  // Forward pass: active word has 'present' at crossover → check if crossing word also has 'present'
  if (activePrevFb && activePrevGuess) {
    activeCells.forEach((cell, idx) => {
      const fb = activePrevFb.get(idx);
      if (fb !== 'present') return;

      const letter = (activePrevGuess[idx] || '').toUpperCase();
      if (!letter || letter === ' ') return;
      if (base.get(letter) === 'correct') return;

      const cellKey = `${cell.row}-${cell.col}`;

      for (const otherWord of words) {
        if (otherWord.id === wordId || otherWord.is_solved) continue;
        const otherCells = getCellsForWord(
          otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction
        );
        const otherIdx = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (otherIdx === -1) continue;

        const crossFb = previousFeedback.get(otherWord.id)?.get(otherIdx);
        if (crossFb === 'present') {
          // Both present → orange (stays as 'present')
        } else {
          // Present in active word only → purple
          base.set(letter, 'purple');
        }
        break;
      }
    });
  }

  // Reverse pass: propagate feedback from crossing words at intersection positions.
  // 'present' in one direction only → purple; 'absent' in crossing word → absent on this keyboard.
  for (const otherWord of words) {
    if (otherWord.id === wordId || otherWord.is_solved) continue;
    const otherPrevFb = previousFeedback.get(otherWord.id);
    const otherPrevGuess = previousGuesses.get(otherWord.id);
    if (!otherPrevFb || !otherPrevGuess) continue;

    const otherCells = getCellsForWord(
      otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction
    );

    otherCells.forEach((otherCell, otherIdx) => {
      const crossFb = otherPrevFb.get(otherIdx);
      if (!crossFb) return;

      // Find matching cell in active word
      const activeIdx = activeCells.findIndex(
        c => c.row === otherCell.row && c.col === otherCell.col
      );
      if (activeIdx === -1) return;

      const letter = (otherPrevGuess[otherIdx] || '').toUpperCase();
      if (!letter || letter === ' ') return;
      if (base.get(letter) === 'correct') return;

      if (crossFb === 'present') {
        // If active word also has 'present' at this position → orange, not purple
        const activeFbAtPos = activePrevFb?.get(activeIdx);
        if (activeFbAtPos === 'present') return;
        base.set(letter, 'purple');
      } else if (crossFb === 'absent') {
        // Propagate absent from crossing word — only if active word has no higher-priority info
        const existing = base.get(letter);
        if (!existing) {
          base.set(letter, 'absent');
        }
      }
    });
  }

  return base;
}

/**
 * Enrich banner feedback with 'purple' status for crossover tiles.
 * Purple indicates a letter is 'present' in exactly one direction at an intersection.
 *
 * Moved from gameLogic.ts to centralize all crossover color logic.
 *
 * @param fbMap - Base feedback map from the guess (correct/present/absent)
 * @param wordId - The word this guess was for
 * @param crossoverFb - Crossover feedback entries from the guess record
 * @param currentWords - Current word list for finding intersections
 * @returns Enriched feedback map with 'purple' added where applicable
 */
export function enrichBannerFeedbackWithPurple(
  fbMap: Map<number, ServerFeedback>,
  wordId: string,
  crossoverFb: CrossoverFeedbackEntry[] | null | undefined,
  currentWords: GameWord[],
): Map<number, FeedbackStatus> {
  const enriched = new Map<number, FeedbackStatus>(fbMap);
  const wordObj = currentWords.find(w => w.id === wordId);
  if (!wordObj) return enriched;
  const wLen = wordOrLen(wordObj);
  const activeCells = getCellsForWord(wordObj.start_row, wordObj.start_col, wLen, wordObj.direction);

  fbMap.forEach((fb, idx) => {
    if (fb !== 'present') return;
    const cell = activeCells[idx];
    if (!cell) return;
    const cellKey = `${cell.row}-${cell.col}`;

    let hasUnsolvedCross = false;
    let crossHasPresent = false;
    let hasCrossoverData = false;
    for (const otherWord of currentWords) {
      if (otherWord.id === wordId || otherWord.is_solved) continue;
      const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction);
      const otherIdx = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
      if (otherIdx !== -1) {
        hasUnsolvedCross = true;
        if (crossoverFb) {
          for (const cf of crossoverFb) {
            if (cf.word_id === otherWord.id && cf.index === otherIdx) {
              hasCrossoverData = true;
              if (cf.feedback === 'present') {
                crossHasPresent = true;
              }
              break;
            }
          }
        }
        break;
      }
    }
    // Only upgrade to purple when we have explicit crossover data showing NOT present
    // If no crossover data exists for this position, keep as orange (present)
    if (hasUnsolvedCross && hasCrossoverData && !crossHasPresent) {
      enriched.set(idx, 'purple');
    }
    // Both present → stays 'present' (orange) — no change needed
    // No crossover data → stays 'present' (orange) — we can't determine direction
  });
  return enriched;
}

/**
 * Resolve the display color for a cell in the grid at a crossover position.
 * Used by WordSearchGrid's getCellContent to replace inline crossover logic.
 *
 * Examines feedback from all intersecting unsolved words at a cell position
 * and returns the resolved color using crossover rules.
 *
 * @param activeFb - Feedback from the active/primary word (may be undefined)
 * @param cellEntries - All words intersecting this cell with their feedback
 * @param previousFeedback - Per-word feedback Maps
 * @param activeWordId - The currently active word (if any)
 * @returns Resolved feedback: 'correct' | 'present' | 'purple' | 'absent' | original activeFb
 */
export function resolveGridCellCrossoverColor(
  activeFb: ServerFeedback | undefined | null,
  cellEntries: Array<{ wordId: string; cellIndex: number; isSolved: boolean }>,
  previousFeedback: Map<string, Map<number, ServerFeedback>>,
  activeWordId: string | null,
): FeedbackStatus | undefined {
  // For active word view: check crossing unsolved words
  if (activeFb === 'present' || activeFb === 'absent' || activeFb === undefined) {
    const crossingEntries = cellEntries.filter(e => !e.isSolved && e.wordId !== activeWordId);
    if (crossingEntries.length > 0) {
      let crossHasPresent = false;
      let crossHasCorrect = false;
      let crossHasAbsent = false;
      for (const { wordId: crossWordId, cellIndex: crossIdx } of crossingEntries) {
        const crossFb = previousFeedback.get(crossWordId)?.get(crossIdx);
        if (crossFb === 'correct') { crossHasCorrect = true; break; }
        if (crossFb === 'present') crossHasPresent = true;
        if (crossFb === 'absent') crossHasAbsent = true;
      }
      if (crossHasCorrect) {
        return activeFb === undefined ? 'correct' : 'correct';
      }
      if (activeFb === 'present' && !crossHasPresent) return 'purple';
      if (activeFb === 'absent' && crossHasPresent) return 'purple';
      if (activeFb === undefined && crossHasPresent) return 'purple';
      if (activeFb === undefined && crossHasAbsent) return 'absent';
    }
  }
  return activeFb as FeedbackStatus | undefined;
}

/**
 * Resolve crossover color for inactive (non-active) word tiles displayed on the grid.
 * Used when showing previous guesses for words that are NOT the currently active word.
 *
 * @param intersectingWords - All unsolved words at this cell position
 * @param previousFeedback - Per-word feedback Maps
 * @returns Resolved feedback status or null
 */
export function resolveInactiveCrossoverColor(
  intersectingWords: Array<{ wordId: string; cellIndex: number }>,
  previousFeedback: Map<string, Map<number, ServerFeedback>>,
): FeedbackStatus | null {
  if (intersectingWords.length < 2) return null;

  let correctFound = false;
  let presentCount = 0;
  for (const { wordId, cellIndex } of intersectingWords) {
    const fb = previousFeedback.get(wordId)?.get(cellIndex);
    if (fb === 'correct') { correctFound = true; break; }
    if (fb === 'present') presentCount++;
  }

  if (correctFound) return 'correct';
  if (presentCount >= 2) return 'present';  // Orange — present in both words
  if (presentCount === 1) return 'purple';  // Purple — present in one word only
  return null;
}
