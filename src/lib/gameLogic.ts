/**
 * Pure game logic functions extracted from the Game component.
 * These are stateless transformers that derive UI state from raw database records.
 * Extracting them eliminates duplication and makes them independently testable.
 * @module lib/gameLogic
 */
import { getCellsForWord } from '@/lib/wordSearchGenerator';
import type {
  GameWord, DerivedGuessState, GuessRecord, CrossoverFeedbackEntry, LastGuessBanner,
} from '@/types/game';
import { getWordLen, wordOrLen } from '@/types/game';
import {
  mergeKeyboardFeedback,
  enrichBannerFeedbackWithPurple as _enrichBannerFeedbackWithPurple,
} from '@/lib/feedbackEngine';

// Re-export from feedbackEngine for backward compatibility
export { enrichBannerFeedbackWithPurple } from '@/lib/feedbackEngine';

/**
 * Pure transformer: derives all guess-related UI state from raw DB rows.
 * This is the SINGLE SOURCE OF TRUTH for board guess state.
 *
 * Used by: initial load, turn-handoff sync, channel (re)subscribe sync.
 *
 * Algorithm:
 * 1. Build guess history chronologically (DB returns desc, we reverse).
 * 2. Find latest opponent guess and latest overall guess.
 * 3. Derive per-word display + keyboard state (correct > present > absent priority).
 * 4. Crossover propagation: for each guess, write its letters into crossing words
 *    at intersection cells. Process chronologically so newest letter wins.
 *    Skip propagation if the target word has a more recent direct guess.
 * 5. Apply persisted crossover_feedback from each guess to fill in server-computed
 *    feedback at intersection positions.
 *
 * @param savedGuesses - Guess rows ordered by created_at DESC
 * @param words - Current word list (may include solved words)
 * @param localUserId - The current user's ID, used to identify opponent guesses
 */
export function deriveGuessState(
  savedGuesses: GuessRecord[],
  words: GameWord[],
  localUserId: string,
): DerivedGuessState {
  const prevGuessMap = new Map<string, string>();
  const prevFbMap = new Map<string, Map<number, 'correct' | 'present' | 'absent'>>();
  const keyboardMap = new Map<string, Map<string, 'correct' | 'present' | 'absent'>>();
  const confirmedMap = new Map<string, Map<number, string>>();
  const historyMap = new Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>();

  // savedGuesses arrive in desc created_at order; build history chronologically
  for (const g of [...savedGuesses].reverse()) {
    const arr = historyMap.get(g.word_id) || [];
    arr.push({ guess: g.guess, feedback: g.feedback as string[], userId: g.user_id });
    historyMap.set(g.word_id, arr);
  }

  // Find latest opponent guess and latest guess overall (first in desc order)
  let lastOpponentGuess: DerivedGuessState['lastOpponentGuess'] = null;
  const lastGuessOverall: DerivedGuessState['lastGuessOverall'] = savedGuesses.length > 0 ? savedGuesses[0] : null;
  for (const g of savedGuesses) {
    if (g.user_id !== localUserId) { lastOpponentGuess = g; break; }
  }

  // Derive per-word display + keyboard state from ALL guesses (desc order)
  for (const g of savedGuesses) {
    const wordObj = words.find(w => w.id === g.word_id);
    if (!wordObj || wordObj.is_solved) continue;

    const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;

    // Skip display/keyboard for correct guesses (word is about to be solved)
    if (g.is_correct) {
      // Still accumulate confirmed correct positions
      const guessUpper = g.guess.toUpperCase();
      fbArray.forEach((fb, idx) => {
        if (fb === 'correct') {
          const wc = confirmedMap.get(g.word_id) || new Map<number, string>();
          wc.set(idx, guessUpper[idx]);
          confirmedMap.set(g.word_id, wc);
        }
      });
      continue;
    }

    // Most recent guess per word for display (first seen in desc = most recent)
    if (!prevGuessMap.has(g.word_id)) {
      prevGuessMap.set(g.word_id, g.guess);
      const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
      fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
      prevFbMap.set(g.word_id, fbMap);
    }

    // Accumulate confirmed correct positions from ALL guesses
    const guessUpper = g.guess.toUpperCase();
    fbArray.forEach((fb, idx) => {
      if (fb === 'correct') {
        const wc = confirmedMap.get(g.word_id) || new Map<number, string>();
        wc.set(idx, guessUpper[idx]);
        confirmedMap.set(g.word_id, wc);
      }
    });

    // Accumulate keyboard state from ALL guesses (correct > present > absent priority)
    const usedKeysForWord = keyboardMap.get(g.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
    fbArray.forEach((fb, idx) => {
      const letter = guessUpper[idx];
      if (!letter) return;
      const existing = usedKeysForWord.get(letter);
      if (fb === 'correct') usedKeysForWord.set(letter, 'correct');
      else if (fb === 'present' && existing !== 'correct') usedKeysForWord.set(letter, 'present');
      else if (!existing) usedKeysForWord.set(letter, 'absent');
    });
    keyboardMap.set(g.word_id, usedKeysForWord);
  }

  // ─── Crossover propagation ───
  // Ensures the most recent letter wins at intersection cells.
  // Build a cell→word index map for quick crossover lookup.
  const cellToWordIndex = new Map<string, Array<{ wordId: string; cellIndex: number }>>();
  for (const w of words) {
    if (w.is_solved) continue;
    const cells = getCellsForWord(w.start_row, w.start_col, w.word?.length ?? w.word_length ?? 0, w.direction);
    cells.forEach((cell, idx) => {
      const key = `${cell.row}-${cell.col}`;
      const arr = cellToWordIndex.get(key) || [];
      arr.push({ wordId: w.id, cellIndex: idx });
      cellToWordIndex.set(key, arr);
    });
  }

  // Process guesses in chronological order (oldest→newest) so newest letter wins
  const chronological = [...savedGuesses].reverse();

  // Pre-compute each word's latest direct-guess index in chronological order
  // so we can avoid overwriting a word's own newer guess with an older crossing propagation
  const latestDirectGuessIdx = new Map<string, number>();
  for (let i = 0; i < chronological.length; i++) {
    latestDirectGuessIdx.set(chronological[i].word_id, i); // last write = most recent
  }

  for (let gIdx = 0; gIdx < chronological.length; gIdx++) {
    const g = chronological[gIdx];
    const wordObj = words.find(w => w.id === g.word_id);
    if (!wordObj) continue;
    // Allow solved words to propagate their letters to unsolved crossing words
    const guessUpper = g.guess.toUpperCase();
    const cells = getCellsForWord(wordObj.start_row, wordObj.start_col, wordObj.word?.length ?? wordObj.word_length ?? 0, wordObj.direction);
    for (let i = 0; i < cells.length; i++) {
      const cellKey = `${cells[i].row}-${cells[i].col}`;
      const entries = cellToWordIndex.get(cellKey);
      if (!entries || entries.length < 2) continue; // not a crossover
      // Write this guess's letter into all OTHER words at this cell
      for (const entry of entries) {
        if (entry.wordId === g.word_id) continue;
        const otherWord = words.find(w => w.id === entry.wordId);
        if (!otherWord || otherWord.is_solved) continue;
        // Don't overwrite if the target word has a MORE RECENT direct guess
        const targetLatestIdx = latestDirectGuessIdx.get(entry.wordId);
        if (targetLatestIdx !== undefined && targetLatestIdx > gIdx) continue;
        const wLen = otherWord.word?.length ?? otherWord.word_length ?? 0;
        let existing = prevGuessMap.get(entry.wordId) || '';
        if (existing.length < wLen) existing = existing.padEnd(wLen, ' ');
        const arr = existing.split('');
        const oldLetter = arr[entry.cellIndex];
        arr[entry.cellIndex] = guessUpper[i];
        prevGuessMap.set(entry.wordId, arr.join(''));
        // Only clear feedback if the letter actually changed — preserving valid feedback
        if (oldLetter !== guessUpper[i]) {
          const fb = prevFbMap.get(entry.wordId);
          if (fb?.has(entry.cellIndex)) {
            const fbCopy = new Map(fb);
            fbCopy.delete(entry.cellIndex);
            prevFbMap.set(entry.wordId, fbCopy);
          }
        }
      }
    }
  }

  // ─── Apply persisted crossover_feedback from each guess ───
  // Each guess may contain crossover_feedback entries that record the server's
  // feedback for letters at intersection positions in crossing words.
  for (const g of chronological) {
    const cf = g.crossover_feedback as CrossoverFeedbackEntry[] | null;
    if (!cf || !Array.isArray(cf)) continue;
    for (const entry of cf) {
      const targetWord = words.find(w => w.id === entry.word_id);
      if (!targetWord || targetWord.is_solved) continue;
      // Skip stale feedback -- letter at this position was overwritten by a newer guess
      const currentPrevGuess = prevGuessMap.get(entry.word_id) || '';
      const currentLetter = currentPrevGuess[entry.index];
      if (currentLetter && currentLetter !== ' ' &&
        currentLetter.toUpperCase() !== entry.letter.toUpperCase()) {
        continue;
      }
      // Apply feedback to prevFbMap
      const fb = prevFbMap.get(entry.word_id) || new Map<number, 'correct' | 'present' | 'absent'>();
      const fbCopy = new Map(fb);
      const existingFb = fbCopy.get(entry.index);
      if (existingFb !== 'correct') {
        fbCopy.set(entry.index, entry.feedback as 'correct' | 'present' | 'absent');
      }
      prevFbMap.set(entry.word_id, fbCopy);
      // If correct, also write to confirmedMap
      if (entry.feedback === 'correct') {
        const wc = confirmedMap.get(entry.word_id) || new Map<number, string>();
        wc.set(entry.index, entry.letter);
        confirmedMap.set(entry.word_id, wc);
      }
      // Propagate crossover feedback to keyboard state for the target word
      const letterUpper = entry.letter.toUpperCase();
      const usedKeysForTarget = keyboardMap.get(entry.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
      const existingKeyFb = usedKeysForTarget.get(letterUpper);
      const crossFb = entry.feedback as 'correct' | 'present' | 'absent';
      if (crossFb === 'correct') {
        usedKeysForTarget.set(letterUpper, 'correct');
      } else if (crossFb === 'present' && existingKeyFb !== 'correct') {
        usedKeysForTarget.set(letterUpper, 'present');
      } else if (crossFb === 'absent' && !existingKeyFb) {
        usedKeysForTarget.set(letterUpper, 'absent');
      }
      keyboardMap.set(entry.word_id, usedKeysForTarget);
    }
  }

  return {
    allGuessHistory: historyMap,
    previousGuesses: prevGuessMap,
    previousFeedback: prevFbMap,
    perWordUsedKeys: keyboardMap,
    confirmedCorrect: confirmedMap,
    lastOpponentGuess,
    lastGuessOverall,
  };
}

/**
 * Calculate chain-solved bonus points for a correct guess.
 * Chain-solved words are other correct guesses by the same user at the same timestamp,
 * inserted simultaneously by the DB when a crossover completion solves additional words.
 *
 * @param bannerGuess - The primary guess being displayed in the banner
 * @param allGuesses - All guesses for the game
 * @param words - Current word list with point values
 */
export function getChainBonusPoints(
  bannerGuess: { word_id: string; user_id: string; created_at?: string; is_correct: boolean },
  allGuesses: Array<{ word_id: string; is_correct: boolean; user_id: string; created_at?: string }>,
  words: GameWord[],
): number {
  if (!bannerGuess.is_correct || !bannerGuess.created_at) return 0;
  let bonus = 0;
  for (const g of allGuesses) {
    if (g.word_id === bannerGuess.word_id) continue;
    if (!g.is_correct || g.user_id !== bannerGuess.user_id) continue;
    if (g.created_at !== bannerGuess.created_at) continue;
    const w = words.find(w => w.id === g.word_id);
    if (w) bonus += w.points;
  }
  return bonus;
}

/**
 * Enrich banner feedback with 'purple' status for crossover tiles.
 * Purple indicates a letter is 'present' in the active word but the crossing
 * unsolved word does NOT have 'present' feedback at that intersection —
 * meaning the letter exists in one direction but not (yet known) in the other.
 *
 * @param fbMap - Base feedback map from the guess (correct/present/absent)
 * @param wordId - The word this guess was for
 * @param crossoverFb - Crossover feedback entries from the guess record
 * @param currentWords - Current word list for finding intersections
 * @returns Enriched feedback map with 'purple' added where applicable
 */
export function enrichBannerFeedbackWithPurple(
  fbMap: Map<number, 'correct' | 'present' | 'absent'>,
  wordId: string,
  crossoverFb: CrossoverFeedbackEntry[] | null | undefined,
  currentWords: GameWord[],
): Map<number, 'correct' | 'present' | 'absent' | 'purple'> {
  const enriched = new Map<number, 'correct' | 'present' | 'absent' | 'purple'>(fbMap);
  const wordObj = currentWords.find(w => w.id === wordId);
  if (!wordObj) return enriched;
  const wLen = wordOrLen(wordObj);
  const activeCells = getCellsForWord(wordObj.start_row, wordObj.start_col, wLen, wordObj.direction);

  fbMap.forEach((fb, idx) => {
    if (fb !== 'present') return;
    const cell = activeCells[idx];
    if (!cell) return;
    const cellKey = `${cell.row}-${cell.col}`;

    // Check if this position has a crossing unsolved word
    let hasUnsolvedCross = false;
    let crossHasPresent = false;
    for (const otherWord of currentWords) {
      if (otherWord.id === wordId || otherWord.is_solved) continue;
      const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction);
      const otherIdx = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
      if (otherIdx !== -1) {
        hasUnsolvedCross = true;
        // Check crossover_feedback for this crossing word at this position
        if (crossoverFb) {
          for (const cf of crossoverFb) {
            if (cf.word_id === otherWord.id && cf.index === otherIdx && cf.feedback === 'present') {
              crossHasPresent = true;
              break;
            }
          }
        }
        break;
      }
    }
    if (hasUnsolvedCross && !crossHasPresent) {
      enriched.set(idx, 'purple');
    }
  });
  return enriched;
}

/**
 * Build the "last guess" banner data from a guess record.
 * Deduplicates the identical logic that previously appeared in both
 * syncBoardFromServer and the initial fetchGame effect.
 *
 * Also fixes a bug where the original syncBoardFromServer version only set
 * lastPlayedWordId inside the `else` (incorrect guess) branch.
 *
 * @param bannerGuess - The guess record to build the banner for
 * @param words - Current word list for looking up point values
 * @param localUserId - Current user ID to determine "You played" vs opponent name
 * @param participants - Game participants for resolving opponent display names
 * @param allGuesses - All guesses for computing chain bonus points
 */
export function buildBannerGuess(
  bannerGuess: GuessRecord,
  words: GameWord[],
  localUserId: string,
  participants: Array<{ user_id: string; profiles?: { display_name: string; avatar_url?: string | null } }>,
  allGuesses: GuessRecord[],
): { lastGuess: LastGuessBanner; lastPlayedWordId: string } {
  const g = bannerGuess;
  const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
  const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
  fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
  const crossoverFb = g.crossover_feedback as CrossoverFeedbackEntry[] | null;
  const enrichedFb = enrichBannerFeedbackWithPurple(fbMap, g.word_id, crossoverFb, words);
  const isOwn = g.user_id === localUserId;
  const playerName = isOwn
    ? undefined
    : (participants.find(p => p.user_id === g.user_id)?.profiles?.display_name || 'Opponent');

  if (g.is_correct) {
    const wordObj = words.find(w => w.id === g.word_id);
    const chainBonus = getChainBonusPoints(g, allGuesses, words);
    return {
      lastGuess: { word: g.guess.toUpperCase(), points: (wordObj?.points ?? 0) + chainBonus, feedback: enrichedFb, playerName },
      lastPlayedWordId: g.word_id,
    };
  }
  return {
    lastGuess: { word: g.guess.toUpperCase(), feedback: enrichedFb, playerName },
    lastPlayedWordId: g.word_id,
  };
}
