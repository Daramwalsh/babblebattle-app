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
import { mergeKeyboardFeedback, enrichBannerFeedbackWithPurple } from '@/lib/feedbackEngine';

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
  const historyMap = new Map<string, Array<import('@/types/game').GuessHistoryEntry>>();

  // savedGuesses arrive in desc created_at order; build history chronologically
  for (const g of [...savedGuesses].reverse()) {
    const arr = historyMap.get(g.word_id) || [];
    arr.push({ guess: g.guess, feedback: g.feedback as string[], userId: g.user_id, crossoverFeedback: g.crossover_feedback as CrossoverFeedbackEntry[] | null });
    historyMap.set(g.word_id, arr);
  }

  // Find latest guess overall: scope to the newest timestamp batch, prefer primary (non-chain-solved)
  let lastGuessOverall: DerivedGuessState['lastGuessOverall'] = null;
  if (savedGuesses.length > 0) {
    const latestTs = savedGuesses[0].created_at;
    const latestBatch = savedGuesses.filter(g => g.created_at === latestTs);
    lastGuessOverall = latestBatch.find(g => !g.is_chain_solved) ?? latestBatch[0];
  }

  // Find latest opponent guess: scope to their newest timestamp batch, prefer primary
  let lastOpponentGuess: DerivedGuessState['lastOpponentGuess'] = null;
  const firstOpp = savedGuesses.find(g => g.user_id !== localUserId);
  if (firstOpp) {
    const oppTs = firstOpp.created_at;
    const oppBatch = savedGuesses.filter(g => g.user_id !== localUserId && g.created_at === oppTs);
    lastOpponentGuess = oppBatch.find(g => !g.is_chain_solved) ?? oppBatch[0];
  }

  // Derive per-word display + keyboard state from ALL guesses (desc order)
  for (const g of savedGuesses) {
    const wordObj = words.find(w => w.id === g.word_id);
    if (!wordObj) continue;
    const isSolved = wordObj.is_solved;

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

    // Most recent guess per word for display — only for unsolved words
    if (!isSolved && !prevGuessMap.has(g.word_id)) {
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

    // Accumulate keyboard state from ALL guesses using centralized priority merge
    const usedKeysForWord = keyboardMap.get(g.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
    fbArray.forEach((fb, idx) => {
      const letter = guessUpper[idx];
      if (!letter) return;
      usedKeysForWord.set(letter, mergeKeyboardFeedback(usedKeysForWord.get(letter), fb) as 'correct' | 'present' | 'absent');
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
      // Stale = the letter at this position was overwritten by a newer guess.
      // Stale entries must NOT colour the tile (it shows a different letter now),
      // but the letter-level knowledge they carry is permanent: the letter was
      // ruled in/out for this word, and a 'correct' result never expires.
      const currentPrevGuess = prevGuessMap.get(entry.word_id) || '';
      const currentLetter = currentPrevGuess[entry.index];
      const isStale = Boolean(currentLetter) && currentLetter !== ' ' &&
        currentLetter.toUpperCase() !== entry.letter.toUpperCase();

      if (!isStale) {
        // Apply feedback to prevFbMap
        const fb = prevFbMap.get(entry.word_id) || new Map<number, 'correct' | 'present' | 'absent'>();
        const fbCopy = new Map(fb);
        const existingFb = fbCopy.get(entry.index);
        if (existingFb !== 'correct') {
          fbCopy.set(entry.index, entry.feedback as 'correct' | 'present' | 'absent');
        }
        prevFbMap.set(entry.word_id, fbCopy);
      }

      // If correct, also write to confirmedMap (true regardless of staleness)
      if (entry.feedback === 'correct') {
        const wc = confirmedMap.get(entry.word_id) || new Map<number, string>();
        wc.set(entry.index, entry.letter);
        confirmedMap.set(entry.word_id, wc);
      }
      // Propagate crossover feedback to keyboard state using centralized priority merge
      const letterUpper = entry.letter.toUpperCase();
      const usedKeysForTarget = keyboardMap.get(entry.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
      usedKeysForTarget.set(letterUpper, mergeKeyboardFeedback(usedKeysForTarget.get(letterUpper), entry.feedback as 'correct' | 'present' | 'absent') as 'correct' | 'present' | 'absent');
      keyboardMap.set(entry.word_id, usedKeysForTarget);
    }
  }

  // ─── Solved-crossover confirmation pass ───
  // Letters at intersections with solved words are confirmed correct for the unsolved word.
  // This ensures the stale present cleanup has full knowledge of confirmed positions.
  for (const solvedWord of words.filter(w => w.is_solved)) {
    const solvedCells = getCellsForWord(solvedWord.start_row, solvedWord.start_col, solvedWord.word?.length ?? solvedWord.word_length ?? 0, solvedWord.direction);
    const solvedLetters = (solvedWord.word ?? '').toUpperCase();
    solvedCells.forEach((cell, idx) => {
      const cellKey = `${cell.row}-${cell.col}`;
      // Check if any unsolved word shares this cell
      const entries = cellToWordIndex.get(cellKey);
      if (!entries) return;
      for (const entry of entries) {
        const letter = solvedLetters[idx];
        if (!letter) continue;
        // Add to confirmedMap
        const wc = confirmedMap.get(entry.wordId) || new Map<number, string>();
        wc.set(entry.cellIndex, letter);
        confirmedMap.set(entry.wordId, wc);
        // Merge 'correct' into keyboard state
        const usedKeys = keyboardMap.get(entry.wordId) || new Map<string, 'correct' | 'present' | 'absent'>();
        usedKeys.set(letter, mergeKeyboardFeedback(usedKeys.get(letter), 'correct') as 'correct' | 'present' | 'absent');
        keyboardMap.set(entry.wordId, usedKeys);
      }
    });
  }

  // ─── Stale 'present' cleanup pass ───
  // After crossover propagation, confirmed positions may account for letters
  // that were previously marked 'present' at other positions. Downgrade those
  // stale 'present' entries to 'absent'.
  for (const [wordId, fbMap] of prevFbMap.entries()) {
    const confirmed = confirmedMap.get(wordId);
    if (!confirmed || confirmed.size === 0) continue;

    // Count confirmed letters for this word
    const confirmedLetterCounts = new Map<string, number>();
    for (const [, letter] of confirmed) {
      const upper = letter.toUpperCase();
      confirmedLetterCounts.set(upper, (confirmedLetterCounts.get(upper) || 0) + 1);
    }

    // Count letters already 'correct' in feedback (these are already accounted for)
    const correctInFeedback = new Map<string, number>();
    const guess = prevGuessMap.get(wordId);
    if (!guess) continue;
    const guessUpper = guess.toUpperCase();
    for (const [idx, fb] of fbMap) {
      if (fb === 'correct') {
        const letter = guessUpper[idx];
        if (letter) correctInFeedback.set(letter, (correctInFeedback.get(letter) || 0) + 1);
      }
    }

    // For each 'present' entry, check if the letter is now fully accounted for
    let downgraded = false;
    const downgradedLetterCounts = new Map<string, number>();
    for (const [idx, fb] of fbMap) {
      if (fb !== 'present') continue;
      const letter = guessUpper[idx];
      if (!letter) continue;
      const confirmedCount = confirmedLetterCounts.get(letter) || 0;
      if (confirmedCount === 0) continue;
      const alreadyCorrect = correctInFeedback.get(letter) || 0;
      const alreadyDowngraded = downgradedLetterCounts.get(letter) || 0;
      const unaccountedSupply = confirmedCount - alreadyCorrect;
      if (unaccountedSupply > alreadyDowngraded) {
        fbMap.set(idx, 'absent');
        downgradedLetterCounts.set(letter, alreadyDowngraded + 1);
        downgraded = true;
      }
    }

    // Update keyboard state if we downgraded any letters
    if (downgraded) {
      const usedKeys = keyboardMap.get(wordId);
      if (usedKeys) {
        for (const [letter] of downgradedLetterCounts) {
          // Check if any 'present' feedback remains for this letter
          let hasPresent = false;
          for (const [idx2, fb2] of fbMap) {
            if (fb2 === 'present' && guessUpper[idx2] === letter) {
              hasPresent = true;
              break;
            }
          }
          // If no 'present' remains and it's not 'correct', downgrade keyboard
          if (!hasPresent && usedKeys.get(letter) === 'present') {
            // Check if confirmed has this letter (should show correct via confirmed)
            if (confirmedLetterCounts.has(letter)) {
              usedKeys.set(letter, 'correct');
            } else {
              usedKeys.set(letter, 'absent');
            }
          }
        }
      }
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

  if (typeof g.points_awarded === 'number') {
    return {
      lastGuess: { word: g.guess.toUpperCase(), points: g.points_awarded, feedback: enrichedFb, playerName },
      lastPlayedWordId: g.word_id,
    };
  }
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
