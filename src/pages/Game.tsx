import React, { useEffect, useRef, useState, useCallback } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, Home } from "lucide-react";
import GameMenu from "@/components/game/GameMenu";
import GameOverOverlay from "@/components/game/GameOverOverlay";
import GameChat from "@/components/game/GameChat";
import GazumpedOverlay from "@/components/game/GazumpedOverlay";
import EmojiRain from "@/components/game/EmojiRain";
import PlayerCardsWithNotch from "@/components/game/PlayerCardsWithNotch";
import { useToast } from "@/hooks/use-toast";
import { generateBoard, reconstructBoardFromWords, getCellsForWord, type BoardCell } from "@/lib/wordSearchGenerator";
import { loadDictionary, loadWordPool, isWordInDictionary, type DictionaryType } from "@/lib/dictionaryLoader";
import { WordSearchGrid } from "@/components/game/WordSearchGrid";
import { Keyboard } from "@/components/game/Keyboard";
import { getScrabbleLetterValue, getLetterMultiplier, type ScoreAnimData } from "@/lib/scrabbleValues";

interface GameData {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
  board_seed: string;
  current_turn_user_id: string | null;
  game_participants: {
    user_id: string;
    score: number;
    status: string;
    profiles: {
      display_name: string;
      avatar_url: string | null;
    };
  }[];
}

interface GameWord {
  id: string;
  word: string | null;
  word_length: number;
  start_row: number;
  start_col: number;
  direction: string;
  is_solved: boolean;
  solved_by_user_id: string | null;
  points: number;
}

// Helper to get word length whether word string is available or not
const getWordLen = (w: GameWord) => w.word?.length ?? w.word_length ?? 0;
// Helper for getCellsForWord — pass word string if available, otherwise length
const wordOrLen = (w: GameWord): string | number => w.word ?? w.word_length ?? 0;

// ─── Pure transformer: derives all guess-related state from raw DB rows ───
// This is the SINGLE SOURCE OF TRUTH for board guess state.
// Used by: initial load, turn-handoff sync, channel (re)subscribe sync.
interface DerivedGuessState {
  allGuessHistory: Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>;
  previousGuesses: Map<string, string>;
  previousFeedback: Map<string, Map<number, 'correct' | 'present' | 'absent'>>;
  perWordUsedKeys: Map<string, Map<string, 'correct' | 'present' | 'absent'>>;
  confirmedCorrect: Map<string, Map<number, string>>;
  lastOpponentGuess: { word_id: string; guess: string; feedback: any; is_correct: boolean; user_id: string; crossover_feedback?: any; created_at?: string } | null;
  lastGuessOverall: { word_id: string; guess: string; feedback: any; is_correct: boolean; user_id: string; crossover_feedback?: any; created_at?: string } | null;
}

function deriveGuessState(
  savedGuesses: Array<{ word_id: string; guess: string; feedback: any; is_correct: boolean; user_id: string; crossover_feedback?: any; created_at?: string }>,
  words: GameWord[],
  localUserId: string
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

    // Accumulate keyboard state from ALL guesses (correct > present > absent)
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

  // ─── Crossover propagation: ensure most recent letter wins at intersection cells ───
  // Build a cell→word index map for quick crossover lookup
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
  for (const g of chronological) {
    const cf = g.crossover_feedback as Array<{ word_id: string; index: number; letter: string; feedback: string }> | null;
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

/** Calculate chain-solved bonus points for a correct guess by finding other correct guesses
 *  by the same user at the same timestamp (chain-solved words inserted simultaneously by DB) */
function getChainBonusPoints(
  bannerGuess: { word_id: string; user_id: string; created_at?: string; is_correct: boolean },
  allGuesses: Array<{ word_id: string; is_correct: boolean; user_id: string; created_at?: string }>,
  words: GameWord[]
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

const Game = () => {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();
  const [game, setGame] = useState<GameData | null>(null);
  const [words, setWords] = useState<GameWord[]>([]);
  const [board, setBoard] = useState<BoardCell[][]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string>("");
  const [solvedCells, setSolvedCells] = useState<Set<string>>(new Set());
  const [wordCells, setWordCells] = useState<Set<string>>(new Set());
  const [activeWordId, setActiveWordId] = useState<string | null>(null);
  const [guesses, setGuesses] = useState<Map<string, string>>(new Map());
  const [letterFeedback, setLetterFeedback] = useState<Map<string, Map<number, 'correct' | 'present' | 'absent'>>>(new Map());
  const [previousGuesses, setPreviousGuesses] = useState<Map<string, string>>(new Map());
  const [previousFeedback, setPreviousFeedback] = useState<Map<string, Map<number, 'correct' | 'present' | 'absent'>>>(new Map());
  const [perWordUsedKeys, setPerWordUsedKeys] = useState<Map<string, Map<string, 'correct' | 'present' | 'absent'>>>(new Map());
  const [lastGuess, setLastGuess] = useState<{ word: string; points?: number; feedback: Map<number, 'correct' | 'present' | 'absent' | 'purple'>; playerName?: string } | null>(null);

  // Helper: enrich banner feedback with purple for letters 'present' in only one direction at crossover tiles
  const enrichBannerFeedbackWithPurple = useCallback((
    fbMap: Map<number, 'correct' | 'present' | 'absent'>,
    wordId: string,
    crossoverFb: Array<{ word_id: string; index: number; letter: string; feedback: string }> | null | undefined,
    currentWords: typeof words,
  ): Map<number, 'correct' | 'present' | 'absent' | 'purple'> => {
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
  }, [words]);
  const [dictionary, setDictionary] = useState<Set<string>>(new Set());
  const [confirmedCorrect, setConfirmedCorrect] = useState<Map<string, Map<number, string>>>(new Map());
  const [allGuessHistory, setAllGuessHistory] = useState<Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>>(new Map());
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [lastPlayedWordId, setLastPlayedWordId] = useState<string | null>(null);
  const [scoreAnims, setScoreAnims] = useState<ScoreAnimData[]>([]);
  const [wordScoreAnim, setWordScoreAnim] = useState<{ wordId: string; points: number; delay: number } | null>(null);
  const [showGazumped, setShowGazumped] = useState(false);
  const [emojiRainEmoji, setEmojiRainEmoji] = useState<string | null>(null);

  const wordsRef = useRef<GameWord[]>(words);
  const guessesRef = useRef<Map<string, string>>(guesses);
  const activeWordIdRef = useRef<string | null>(activeWordId);
  const previousGuessesRef = useRef<Map<string, string>>(previousGuesses);
  const previousFeedbackRef = useRef<Map<string, Map<number, 'correct' | 'present' | 'absent'>>>(previousFeedback);
  const confirmedCorrectRef = useRef<Map<string, Map<number, string>>>(confirmedCorrect);
  const allGuessHistoryRef = useRef<Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>>(allGuessHistory);
  const userIdRef = useRef<string>(userId);
  useEffect(() => { userIdRef.current = userId; }, [userId]);
  const dictionaryRef = useRef<Set<string>>(dictionary);
  useEffect(() => { dictionaryRef.current = dictionary; }, [dictionary]);
  const gameRef = useRef<GameData | null>(game);
  useEffect(() => { gameRef.current = game; }, [game]);

  // ─── Sync guard: prevents overlapping syncBoardFromServer calls ───
  const isSyncingRef = useRef(false);
  const pendingSyncRef = useRef<string | null>(null);
  // ─── Channel ref for broadcast signaling ───
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const setActiveWordIdSafe = (id: string | null) => {
    activeWordIdRef.current = id;
    setActiveWordId(id);
  };

  const setGuessEnforced = (wordId: string, rawGuess: string) => {
    const latestWords = wordsRef.current;
    const word = latestWords.find(w => w.id === wordId);
    if (!word) return;
    const prefilled = getPrefilledGuess(word, latestWords);
    const enforced = rawGuess.split('').map((ch, i) => {
      if (i < prefilled.length && prefilled[i] !== ' ') return prefilled[i];
      return ch;
    }).join('');
    setGuesses(prev => {
      const next = new Map(prev);
      next.set(wordId, enforced);
      guessesRef.current = next;
      return next;
    });
  };

  const getPrefilledGuess = (targetWord: GameWord, allWords: GameWord[]): string => {
    const targetCells = getCellsForWord(targetWord.start_row, targetWord.start_col, wordOrLen(targetWord), targetWord.direction);
    const prefilledArray = new Array(getWordLen(targetWord)).fill(' ');
    targetCells.forEach((cell, index) => {
      const cellKey = `${cell.row}-${cell.col}`;
      for (const solvedWord of allWords) {
        if (!solvedWord.is_solved) continue;
        const solvedCellsList = getCellsForWord(solvedWord.start_row, solvedWord.start_col, wordOrLen(solvedWord), solvedWord.direction);
        const solvedIndex = solvedCellsList.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (solvedIndex !== -1) {
          prefilledArray[index] = solvedWord.word![solvedIndex];
          break;
        }
      }
    });
    // Use confirmedCorrect for accumulated green positions
    const confirmed = confirmedCorrectRef.current.get(targetWord.id);
    if (confirmed) {
      for (const [pos, letter] of confirmed.entries()) {
        if (pos < prefilledArray.length && prefilledArray[pos] === ' ') {
          prefilledArray[pos] = letter;
        }
      }
    }
    targetCells.forEach((cell, index) => {
      if (prefilledArray[index] !== ' ') return;
      const cellKey = `${cell.row}-${cell.col}`;
      for (const otherWord of allWords) {
        if (otherWord.is_solved || otherWord.id === targetWord.id) continue;
        const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction);
        const otherIndex = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (otherIndex !== -1) {
          const otherConfirmed = confirmedCorrectRef.current.get(otherWord.id);
          if (otherConfirmed?.has(otherIndex)) {
            prefilledArray[index] = otherConfirmed.get(otherIndex)!;
            break;
          }
        }
      }
    });
    return prefilledArray.join('');
  };

  const usedKeys = (() => {
    if (!activeWordId) return new Map<string, 'correct' | 'present' | 'absent' | 'purple'>();
    const base = new Map<string, 'correct' | 'present' | 'absent' | 'purple'>(
      perWordUsedKeys.get(activeWordId) || new Map()
    );
    const activeWord = words.find(w => w.id === activeWordId);
    if (activeWord && board.length > 0) {
      const prefilled = getPrefilledGuess(activeWord, words);
      for (let i = 0; i < prefilled.length; i++) {
        if (prefilled[i] !== ' ') {
          base.set(prefilled[i].toUpperCase(), 'correct');
        }
      }
      // Check for purple: letter is 'present' in active word but not in crossing word
      const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, wordOrLen(activeWord), activeWord.direction);
      const activePrevFb = previousFeedback.get(activeWordId);
      const activePrevGuess = previousGuesses.get(activeWordId);
      if (activePrevFb && activePrevGuess) {
        activeCells.forEach((cell, idx) => {
          const fb = activePrevFb.get(idx);
          if (fb !== 'present') return;
          const cellKey = `${cell.row}-${cell.col}`;
          const letter = (activePrevGuess[idx] || '').toUpperCase();
          if (!letter) return;
          let crossHasPresent = false;
          let hasUnsolvedCross = false;
          for (const otherWord of words) {
            if (otherWord.id === activeWordId) continue;
            if (otherWord.is_solved) continue;
            const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction);
            const otherIdx = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
            if (otherIdx !== -1) {
              hasUnsolvedCross = true;
              const otherFb = previousFeedback.get(otherWord.id)?.get(otherIdx);
              if (otherFb === 'present') crossHasPresent = true;
              break;
            }
          }
          if (hasUnsolvedCross && !crossHasPresent && base.get(letter) !== 'correct') {
            base.set(letter, 'purple');
          }
        });
      }
    }
    return base;
  })();

  const updateSolvedCells = useCallback((wordsList: GameWord[]) => {
    const solved = new Set<string>();
    wordsList.forEach(word => {
      if (!word.is_solved) return;
      const cells = getCellsForWord(word.start_row, word.start_col, wordOrLen(word), word.direction);
      cells.forEach(c => solved.add(`${c.row}-${c.col}`));
    });
    setSolvedCells(solved);
  }, []);

  // ─── Authoritative board sync ───
  const syncBoardFromServer = useCallback(async (reason: string) => {
    if (!gameId || !userIdRef.current) return;
    if (isSyncingRef.current) {
      // Queue this request so it runs after the current sync finishes
      console.log(`[sync] Queuing "${reason}" — already syncing`);
      pendingSyncRef.current = reason;
      return;
    }
    isSyncingRef.current = true;
    console.log(`[sync] syncBoardFromServer("${reason}") started`);

    try {
      const [gameRes, wordsRes, participantsRes, guessesRes] = await Promise.all([
        supabase.from("games").select("current_turn_user_id, status, updated_at").eq("id", gameId).single(),
        supabase.from("game_words_safe").select("*").eq("game_id", gameId),
        (supabase.from("game_participants").select("user_id, score, status, profiles(display_name, avatar_url)") as any).eq("game_id", gameId),
        supabase.from("game_guesses").select("word_id, guess, feedback, is_correct, user_id, crossover_feedback, created_at")
          .eq("game_id", gameId).order("created_at", { ascending: false }),
      ]);

      if (!gameRes.data || !wordsRes.data) {
        console.warn(`[sync] Missing data for "${reason}"`, gameRes.error, wordsRes.error);
        return;
      }

      const gd = gameRes.data as any;
      const rawWords = wordsRes.data as any[];
      const fetchedWords: GameWord[] = rawWords.map((w: any) => ({
        ...w,
        word_length: w.word_length ?? w.word?.length ?? 0,
      }));
      const isOver = gd.status === 'resigned' || gd.status === 'completed';
      const finalWords = isOver ? fetchedWords.map(w => ({ ...w, is_solved: true })) : fetchedWords;

      // Update game status + participants
      setGame(prev => {
        if (!prev) return prev;
        const turnChanged = prev.current_turn_user_id !== gd.current_turn_user_id;
        const nowMyTurn = gd.current_turn_user_id === userIdRef.current;
        if (turnChanged && nowMyTurn && gd.status === 'active') {
          toast({ title: "Your turn!", description: "It's your turn to guess." });
        }
        return {
          ...prev,
          current_turn_user_id: gd.current_turn_user_id,
          status: gd.status,
          updated_at: gd.updated_at ?? prev.updated_at,
          game_participants: participantsRes.data || prev.game_participants,
        };
      });

      // Update words + solved cells
      wordsRef.current = finalWords;
      setWords(finalWords);
      updateSolvedCells(finalWords);

      if (isOver) {
        setActiveWordIdSafe(null);
      }

      // Derive all guess state from the full snapshot
      const savedGuesses = guessesRes.data || [];
      const derived = deriveGuessState(savedGuesses, finalWords, userIdRef.current);

      setAllGuessHistory(derived.allGuessHistory);
      allGuessHistoryRef.current = derived.allGuessHistory;
      setPreviousGuesses(derived.previousGuesses);
      previousGuessesRef.current = derived.previousGuesses;
      setPreviousFeedback(derived.previousFeedback);
      previousFeedbackRef.current = derived.previousFeedback;
      setPerWordUsedKeys(derived.perWordUsedKeys);
      setConfirmedCorrect(derived.confirmedCorrect);
      confirmedCorrectRef.current = derived.confirmedCorrect;

      // Restore last guess banner (opponent or own)
      const bannerGuess = derived.lastGuessOverall;
      if (bannerGuess) {
        const g = bannerGuess;
        const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
        const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
        fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
        const crossoverFb = g.crossover_feedback as Array<{ word_id: string; index: number; letter: string; feedback: string }> | null;
        const enrichedFb = enrichBannerFeedbackWithPurple(fbMap, g.word_id, crossoverFb, finalWords);
        const isOwn = g.user_id === userIdRef.current;
        const participants = participantsRes.data || gameRef.current?.game_participants || [];
        const playerName = isOwn ? undefined : (participants.find((p: any) => p.user_id === g.user_id)?.profiles?.display_name || 'Opponent');
        if (g.is_correct) {
          const wordObj = finalWords.find(w => w.id === g.word_id);
          const chainBonus = getChainBonusPoints(g, savedGuesses, finalWords);
          setLastGuess({ word: g.guess.toUpperCase(), points: (wordObj?.points ?? 0) + chainBonus, feedback: enrichedFb, playerName });
        } else {
          setLastGuess({ word: g.guess.toUpperCase(), feedback: enrichedFb, playerName });
        setLastPlayedWordId(bannerGuess.word_id);
      }
      }

      // Clear stale local typing buffer on turn handoff — server state is authoritative
      if (reason === 'turn_to_me' || reason === 'subscribed' || reason === 'broadcast_turn') {
        setGuesses(new Map());
        guessesRef.current = new Map();
        setLetterFeedback(new Map());
        setActiveWordIdSafe(null);
      }

      console.log(`[sync] syncBoardFromServer("${reason}") complete`);
    } catch (e) {
      console.warn(`[sync] syncBoardFromServer("${reason}") failed:`, e);
    } finally {
      isSyncingRef.current = false;
      // Process queued sync request
      const pending = pendingSyncRef.current;
      if (pending) {
        pendingSyncRef.current = null;
        console.log(`[sync] Processing queued sync: "${pending}"`);
        syncBoardFromServer(pending);
      }
    }
  }, [gameId, toast, updateSolvedCells]);

  // ─── Initial game load ───
  useEffect(() => {
    const fetchGame = async () => {
      if (!gameId) { navigate("/dashboard"); return; }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { navigate("/auth"); return; }
      setUserId(user.id);

      const { data, error } = await (supabase.from("games").select(`
        id, status, created_at, updated_at, board_seed, current_turn_user_id,
        game_participants(user_id, score, status, profiles(display_name, avatar_url))
      `) as any).eq("id", gameId).single();

      if (error) {
        console.error("Error fetching game:", error);
        toast({ title: "Error", description: "Failed to load game.", variant: "destructive" });
        navigate("/dashboard");
        return;
      }

      setGame(data);

      const dictType = ((data as any).dictionary || 'international') as DictionaryType;
      const [loadedDictionary, loadedWordPool] = await Promise.all([
        loadDictionary(dictType),
        loadWordPool(dictType),
      ]);
      setDictionary(loadedDictionary);

      const { data: existingWords, error: wordsError } = await supabase
        .from("game_words_safe").select("*").eq("game_id", gameId);

      if (wordsError) { console.error("Error fetching words:", wordsError); setLoading(false); return; }

      let finalWords: GameWord[];
      let finalBoard: BoardCell[][];

      if (existingWords && existingWords.length > 0) {
        finalWords = (existingWords as any[]).map((w: any) => ({
          ...w,
          word_length: w.word_length ?? w.word?.length ?? 0,
        }));
        finalBoard = reconstructBoardFromWords(
          finalWords.map(w => ({ word: w.word, word_length: w.word_length, start_row: w.start_row, start_col: w.start_col, direction: w.direction })),
          data.board_seed
        );
      } else {
        const { board: generatedBoard, words: generatedWords } = generateBoard(data.board_seed, 15, loadedDictionary, loadedWordPool);
        finalBoard = generatedBoard;
        const wordsToInsert = generatedWords.map(w => ({
          game_id: gameId, word: w.word, start_row: w.startRow, start_col: w.startCol, direction: w.direction, points: w.points,
        }));
        const { data: insertedWords, error: insertError } = await supabase
          .from("game_words").insert(wordsToInsert).select();
        if (insertError) { console.error("Error inserting words:", insertError); setLoading(false); return; }
        finalWords = (insertedWords || []).map((w: any) => ({ ...w, word_length: w.word?.length ?? 0 }));
      }

      // If game is already over, reveal all words
      if (data.status === 'resigned' || data.status === 'completed') {
        finalWords = finalWords.map(w => ({ ...w, is_solved: true }));
      }

      setWords(finalWords);
      wordsRef.current = finalWords;
      setBoard(finalBoard);
      updateSolvedCells(finalWords);

      const wordCellsSet = new Set<string>();
      finalWords.forEach(word => {
        const cells = getCellsForWord(word.start_row, word.start_col, wordOrLen(word), word.direction);
        cells.forEach(c => wordCellsSet.add(`${c.row}-${c.col}`));
      });
      setWordCells(wordCellsSet);

      // ─── Hydrate guess state using the shared pure transformer ───
      const { data: savedGuesses } = await supabase
        .from("game_guesses").select("word_id, guess, feedback, is_correct, user_id, crossover_feedback, created_at")
        .eq("game_id", gameId).order("created_at", { ascending: false });

      if (savedGuesses && savedGuesses.length > 0) {
        const derived = deriveGuessState(savedGuesses, finalWords, user.id);
        setAllGuessHistory(derived.allGuessHistory);
        allGuessHistoryRef.current = derived.allGuessHistory;
        setPreviousGuesses(derived.previousGuesses);
        previousGuessesRef.current = derived.previousGuesses;
        setPreviousFeedback(derived.previousFeedback);
        previousFeedbackRef.current = derived.previousFeedback;
        setPerWordUsedKeys(derived.perWordUsedKeys);
        setConfirmedCorrect(derived.confirmedCorrect);
        confirmedCorrectRef.current = derived.confirmedCorrect;

        // Restore last guess banner on initial load
        const bannerGuess = derived.lastGuessOverall;
        if (bannerGuess) {
          const g = bannerGuess;
          const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
          const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
          fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
          const crossoverFb = g.crossover_feedback as Array<{ word_id: string; index: number; letter: string; feedback: string }> | null;
          const enrichedFb = enrichBannerFeedbackWithPurple(fbMap, g.word_id, crossoverFb, finalWords);
          const isOwn = g.user_id === user.id;
          const participants = data.game_participants || [];
          const playerName = isOwn ? undefined : (participants.find((p: any) => p.user_id === g.user_id)?.profiles?.display_name || 'Opponent');
          if (g.is_correct) {
            const wordObj = finalWords.find(w => w.id === g.word_id);
            const chainBonus = getChainBonusPoints(g, savedGuesses || [], finalWords);
            setLastGuess({ word: g.guess.toUpperCase(), points: (wordObj?.points ?? 0) + chainBonus, feedback: enrichedFb, playerName });
          } else {
            setLastGuess({ word: g.guess.toUpperCase(), feedback: enrichedFb, playerName });
          }
          setLastPlayedWordId(bannerGuess.word_id);
        }
      }
      setLoading(false);
    };
    fetchGame();
  }, [gameId, navigate, toast, updateSolvedCells]);

  // ─── Realtime subscription with auto-reconnect ───
  useEffect(() => {
    if (!gameId) return;
    let isActive = true;
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let currentChannel: ReturnType<typeof supabase.channel> | null = null;
    let intentionalRemoval = false;
    let backoff = 5000;

    const createChannel = () => {
      if (!isActive) return;
      if (currentChannel) {
        intentionalRemoval = true;
        supabase.removeChannel(currentChannel);
        currentChannel = null;
      }

      const channel = supabase
        .channel(`game-${gameId}`)
        // ─── Live guess INSERT: immediate UI responsiveness for opponent guesses ───
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_guesses', filter: `game_id=eq.${gameId}` },
          (payload) => {
            console.log('[RT] game_guesses INSERT received');
            const g = payload.new as { word_id: string; guess: string; feedback: any; is_correct: boolean; user_id: string };

            // Append to history (only for opponent; local guesses added in handleEnter)
            if (g.user_id !== userIdRef.current) {
              // Eagerly update ref so gazumped check below sees it
              const updatedHistory = new Map(allGuessHistoryRef.current);
              const existingArr = updatedHistory.get(g.word_id) || [];
              const isDuplicate = existingArr.some(
                e => e.guess.toUpperCase() === g.guess.toUpperCase() && e.userId === g.user_id
              );
              if (!isDuplicate) {
                const arr = [...existingArr];
                arr.push({ guess: g.guess, feedback: g.feedback as string[], userId: g.user_id });
                updatedHistory.set(g.word_id, arr);
              }
              allGuessHistoryRef.current = updatedHistory;
              setAllGuessHistory(updatedHistory);
            }

            // Update lastGuess banner for opponent
            if (g.user_id !== userIdRef.current) {
              const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
              const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
              fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
              const realtimeCfBanner = (payload.new as any).crossover_feedback as Array<{ word_id: string; index: number; letter: string; feedback: string }> | null;
              const enrichedFb = enrichBannerFeedbackWithPurple(fbMap, g.word_id, realtimeCfBanner, wordsRef.current);
              const opponentName = gameRef.current?.game_participants.find(p => p.user_id === g.user_id)?.profiles.display_name || 'Opponent';
              if (g.is_correct) {
                const wordObj = wordsRef.current.find(w => w.id === g.word_id);
                setLastGuess({ word: g.guess.toUpperCase(), points: wordObj?.points, feedback: enrichedFb, playerName: opponentName });

                // ─── Gazumped detection: did current user have more progress than the solver? ───
                const wordHistory = allGuessHistoryRef.current.get(g.word_id) || [];
                // Deduplicate by (guess, userId) to handle race conditions, then exclude the solving guess
                const seen = new Set<string>();
                const deduped = wordHistory.filter(e => {
                  const key = `${e.guess.toUpperCase()}:${e.userId}`;
                  if (seen.has(key)) return false;
                  seen.add(key);
                  return true;
                });
                const priorHistory = deduped.slice(0, -1);
                const myCorrectPositions = new Set<number>();
                const opponentCorrectPositions = new Set<number>();
                for (const entry of priorHistory) {
                  entry.feedback.forEach((fb, idx) => {
                    if (fb === 'correct') {
                      if (entry.userId === userIdRef.current) {
                        myCorrectPositions.add(idx);
                      } else {
                        opponentCorrectPositions.add(idx);
                      }
                    }
                  });
                }
                console.log('[Gazumped check]', { wordId: g.word_id, myCorrect: myCorrectPositions.size, opponentCorrect: opponentCorrectPositions.size });
                // Skip gazumped if this solve ends the game (all words will be solved)
                const remainingUnsolved = wordsRef.current.filter(w => !w.is_solved && w.id !== g.word_id);
                const isGameEnding = remainingUnsolved.length === 0;
                if (myCorrectPositions.size > 0 && myCorrectPositions.size > opponentCorrectPositions.size && !isGameEnding) {
                  setTimeout(() => setShowGazumped(true), 1200);
                }
              } else {
                setLastGuess({ word: g.guess.toUpperCase(), feedback: enrichedFb, playerName: opponentName });
              }
            }

            // Apply opponent's incorrect guess to board overlays
            if (!g.is_correct && g.user_id !== userIdRef.current) {
              const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
              const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
              fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
              setPreviousGuesses(prev => { const next = new Map(prev); next.set(g.word_id, g.guess); previousGuessesRef.current = next; return next; });
              setPreviousFeedback(prev => { const next = new Map(prev); next.set(g.word_id, fbMap); previousFeedbackRef.current = next; return next; });
              const guessUpper = g.guess.toUpperCase();
              setPerWordUsedKeys(prev => {
                const next = new Map(prev);
                const usedKeysForWord = new Map(next.get(g.word_id) || new Map<string, 'correct' | 'present' | 'absent'>());
                fbArray.forEach((fb, idx) => {
                  const letter = guessUpper[idx];
                  if (!letter) return;
                  const existing = usedKeysForWord.get(letter);
                  if (fb === 'correct') usedKeysForWord.set(letter, 'correct');
                  else if (fb === 'present' && existing !== 'correct') usedKeysForWord.set(letter, 'present');
                  else if (!existing) usedKeysForWord.set(letter, 'absent');
                });
                next.set(g.word_id, usedKeysForWord);
                return next;
              });
              // Update confirmed correct for opponent guesses
              setConfirmedCorrect(prev => {
                const next = new Map(prev);
                const existing = next.get(g.word_id) || new Map<number, string>();
                const copy = new Map(existing);
                fbArray.forEach((fb, idx) => { if (fb === 'correct') copy.set(idx, guessUpper[idx]); });
                next.set(g.word_id, copy);
                confirmedCorrectRef.current = next;
                return next;
              });
            }

            // Update crossover cells in OTHER words when opponent guesses
            // 1) Clear old data at overlap positions, 2) Write the new letter from opponent's guess
            if (g.user_id !== userIdRef.current) {
              const guessedWord = wordsRef.current.find(w => w.id === g.word_id);
              if (guessedWord) {
                const guessedCells = getCellsForWord(guessedWord.start_row, guessedWord.start_col, wordOrLen(guessedWord), guessedWord.direction);
                // Build a map from cell key -> { guessIndex, letter } for quick lookup
                const guessUpper = g.guess.toUpperCase();
                const guessedCellMap = new Map<string, { guessIdx: number; letter: string }>();
                guessedCells.forEach((cell, idx) => {
                  guessedCellMap.set(`${cell.row}-${cell.col}`, { guessIdx: idx, letter: guessUpper[idx] || '' });
                });

                for (const otherWord of wordsRef.current) {
                  if (otherWord.id === g.word_id || otherWord.is_solved) continue;
                  const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction);
                  const overlaps: Array<{ otherIdx: number; letter: string }> = [];
                  otherCells.forEach((cell, idx) => {
                    const hit = guessedCellMap.get(`${cell.row}-${cell.col}`);
                    if (hit) overlaps.push({ otherIdx: idx, letter: hit.letter });
                  });
                  if (overlaps.length === 0) continue;

                  // Clear current typing guess at overlap
                  setGuesses(prev => {
                    const currentGuess = prev.get(otherWord.id);
                    if (!currentGuess) return prev;
                    const arr = currentGuess.split('');
                    overlaps.forEach(o => { if (o.otherIdx < arr.length) arr[o.otherIdx] = ' '; });
                    const next = new Map(prev);
                    next.set(otherWord.id, arr.join(''));
                    guessesRef.current = next;
                    return next;
                  });

                  // Write the opponent's letter into previousGuesses for the crossing word
                  setPreviousGuesses(prev => {
                    const next = new Map(prev);
                    const wLen = getWordLen(otherWord);
                    let existing = next.get(otherWord.id) || '';
                    if (existing.length < wLen) existing = existing.padEnd(wLen, ' ');
                    const arr = existing.split('');
                    overlaps.forEach(o => { arr[o.otherIdx] = o.letter; });
                    next.set(otherWord.id, arr.join(''));
                    previousGuessesRef.current = next;
                    return next;
                  });

                  // Clear feedback at overlap (the opponent's guess feedback is for THEIR word, not the crossing word)
                  // BUT preserve 'correct' feedback from previous crossover updates
                  setPreviousFeedback(prev => {
                    const prevFb = prev.get(otherWord.id);
                    if (!prevFb) return prev;
                    const copy = new Map(prevFb);
                    let changed = false;
                    overlaps.forEach(o => {
                      if (copy.has(o.otherIdx) && copy.get(o.otherIdx) !== 'correct') {
                        copy.delete(o.otherIdx);
                        changed = true;
                      }
                    });
                    if (!changed) return prev;
                    const next = new Map(prev);
                    next.set(otherWord.id, copy);
                    previousFeedbackRef.current = next;
                    return next;
                  });
                  // Clear confirmedCorrect at overlap indices only if the letter changed
                  setConfirmedCorrect(prev => {
                    const existing = prev.get(otherWord.id);
                    if (!existing) return prev;
                    const copy = new Map(existing);
                    let changed = false;
                    overlaps.forEach(o => {
                      const confirmedLetter = copy.get(o.otherIdx);
                      if (confirmedLetter && confirmedLetter !== o.letter) {
                        copy.delete(o.otherIdx);
                        changed = true;
                      }
                    });
                    if (!changed) return prev;
                    const next = new Map(prev);
                    next.set(otherWord.id, copy);
                    confirmedCorrectRef.current = next;
                    return next;
                  });
                }
              }
            }

            // Re-derive all board state to clean up stale keyboard colors on crossing words
            syncBoardFromServer('opponent_crossover');

            // Apply crossover_feedback from the realtime payload
            const realtimeCf = (payload.new as any).crossover_feedback as Array<{ word_id: string; index: number; letter: string; feedback: string }> | null;
            if (realtimeCf && Array.isArray(realtimeCf) && g.user_id !== userIdRef.current) {
              for (const entry of realtimeCf) {
                const targetWord = wordsRef.current.find(w => w.id === entry.word_id);
                if (!targetWord || targetWord.is_solved) continue;
                if (entry.feedback === 'correct') {
                  setConfirmedCorrect(prev => {
                    const next = new Map(prev);
                    const existing = next.get(entry.word_id) || new Map<number, string>();
                    const copy = new Map(existing);
                    copy.set(entry.index, entry.letter);
                    next.set(entry.word_id, copy);
                    confirmedCorrectRef.current = next;
                    return next;
                  });
                }
                setPreviousFeedback(prev => {
                  const next = new Map(prev);
                  const existing = next.get(entry.word_id) || new Map<number, 'correct' | 'present' | 'absent'>();
                  const fbCopy = new Map(existing);
                  if (fbCopy.get(entry.index) !== 'correct') {
                    fbCopy.set(entry.index, entry.feedback as 'correct' | 'present' | 'absent');
                  }
                  next.set(entry.word_id, fbCopy);
                  previousFeedbackRef.current = next;
                  return next;
                });
              }
              // Propagate crossover feedback to keyboard state for realtime updates
              setPerWordUsedKeys(prev => {
                const next = new Map(prev);
                for (const entry of realtimeCf) {
                  const targetWord = wordsRef.current.find(w => w.id === entry.word_id);
                  if (!targetWord || targetWord.is_solved) continue;
                  const letterUpper = entry.letter.toUpperCase();
                  const existing = next.get(entry.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
                  const copy = new Map(existing);
                  const existingFb = copy.get(letterUpper);
                  const crossFb = entry.feedback as 'correct' | 'present' | 'absent';
                  if (crossFb === 'correct') {
                    copy.set(letterUpper, 'correct');
                  } else if (crossFb === 'present' && existingFb !== 'correct') {
                    copy.set(letterUpper, 'present');
                  } else if (crossFb === 'absent' && !existingFb) {
                    copy.set(letterUpper, 'absent');
                  }
                  next.set(entry.word_id, copy);
                }
                return next;
              });
            }
          })

        // ─── Word solved events ───
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_words', filter: `game_id=eq.${gameId}` },
          (payload) => {
            console.log('[RT] game_words UPDATE received');
            const rawWord = payload.new as any;
            // Mask word for unsolved entries to match game_words_safe view
            const updatedWord: GameWord = {
              ...rawWord,
              word_length: rawWord.word?.length ?? rawWord.word_length ?? 0,
              word: rawWord.is_solved ? rawWord.word : null,
            };
            setWords(prev => {
              const updated = prev.map(w => w.id === updatedWord.id ? updatedWord : w);
              wordsRef.current = updated;
              updateSolvedCells(updated);
              // If all words are now solved, sync to catch game-over status
              if (updated.every(w => w.is_solved)) {
                syncBoardFromServer('all_words_solved');
              }
              return updated;
            });
            // Update scores locally only for opponent solves (own score already updated optimistically)
            if (updatedWord.is_solved && updatedWord.solved_by_user_id && updatedWord.solved_by_user_id !== userIdRef.current) {
              setGame(prev => {
                if (!prev) return prev;
                return {
                  ...prev,
                  game_participants: prev.game_participants.map(p =>
                    p.user_id === updatedWord.solved_by_user_id
                      ? { ...p, score: p.score + updatedWord.points }
                      : p
                  )
                };
              });
            }
          })
        // ─── Game status/turn changes ───
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
          (payload) => {
            console.log('[RT] games UPDATE received');
            const newData = payload.new as any;

            // Optimistically update turn + status from payload for instant UI feedback
            setGame(prev => {
              if (!prev) return prev;
              return { ...prev, current_turn_user_id: newData.current_turn_user_id, status: newData.status };
            });

            // If game ended, reveal all words and do a full sync for final scores
            if (newData.status === 'resigned' || newData.status === 'completed') {
              setWords(prev => {
                const revealed = prev.map(w => ({ ...w, is_solved: true }));
                wordsRef.current = revealed;
                updateSolvedCells(revealed);
                return revealed;
              });
              setActiveWordIdSafe(null);
              syncBoardFromServer('game_ended');
            }

            // Authoritative sync when turn flips to local user — closes all race windows
            const prevTurn = gameRef.current?.current_turn_user_id;
            if (
              newData.current_turn_user_id === userIdRef.current &&
              prevTurn !== userIdRef.current &&
              newData.status === 'active'
            ) {
              syncBoardFromServer('turn_to_me');
            }
          })
        // ─── Broadcast: instant peer-to-peer "turn taken" signal ───
        .on('broadcast', { event: 'turn_taken' }, (payload) => {
          console.log('[RT] broadcast turn_taken received', payload);
          if (payload.payload?.user_id !== userIdRef.current) {
            syncBoardFromServer('broadcast_turn');
          }
        })
        // ─── Broadcast: emoji reaction from opponent ───
        .on('broadcast', { event: 'emoji_reaction' }, (payload) => {
          console.log('[RT] emoji_reaction received', payload);
          if (payload.payload?.user_id !== userIdRef.current) {
            setEmojiRainEmoji(payload.payload?.emoji || '😡');
          }
        })
        // ─── Channel lifecycle: sync on (re)subscribe, reconnect on errors ───
        .subscribe(async (status, err) => {
          console.log(`[RT] Game channel status: ${status}`, err || '');
          if (status === 'SUBSCRIBED') {
            backoff = 5000;
            syncBoardFromServer('subscribed');
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            console.warn(`Game channel ${status}, reconnecting in ${backoff / 1000}s...`);
            if (isActive) {
              reconnectTimeout = setTimeout(createChannel, backoff);
              backoff = Math.min(backoff * 2, 30000);
            }
          } else if (status === 'CLOSED') {
            if (!intentionalRemoval && isActive) {
              console.warn(`Game channel unexpectedly CLOSED, reconnecting in ${backoff / 1000}s...`);
              reconnectTimeout = setTimeout(createChannel, backoff);
              backoff = Math.min(backoff * 2, 30000);
            }
            intentionalRemoval = false;
          }
        });

      currentChannel = channel;
      channelRef.current = channel;
    };

    createChannel();

    return () => {
      isActive = false;
      clearTimeout(reconnectTimeout);
      if (currentChannel) {
        intentionalRemoval = true;
        supabase.removeChannel(currentChannel);
      }
      channelRef.current = null;
    };
  }, [gameId, syncBoardFromServer, updateSolvedCells]);

  // ─── Foreground refetch ───
  useEffect(() => {
    if (!gameId) return;

    // When app returns to foreground, catch up on any missed realtime events
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        console.log('[sync] App returned to foreground — syncing');
        syncBoardFromServer('visibility');
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    // When a push notification arrives while the app is in the foreground,
    // the service worker posts a message to trigger a board sync.
    // This catches the case where Realtime silently dropped the event.
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type === 'PUSH_RECEIVED') {
        console.log('[sync] Push notification received in foreground — syncing');
        syncBoardFromServer('push_received');
      }
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [gameId, syncBoardFromServer]);

  // Merge prefilled letters into guesses when words change (e.g. after a solve)
  useEffect(() => {
    if (words.length === 0 || board.length === 0) return;
    setGuesses(prev => {
      const next = new Map(prev);
      let changed = false;
      for (const word of words) {
        if (word.is_solved) continue;
        const existing = next.get(word.id);
        if (!existing) continue;
        const prefilled = getPrefilledGuess(word, words);
        const merged = existing.split('').map((ch, i) => {
          if (prefilled[i] !== ' ' && ch !== prefilled[i]) { changed = true; return prefilled[i]; }
          return ch;
        }).join('');
        if (changed) next.set(word.id, merged);
      }
      if (changed) { guessesRef.current = next; return next; }
      return prev;
    });
  }, [words]);



  const handleCellClick = (row: number, col: number) => {
    const currentGame = gameRef.current;
    if (currentGame?.status === 'resigned' || currentGame?.status === 'completed') return;
    const latestWords = wordsRef.current;
    const cellKey = `${row}-${col}`;
    // Include solved words so players can tap them to view guess history
    const matchingWords = latestWords.filter(word => {
      const cells = getCellsForWord(word.start_row, word.start_col, wordOrLen(word), word.direction);
      return cells.some(c => `${c.row}-${c.col}` === cellKey);
    });
    if (matchingWords.length === 0) return;
    // Prefer unsolved words when available
    const unsolvedWords = matchingWords.filter(w => !w.is_solved);
    const preferredWords = unsolvedWords.length > 0 ? unsolvedWords : matchingWords;
    if (preferredWords.length === 1) {
      const word = preferredWords[0];
      setActiveWordIdSafe(word.id);
      if (!word.is_solved) {
        const prefilled = getPrefilledGuess(word, latestWords);
        const existing = guessesRef.current.get(word.id) || prefilled;
        const merged = existing.split('').map((ch, i) => prefilled[i] !== ' ' ? prefilled[i] : ch).join('');
        setGuessEnforced(word.id, merged);
      }
      return;
    }
    // Multiple words at this cell — toggle between them
    const currentActive = activeWordIdRef.current;
    if (currentActive && preferredWords.some(w => w.id === currentActive)) {
      const otherWord = preferredWords.find(w => w.id !== currentActive);
      if (otherWord) {
        setActiveWordIdSafe(otherWord.id);
        if (!otherWord.is_solved) {
          const prefilled = getPrefilledGuess(otherWord, latestWords);
          const existing = guessesRef.current.get(otherWord.id) || prefilled;
          const merged = existing.split('').map((ch, i) => prefilled[i] !== ' ' ? prefilled[i] : ch).join('');
          setGuessEnforced(otherWord.id, merged);
        }
        return;
      }
    }
    const selectedWord = preferredWords[0];
    setActiveWordIdSafe(selectedWord.id);
    if (!selectedWord.is_solved) {
      const prefilled = getPrefilledGuess(selectedWord, latestWords);
      const existing = guessesRef.current.get(selectedWord.id) || prefilled;
      const merged = existing.split('').map((ch, i) => prefilled[i] !== ' ' ? prefilled[i] : ch).join('');
      setGuessEnforced(selectedWord.id, merged);
    }
  };

  const handleKeyPress = (key: string) => {
    const currentActiveId = activeWordIdRef.current;
    if (!currentActiveId) return;
    const latestWords = wordsRef.current;
    const latestGuesses = guessesRef.current;
    const activeWord = latestWords.find(w => w.id === currentActiveId);
    if (!activeWord || activeWord.is_solved) return;
    const currentGuess = latestGuesses.get(currentActiveId) || '';
    const guessArray = currentGuess.split('');
    while (guessArray.length < getWordLen(activeWord)) guessArray.push(' ');
    for (let i = 0; i < guessArray.length; i++) {
      if (guessArray[i] === ' ') { guessArray[i] = key; break; }
    }
    setGuessEnforced(currentActiveId, guessArray.join(''));
  };

  const handleBackspace = () => {
    const currentActiveId = activeWordIdRef.current;
    if (!currentActiveId) return;
    const latestWords = wordsRef.current;
    const latestGuesses = guessesRef.current;
    const activeWord = latestWords.find(w => w.id === currentActiveId);
    if (!activeWord || activeWord.is_solved) return;
    const currentGuess = latestGuesses.get(currentActiveId) || '';
    const prefilledGuess = getPrefilledGuess(activeWord, latestWords);
    const guessArray = currentGuess.split('');
    const prefilledArray = prefilledGuess.split('');
    for (let i = guessArray.length - 1; i >= 0; i--) {
      if (guessArray[i] !== ' ' && guessArray[i] !== prefilledArray[i]) {
        guessArray[i] = prefilledArray[i];
        setGuessEnforced(currentActiveId, guessArray.join(''));
        break;
      }
    }
  };

  const acceptedParticipants = game ? game.game_participants.filter(p => p.status === 'accepted') : [];
  const isMultiplayer = acceptedParticipants.length > 1;
  const isMyTurn = !isMultiplayer || game?.current_turn_user_id === userId;

  const handleEnter = async () => {
    const currentActiveId = activeWordIdRef.current;
    if (!currentActiveId) return;
    // Block submission for solved words
    const activeW = wordsRef.current.find(w => w.id === currentActiveId);
    if (activeW?.is_solved) return;
    const currentGame = gameRef.current;
    const currentUserId = userIdRef.current;
    const currentDict = dictionaryRef.current;
    const currentAccepted = currentGame ? currentGame.game_participants.filter(p => p.status === 'accepted') : [];
    const currentIsMultiplayer = currentAccepted.length > 1;
    const currentIsMyTurn = !currentIsMultiplayer || currentGame?.current_turn_user_id === currentUserId;
    if (currentIsMultiplayer && !currentIsMyTurn) {
      toast({ title: "Not your turn", description: "Wait for the other player to guess.", variant: "destructive" });
      return;
    }
    const latestWords = wordsRef.current;
    const latestGuesses = guessesRef.current;
    const activeWord = latestWords.find(w => w.id === currentActiveId);
    if (!activeWord) return;
    const wordLen = getWordLen(activeWord);
    const currentGuess = latestGuesses.get(currentActiveId) || '';
    if (currentGuess.includes(' ') || currentGuess.length !== wordLen) {
      toast({ title: "Incomplete guess", description: `Please enter all ${wordLen} letters.`, variant: "destructive" });
      return;
    }
    if (currentDict.size === 0) {
      toast({ title: "Dictionary loading", description: "Please wait a moment and try again.", variant: "destructive" });
      return;
    }
    if (!isWordInDictionary(currentGuess, currentDict)) {
      toast({ title: "Invalid word", description: `"${currentGuess}" is not in our dictionary, try again!`, variant: "destructive" });
      return;
    }
    const prefilledGuess = getPrefilledGuess(activeWord, latestWords);
    const guessArray = currentGuess.split('');
    const prefilledArray = prefilledGuess.split('');
    for (let i = 0; i < guessArray.length; i++) {
      if (prefilledArray[i] !== ' ') guessArray[i] = prefilledArray[i];
    }
    const finalGuess = guessArray.join('');

    // ─── Bidirectional validation: check crossing words at crossover tiles ───
    const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, wordLen, activeWord.direction);
    const invalidCrossWords: string[] = [];
    for (let i = 0; i < activeCells.length; i++) {
      const cellKey = `${activeCells[i].row}-${activeCells[i].col}`;
      for (const crossWord of latestWords) {
        if (crossWord.id === currentActiveId || crossWord.is_solved) continue;
        const crossCells = getCellsForWord(crossWord.start_row, crossWord.start_col, wordOrLen(crossWord), crossWord.direction);
        const crossIdx = crossCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (crossIdx === -1) continue;
        // Build what the crossing word would look like with this guess's letter
        const crossPrefilled = getPrefilledGuess(crossWord, latestWords);
        const crossArr = crossPrefilled.split('');
        // Place the letter from our guess at the crossover position
        crossArr[crossIdx] = finalGuess[i].toUpperCase();
        // Check if the crossing word is now fully filled
        if (crossArr.every(ch => ch !== ' ')) {
          const crossWordStr = crossArr.join('');
          if (!isWordInDictionary(crossWordStr, currentDict)) {
            invalidCrossWords.push(crossWordStr);
          }
        }
      }
    }
    if (invalidCrossWords.length > 0) {
      const unique = [...new Set(invalidCrossWords)];
      toast({
        title: "Invalid crossing word",
        description: `Your guess would form ${unique.map(w => `"${w}"`).join(', ')} in a crossing direction, which ${unique.length === 1 ? "isn't" : "aren't"} in our dictionary.`,
        variant: "destructive",
      });
      return;
    }

    if (!gameId) return;

    // Submit to server — server is the single source of truth for feedback
    setIsSubmitting(true);
    try {
      const { data, error } = await (supabase.rpc as any)("submit_game_guess", {
        p_game_id: gameId, p_word_id: currentActiveId, p_guess: finalGuess,
      });
      if (error) {
        console.error("Error submitting guess:", error);
        toast({ title: "Error", description: "Failed to submit guess.", variant: "destructive" });
        return;
      }
      if (data?.error === 'not_your_turn') {
        toast({ title: "Not your turn", description: "Wait for the other player.", variant: "destructive" });
        return;
      }
      if (data?.error === 'already_guessed') {
        toast({ title: "Already guessed", description: "That word has already been tried.", variant: "destructive" });
        return;
      }
      if (data?.error) {
        console.error("RPC error:", data.error);
        toast({ title: "Error", description: String(data.error), variant: "destructive" });
        return;
      }

      const result = data as {
        is_correct: boolean;
        points: number;
        feedback: Array<'correct' | 'present' | 'absent'>;
        crossover_updates: Array<{ word_id: string; index: number; letter: string; feedback: 'correct' | 'present' | 'absent' }>;
        chain_solved: Array<{ word_id: string; word: string; points: number }>;
        green_letter_points: number;
      };

      const fbArray = result.feedback || [];
      const feedback = new Map<number, 'correct' | 'present' | 'absent'>();
      fbArray.forEach((fb, idx) => feedback.set(idx, fb));
      const guessWord = finalGuess.toUpperCase();

      if (result.is_correct) {
        // ─── Word solved ───
        setWords(prev => {
          const updated = prev.map(w => w.id === currentActiveId ? { ...w, is_solved: true, solved_by_user_id: currentUserId, word: guessWord } : w);
          wordsRef.current = updated;
          updateSolvedCells(updated);
          return updated;
        });

        let totalPoints = result.points || 0;
        let totalBonusPoints = 0;
        const allSolvedIds = [currentActiveId];

        // Handle chain-solved words from server
        if (result.chain_solved && result.chain_solved.length > 0) {
          for (const cs of result.chain_solved) {
            allSolvedIds.push(cs.word_id);
            totalBonusPoints += cs.points;
          }
          setWords(prev => {
            let updated = [...prev];
            for (const cs of result.chain_solved) {
              updated = updated.map(w => w.id === cs.word_id ? { ...w, is_solved: true, solved_by_user_id: currentUserId, word: cs.word } : w);
            }
            wordsRef.current = updated;
            updateSolvedCells(updated);
            return updated;
          });
        }

        // Update score
        setGame(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            game_participants: prev.game_participants.map(p =>
              p.user_id === currentUserId ? { ...p, score: p.score + totalPoints + totalBonusPoints } : p
            )
          };
        });

        const enrichedCorrectFb = enrichBannerFeedbackWithPurple(feedback, currentActiveId, result.crossover_updates || [], wordsRef.current);
        if (totalBonusPoints > 0) {
          const bonusWordNames = result.chain_solved.map((cs: any) => cs.word.toUpperCase()).join(', ');
          setLastGuess({ word: guessWord, points: totalPoints + totalBonusPoints, feedback: enrichedCorrectFb });
          toast({ title: `Bonus! Also solved ${bonusWordNames}`, description: `+${totalBonusPoints} bonus points!` });
        } else {
          setLastGuess({ word: guessWord, points: totalPoints, feedback: enrichedCorrectFb });
        }

        toast({ title: `You got ${guessWord} for ${totalPoints}pts` });

        // Trigger tile-pop and word score animation on the solved word
        setLastPlayedWordId(currentActiveId);
        setWordScoreAnim({ wordId: currentActiveId, points: totalPoints, delay: 0.6 });

        // Sequentially animate chain-solved words after primary word animation
        if (result.chain_solved && result.chain_solved.length > 0) {
          const primaryWordLen = finalGuess.length;
          // Primary animation duration: 0.5s base + stagger + ~2s of visible pops
          const primaryDuration = 500 + primaryWordLen * 100 + 1800;
          
          result.chain_solved.forEach((cs: { word_id: string; word: string; points: number }, chainIdx: number) => {
            const chainWordLen = cs.word.length;
            // Each chain word gets ~2s of animation time
            const chainDelay = primaryDuration + chainIdx * (chainWordLen * 100 + 2000);
            
            setTimeout(() => {
              setLastPlayedWordId(cs.word_id);
              setWordScoreAnim({ wordId: cs.word_id, points: cs.points, delay: 0.6 });
            }, chainDelay);
          });

          // Clear all animations after everything finishes
          const lastChain = result.chain_solved[result.chain_solved.length - 1];
          const lastChainLen = lastChain.word.length;
          const totalAnimDuration = primaryDuration + (result.chain_solved.length - 1) * (lastChainLen * 100 + 2000) + lastChainLen * 100 + 3500;
          setTimeout(() => {
            setWordScoreAnim(null);
            setLastPlayedWordId(null);
          }, totalAnimDuration);
        } else {
          // Auto-clear animation for single word solve
          setTimeout(() => {
            setWordScoreAnim(null);
            setLastPlayedWordId(null);
          }, 3500);
        }

        // Clean up state for all solved words
        setGuesses(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); guessesRef.current = next; return next; });
        setPreviousGuesses(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); previousGuessesRef.current = next; return next; });
        setPreviousFeedback(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); previousFeedbackRef.current = next; return next; });
        setPerWordUsedKeys(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); return next; });
        setConfirmedCorrect(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); confirmedCorrectRef.current = next; return next; });

        // Apply crossover updates for correct guesses too
        const correctCrossoverUpdates = result.crossover_updates || [];
        if (correctCrossoverUpdates.length > 0) {
          for (const cu of correctCrossoverUpdates) {
            if (cu.feedback === 'correct') {
              setConfirmedCorrect(prev => {
                const next = new Map(prev);
                const existing = next.get(cu.word_id) || new Map<number, string>();
                const copy = new Map(existing);
                copy.set(cu.index, cu.letter);
                next.set(cu.word_id, copy);
                confirmedCorrectRef.current = next;
                return next;
              });
            }
            setPreviousFeedback(prev => {
              const next = new Map(prev);
              const existing = next.get(cu.word_id) || new Map<number, 'correct' | 'present' | 'absent'>();
              const fbCopy = new Map(existing);
              if (fbCopy.get(cu.index) !== 'correct') {
                fbCopy.set(cu.index, cu.feedback);
              }
              next.set(cu.word_id, fbCopy);
              previousFeedbackRef.current = next;
              return next;
            });
            setPreviousGuesses(prev => {
              const next = new Map(prev);
              const otherWord = wordsRef.current.find(w => w.id === cu.word_id);
              const wLen = otherWord ? getWordLen(otherWord) : cu.index + 1;
              let existing = next.get(cu.word_id) || '';
              if (existing.length < wLen) existing = existing.padEnd(wLen, ' ');
              const arr = existing.split('');
              arr[cu.index] = cu.letter;
              next.set(cu.word_id, arr.join(''));
              previousGuessesRef.current = next;
              return next;
            });
          }
          // Propagate crossover keyboard state for correct guess path too
          setPerWordUsedKeys(prev => {
            const next = new Map(prev);
            for (const cu of correctCrossoverUpdates) {
              const letterUpper = cu.letter.toUpperCase();
              const existing = next.get(cu.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
              const copy = new Map(existing);
              const existingFb = copy.get(letterUpper);
              if (cu.feedback === 'correct') {
                copy.set(letterUpper, 'correct');
              } else if (cu.feedback === 'present' && existingFb !== 'correct') {
                copy.set(letterUpper, 'present');
              } else if (cu.feedback === 'absent' && !existingFb) {
                copy.set(letterUpper, 'absent');
              }
              next.set(cu.word_id, copy);
            }
            return next;
          });
        }

        setActiveWordIdSafe(null);

        // Re-sync board to refresh feedback colors on adjacent unsolved words
        syncBoardFromServer('word_solved');

        // Optimistically switch turn so keyboard locks immediately
        if (currentIsMultiplayer) {
          const opponent = currentAccepted.find(p => p.user_id !== currentUserId);
          if (opponent) {
            setGame(prev => prev ? { ...prev, current_turn_user_id: opponent.user_id } : prev);
          }
          // Broadcast instant turn signal to opponent
          channelRef.current?.send({ type: 'broadcast', event: 'turn_taken', payload: { user_id: currentUserId } });
        }
        return;
      }

      // ─── Incorrect guess — use server feedback ───
      // Compute green letter score animation data BEFORE updating confirmedCorrect
      const confirmedBefore = new Map(confirmedCorrectRef.current.get(currentActiveId) || new Map<number, string>());
      const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, wordLen, activeWord.direction);
      const greenAnims: ScoreAnimData[] = [];
      let animCumulativeDelay = 0.3; // initial delay before first animation
      fbArray.forEach((fb, idx) => {
        if (fb === 'correct' && !confirmedBefore.has(idx)) {
          const row = activeCells[idx].row;
          const col = activeCells[idx].col;
          // Skip scoring animation if this cell was already solved by a crossing word
          if (solvedCells.has(`${row}-${col}`)) return;
          const basePoints = getScrabbleLetterValue(guessWord[idx]);
          const multiplier = getLetterMultiplier(row, col);
          greenAnims.push({ row, col, basePoints, multiplier, startDelay: animCumulativeDelay });
          if (multiplier > 1) {
            const extraPoints = (basePoints * multiplier) - basePoints;
            animCumulativeDelay += 0.8 + 0.35 + extraPoints * 0.15 + 0.45 + 0.35;
          } else {
            animCumulativeDelay += 1.0;
          }
        }
      });
      if (greenAnims.length > 0) {
        setScoreAnims(greenAnims);
        // Auto-clear animations after they complete
        setTimeout(() => setScoreAnims([]), (animCumulativeDelay + 1) * 1000);
      }

      const existingKeys = perWordUsedKeys.get(currentActiveId) || new Map<string, 'correct' | 'present' | 'absent'>();
      const newUsedKeys = new Map(existingKeys);
      const wordConfirmed = new Map(confirmedCorrectRef.current.get(currentActiveId) || new Map<number, string>());
      fbArray.forEach((fb, idx) => {
        const letter = guessWord[idx];
        if (fb === 'correct') {
          newUsedKeys.set(letter, 'correct');
          wordConfirmed.set(idx, letter);
        } else if (fb === 'present') {
          if (newUsedKeys.get(letter) !== 'correct') newUsedKeys.set(letter, 'present');
        } else {
          if (!newUsedKeys.has(letter)) newUsedKeys.set(letter, 'absent');
        }
      });

      setPreviousGuesses(prev => { const next = new Map(prev); next.set(currentActiveId, finalGuess); previousGuessesRef.current = next; return next; });
      setPreviousFeedback(prev => { const next = new Map(prev); next.set(currentActiveId, feedback); previousFeedbackRef.current = next; return next; });
      setLetterFeedback(prev => { const next = new Map(prev); next.set(currentActiveId, feedback); return next; });
      setPerWordUsedKeys(prev => { const next = new Map(prev); next.set(currentActiveId, newUsedKeys); return next; });
      setConfirmedCorrect(prev => { const next = new Map(prev); next.set(currentActiveId, wordConfirmed); confirmedCorrectRef.current = next; return next; });

      // Apply crossover updates from server
      const crossoverUpdates = result.crossover_updates || [];
      if (crossoverUpdates.length > 0) {
        const correctUpdates: Array<{ wordId: string; index: number; letter: string }> = [];
        const displayUpdates: Array<{ wordId: string; index: number; letter: string }> = [];
        const letterUpdates: Array<{ wordId: string; index: number; letter: string; feedback: 'correct' | 'present' | 'absent' }> = [];

        for (const cu of crossoverUpdates) {
          displayUpdates.push({ wordId: cu.word_id, index: cu.index, letter: cu.letter });
          // Include ALL feedback types (correct, present, absent) for crossover propagation
          letterUpdates.push({ wordId: cu.word_id, index: cu.index, letter: cu.letter, feedback: cu.feedback });
          if (cu.feedback === 'correct') {
            correctUpdates.push({ wordId: cu.word_id, index: cu.index, letter: cu.letter });
          }
        }

        // Propagate crossover feedback to keyboard state for crossing words
        setPerWordUsedKeys(prev => {
          const next = new Map(prev);
          for (const cu of crossoverUpdates) {
            const letterUpper = cu.letter.toUpperCase();
            const existing = next.get(cu.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
            const copy = new Map(existing);
            const existingFb = copy.get(letterUpper);
            if (cu.feedback === 'correct') {
              copy.set(letterUpper, 'correct');
            } else if (cu.feedback === 'present' && existingFb !== 'correct') {
              copy.set(letterUpper, 'present');
            } else if (cu.feedback === 'absent' && !existingFb) {
              copy.set(letterUpper, 'absent');
            }
            next.set(cu.word_id, copy);
          }
          return next;
        });

        setPreviousGuesses(prev => {
          const next = new Map(prev);
          for (const upd of displayUpdates) {
            const otherWord = wordsRef.current.find(w => w.id === upd.wordId);
            const wLen = otherWord ? getWordLen(otherWord) : upd.index + 1;
            let existing = next.get(upd.wordId) || '';
            if (existing.length < wLen) existing = existing.padEnd(wLen, ' ');
            const arr = existing.split(''); arr[upd.index] = upd.letter; next.set(upd.wordId, arr.join(''));
          }
          previousGuessesRef.current = next; return next;
        });
        setPreviousFeedback(prev => {
          const next = new Map(prev);
          for (const upd of letterUpdates) {
            const existing = next.get(upd.wordId) || new Map<number, 'correct' | 'present' | 'absent'>();
            const fbCopy = new Map(existing);
            if (fbCopy.get(upd.index) !== 'correct') fbCopy.set(upd.index, upd.feedback);
            next.set(upd.wordId, fbCopy);
          }
          const letterUpdateKeys = new Set(letterUpdates.map(u => `${u.wordId}-${u.index}`));
          for (const upd of displayUpdates) {
            const key = `${upd.wordId}-${upd.index}`;
            if (!letterUpdateKeys.has(key)) {
              const existing = next.get(upd.wordId);
              if (existing?.has(upd.index) && existing.get(upd.index) !== 'correct') {
                const fbCopy = new Map(existing);
                fbCopy.delete(upd.index);
                next.set(upd.wordId, fbCopy);
              }
            }
          }
          previousFeedbackRef.current = next; return next;
        });
        setLetterFeedback(prev => {
          const next = new Map(prev);
          for (const upd of letterUpdates) {
            const existing = next.get(upd.wordId) || new Map<number, 'correct' | 'present' | 'absent'>();
            const fbCopy = new Map(existing);
            if (fbCopy.get(upd.index) !== 'correct') fbCopy.set(upd.index, upd.feedback);
            next.set(upd.wordId, fbCopy);
          }
          const letterUpdateKeys = new Set(letterUpdates.map(u => `${u.wordId}-${u.index}`));
          for (const upd of displayUpdates) {
            const key = `${upd.wordId}-${upd.index}`;
            if (!letterUpdateKeys.has(key)) {
              const existing = next.get(upd.wordId);
              if (existing?.has(upd.index) && existing.get(upd.index) !== 'correct') {
                const fbCopy = new Map(existing);
                fbCopy.delete(upd.index);
                next.set(upd.wordId, fbCopy);
              }
            }
          }
          return next;
        });
        if (correctUpdates.length > 0) {
          setConfirmedCorrect(prev => {
            const next = new Map(prev);
            for (const upd of correctUpdates) {
              const existing = next.get(upd.wordId) || new Map<number, string>();
              const copy = new Map(existing); copy.set(upd.index, upd.letter); next.set(upd.wordId, copy);
            }
            confirmedCorrectRef.current = next; return next;
          });
        }
      }

      // Handle chain-solved words from crossover completions
      let chainBonusPoints = 0;
      if (result.chain_solved && result.chain_solved.length > 0) {
        for (const cs of result.chain_solved) {
          setWords(prev => {
            const updated = prev.map(w => w.id === cs.word_id ? { ...w, is_solved: true, solved_by_user_id: currentUserId, word: cs.word } : w);
            wordsRef.current = updated;
            updateSolvedCells(updated);
            return updated;
          });
        }
        chainBonusPoints = result.chain_solved.reduce((sum: number, cs: any) => sum + cs.points, 0);
        if (chainBonusPoints > 0) {
          const bonusWordNames = result.chain_solved.map((cs: any) => cs.word.toUpperCase()).join(', ');
          toast({ title: `Bonus! Also solved ${bonusWordNames}`, description: `+${chainBonusPoints} bonus points!` });
        }
      }

      // Green letter points + chain bonus: update score and show toast
      const greenPts = result.green_letter_points || 0;
      const totalIncorrectPoints = greenPts + chainBonusPoints;
      if (totalIncorrectPoints > 0) {
        setGame(prev => {
          if (!prev) return prev;
          return {
            ...prev,
            game_participants: prev.game_participants.map(p =>
              p.user_id === currentUserId ? { ...p, score: p.score + totalIncorrectPoints } : p
            )
          };
        });
      }
      if (greenPts > 0) {
        toast({ title: `+${greenPts}pts for correct letters` });
      }

      // Append to allGuessHistory
      setAllGuessHistory(prev => {
        const next = new Map(prev);
        const arr = [...(next.get(currentActiveId) || [])];
        arr.push({ guess: guessWord, feedback: fbArray as string[], userId: currentUserId });
        next.set(currentActiveId, arr);
        allGuessHistoryRef.current = next;
        return next;
      });

      const enrichedIncorrectFb = enrichBannerFeedbackWithPurple(feedback, currentActiveId, result.crossover_updates || [], wordsRef.current);
      setLastGuess({ word: guessWord, feedback: enrichedIncorrectFb });
      setGuesses(prev => { const next = new Map(prev); next.delete(currentActiveId); guessesRef.current = next; return next; });
      setActiveWordIdSafe(null);

      // Optimistically switch turn so keyboard locks immediately
      if (currentIsMultiplayer) {
        const opponent = currentAccepted.find(p => p.user_id !== currentUserId);
        if (opponent) {
          setGame(prev => prev ? { ...prev, current_turn_user_id: opponent.user_id } : prev);
        }
        // Broadcast instant turn signal to opponent
        channelRef.current?.send({ type: 'broadcast', event: 'turn_taken', payload: { user_id: currentUserId } });
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  // Global keyboard handler – use refs so the listener always calls the latest functions
  const handleKeyPressRef = useRef(handleKeyPress);
  const handleBackspaceRef = useRef(handleBackspace);
  const handleEnterRef = useRef(handleEnter);
  useEffect(() => { handleKeyPressRef.current = handleKeyPress; }, [handleKeyPress]);
  useEffect(() => { handleBackspaceRef.current = handleBackspace; }, [handleBackspace]);
  useEffect(() => { handleEnterRef.current = handleEnter; }, [handleEnter]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const key = event.key.toUpperCase();
      if (key.length === 1 && key >= 'A' && key <= 'Z') { event.preventDefault(); handleKeyPressRef.current(key); }
      else if (event.key === 'Backspace') { event.preventDefault(); handleBackspaceRef.current(); }
      else if (event.key === 'Enter') { event.preventDefault(); handleEnterRef.current(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => { window.removeEventListener('keydown', handleKeyDown); };
  }, []);

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!game) return null;

  if (game.status === 'waiting') {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-lg font-medium text-foreground text-center">Waiting for your opponent to accept the invite...</p>
        <Button variant="outline" onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
      </div>
    );
  }

  const isGameOver = game.status === 'resigned' || game.status === 'completed';

  const handleResigned = () => {
    setWords(prev => {
      const revealed = prev.map(w => ({ ...w, is_solved: true }));
      wordsRef.current = revealed;
      updateSolvedCells(revealed);
      return revealed;
    });
    setGame(prev => prev ? { ...prev, status: 'resigned' } : prev);
    setActiveWordIdSafe(null);
  };

  const sortedParticipants = [...game.game_participants].sort((a, b) => {
    if (a.user_id === userId) return -1;
    if (b.user_id === userId) return 1;
    return 0;
  });

  const tilesLeft = wordCells.size - solvedCells.size;

  return (
    <div className="h-[100dvh] bg-background overflow-x-hidden flex flex-col">
      <div className="w-full max-w-4xl mx-auto px-1 sm:px-2 flex flex-col flex-1 min-h-0">
        {/* Header */}
        <div className="pb-1.5 mb-1 sm:mb-2 border-b border-gray-800 bg-header-bg -mx-1 sm:-mx-2 px-1 sm:px-2 pt-1.5 sm:pt-2">
          <div className="flex items-center gap-1.5 sm:gap-2 mb-1.5 sm:mb-2 pt-0.5 sm:pt-1">
            <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard")} className="text-white hover:text-white/80 h-8 w-8 flex-shrink-0">
              <Home className="h-4 w-4" />
            </Button>
            {lastGuess ? (
              <div className="flex-1 text-center">
                <div className="flex items-center justify-center flex-wrap gap-1">
                  <span className="text-white text-sm sm:text-base">{lastGuess.playerName ? `${lastGuess.playerName} played ` : 'You played '}</span>
                  <div className="inline-flex gap-0.5">
                    {lastGuess.word.split('').map((letter, index) => {
                      const feedbackType = lastGuess.feedback.get(index);
                      let bgColor = 'bg-gray-600';
                      if (feedbackType === 'correct') bgColor = 'bg-green-600';
                      else if (feedbackType === 'present') bgColor = 'bg-yellow-600';
                      else if (feedbackType === 'purple') bgColor = 'bg-purple-500';
                      return (
                        <div key={index} className={`${bgColor} text-white font-bold text-xs sm:text-sm w-5 h-5 sm:w-6 sm:h-6 flex items-center justify-center rounded`}>
                          {letter}
                        </div>
                      );
                    })}
                  </div>
                  {lastGuess.points !== undefined && <span className="text-white text-sm sm:text-base"> for {lastGuess.points}pts</span>}
                </div>
                <div className="text-gray-400 text-xs sm:text-sm">{tilesLeft} tiles left</div>
              </div>
            ) : (
              <div className="flex-1 text-center text-gray-400 text-xs sm:text-sm">{tilesLeft} tiles left</div>
            )}
            <GameMenu
              gameId={gameId!}
              isMultiplayer={isMultiplayer}
              isMyTurn={isMyTurn}
              gameStatus={game.status}
              onResigned={handleResigned}
              activeWordId={activeWordId}
              guessHistory={allGuessHistory}
              profiles={Object.fromEntries(game.game_participants.map(p => [p.user_id, { displayName: p.profiles.display_name, avatarUrl: p.profiles.avatar_url }]))}
              channelRef={channelRef}
            />
          </div>

          {/* Player Cards */}
          {isMultiplayer && sortedParticipants.length > 1 ? (
            <PlayerCardsWithNotch
              sortedParticipants={sortedParticipants}
              currentTurnUserId={game?.current_turn_user_id ?? null}
              isMultiplayer={isMultiplayer}
              gameId={gameId!}
              userId={userId}
              gameUpdatedAt={game.updated_at ?? game.created_at}
              profiles={Object.fromEntries(game.game_participants.map(p => [p.user_id, { displayName: p.profiles.display_name, avatarUrl: p.profiles.avatar_url }]))}
              onProfileClick={(id) => navigate(`/profile/${id}`)}
            />
          ) : (
            <div className="grid grid-cols-1">
              {sortedParticipants.map((participant) => {
                const isTurn = isMultiplayer && game?.current_turn_user_id === participant.user_id;
                return (
                  <div
                    key={participant.user_id}
                    className={`rounded-lg p-1.5 sm:p-2 transition-colors relative overflow-hidden cursor-pointer ${isTurn ? "border-2 border-primary bg-muted/50" : "border-0 bg-card"}`}
                    onClick={() => navigate(`/profile/${participant.user_id}`)}
                  >
                    <div className="flex items-center gap-1.5 sm:gap-3 h-full">
                      <div className="flex-shrink-0 aspect-square h-full min-h-[1.7rem] max-h-[3.4rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-1">
                        {participant.profiles.avatar_url ? (
                          <img src={participant.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                        ) : (
                          <span className="text-sm sm:text-lg font-bold text-muted-foreground">{participant.profiles.display_name.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="text-[10px] sm:text-xs font-bold truncate">{participant.profiles.display_name}</p>
                        <p className="text-base sm:text-xl font-bold text-primary">{participant.score}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

        </div>

        {/* Top spacer */}
        {!isGameOver && <div className="flex-[1] min-h-1.5 sm:min-h-4" />}

        {/* Game Board */}
        <div className="flex justify-center w-full px-px sm:px-0 relative">
          <div className="w-full max-w-2xl">
            <WordSearchGrid
              board={board}
              solvedCells={solvedCells}
              onCellClick={handleCellClick}
              wordCells={wordCells}
              activeWordId={activeWordId}
              words={words}
              guesses={guesses}
              letterFeedback={letterFeedback}
              previousGuesses={previousGuesses}
              previousFeedback={previousFeedback}
              lastPlayedWordId={lastPlayedWordId}
              guessHistory={allGuessHistory}
              profiles={game ? Object.fromEntries(game.game_participants.map(p => [p.user_id, { displayName: p.profiles.display_name, avatarUrl: p.profiles.avatar_url }])) : undefined}
              scoreAnims={scoreAnims}
              wordScoreAnim={wordScoreAnim}
            />
          </div>
          {isGameOver && (
            <GameOverOverlay
              isMultiplayer={isMultiplayer}
              userId={userId}
              participants={game.game_participants}
              gameStatus={game.status}
              opponentId={game.game_participants.find(p => p.user_id !== userId)?.user_id}
            />
          )}
          <GazumpedOverlay
            visible={showGazumped}
            onReaction={(emoji) => {
              channelRef.current?.send({ type: 'broadcast', event: 'emoji_reaction', payload: { user_id: userId, emoji } });
              setShowGazumped(false);
            }}
            onDismiss={() => setShowGazumped(false)}
          />
        </div>

        <EmojiRain emoji={emojiRainEmoji} onComplete={() => setEmojiRainEmoji(null)} />

        {/* Spacer above keyboard */}
        {!isGameOver && <div className="flex-[1] min-h-1.5 sm:min-h-4" />}

        {!isGameOver && (
          <div className="relative flex justify-center min-h-[4rem]">
            {isMultiplayer && !isMyTurn && (
              <div className="absolute -top-8 left-0 right-0 flex justify-center pointer-events-none"><span className="bg-black/60 text-primary text-sm font-medium px-3 py-1 rounded-md">Waiting for opponent's turn...</span></div>
            )}
            <Keyboard
              onKeyPress={handleKeyPress}
              onBackspace={handleBackspace}
              onEnter={handleEnter}
              usedKeys={usedKeys}
              disabled={!activeWordId || (isMultiplayer && !isMyTurn) || isSubmitting}
            />
          </div>
        )}

        {/* Spacer below keyboard */}
        {!isGameOver && <div className="flex-[1] min-h-1.5 pb-[max(env(safe-area-inset-bottom),0.25rem)]" />}
      </div>
    </div>
  );
};

export default Game;
