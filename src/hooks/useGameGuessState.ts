/**
 * Manages all guess-related state for the Game component.
 * Owns the guess Maps, refs, `syncBoardFromServer`, and `getPrefilledGuess`.
 *
 * The ref-mirroring pattern (useState + useRef pairs) ensures realtime handlers
 * and the global keydown listener always access current values without
 * re-subscribing to channels.
 *
 * @module hooks/useGameGuessState
 */
import { useState, useRef, useCallback, useEffect } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getCellsForWord, type BoardCell } from '@/lib/wordSearchGenerator';
import { useToast } from '@/hooks/use-toast';
import type { GameData, GameWord, GuessRecord, LastGuessBanner } from '@/types/game';
import { getWordLen, wordOrLen } from '@/types/game';
import { deriveGuessState, buildBannerGuess } from '@/lib/gameLogic';
import type { ScoreAnimData } from '@/lib/scrabbleValues';

/** Parameters passed by the Game component to initialize guess state management. */
export interface UseGameGuessStateParams {
  gameId: string | undefined;
  /** Optional callback for gazumped catch-up detection during board sync */
  onGazumped?: () => void;
  /** Dedup set from useGameRealtime — words already triggered via live INSERT handler */
  realtimeGazumpedIdsRef?: React.RefObject<Set<string>>;
}

export function useGameGuessState({ gameId, onGazumped, realtimeGazumpedIdsRef }: UseGameGuessStateParams) {
  const { toast } = useToast();

  // ─── Guess state ───
  const [guesses, setGuesses] = useState<Map<string, string>>(new Map());
  const [letterFeedback, setLetterFeedback] = useState<Map<string, Map<number, 'correct' | 'present' | 'absent'>>>(new Map());
  const [previousGuesses, setPreviousGuesses] = useState<Map<string, string>>(new Map());
  const [previousFeedback, setPreviousFeedback] = useState<Map<string, Map<number, 'correct' | 'present' | 'absent'>>>(new Map());
  const [perWordUsedKeys, setPerWordUsedKeys] = useState<Map<string, Map<string, 'correct' | 'present' | 'absent' | 'purple'>>>(new Map());
  const [confirmedCorrect, setConfirmedCorrect] = useState<Map<string, Map<number, string>>>(new Map());
  const [allGuessHistory, setAllGuessHistory] = useState<Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>>(new Map());
  const [lastGuess, setLastGuess] = useState<LastGuessBanner | null>(null);
  const [lastPlayedWordId, setLastPlayedWordId] = useState<string | null>(null);
  const [scoreAnims, setScoreAnims] = useState<ScoreAnimData[]>([]);
  const [wordScoreAnim, setWordScoreAnim] = useState<{ wordId: string; points: number; delay: number } | null>(null);

  // ─── Refs for stale-closure safety ───
  const guessesRef = useRef(guesses);
  const previousGuessesRef = useRef(previousGuesses);
  const previousFeedbackRef = useRef(previousFeedback);
  const confirmedCorrectRef = useRef(confirmedCorrect);
  const allGuessHistoryRef = useRef(allGuessHistory);

  // ─── Sync guard ───
  const isSyncingRef = useRef(false);
  const pendingSyncRef = useRef<string | null>(null);

  // ─── Gazumped catch-up dedup (mirrors the Set in useGameRealtime) ───
  const gazumpedCatchupIdsRef = useRef<Set<string>>(new Set());
  /** Snapshot of opponent-solved word IDs from the previous server sync. */
  const seenOpponentSolvedIdsRef = useRef<Set<string>>(new Set());
  /** Prevents first sync from replaying historical gazumps as if they were new. */
  const hasGazumpBaselineRef = useRef(false);
  const onGazumpedRef = useRef(onGazumped);
  useEffect(() => { onGazumpedRef.current = onGazumped; }, [onGazumped]);

  // ─── External refs set by Game component ───
  const userIdRef = useRef('');
  const gameRef = useRef<GameData | null>(null);
  const wordsRef = useRef<GameWord[]>([]);

  /**
   * Compute prefilled letters for a word from solved words + confirmed correct positions.
   * Positions occupied by solved crossing words or confirmed-correct letters are locked.
   */
  const getPrefilledGuess = useCallback((targetWord: GameWord, allWords: GameWord[]): string => {
    const targetCells = getCellsForWord(targetWord.start_row, targetWord.start_col, wordOrLen(targetWord), targetWord.direction);
    const prefilledArray = new Array(getWordLen(targetWord)).fill(' ');

    // Fill from solved words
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

    // Fill from confirmed correct positions (own word)
    const confirmed = confirmedCorrectRef.current.get(targetWord.id);
    if (confirmed) {
      for (const [pos, letter] of confirmed.entries()) {
        if (pos < prefilledArray.length && prefilledArray[pos] === ' ') {
          prefilledArray[pos] = letter;
        }
      }
    }

    // Fill from confirmed correct positions of crossing words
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
  }, []);

  /**
   * Set a guess with prefilled letters enforced — locked positions cannot be overwritten.
   */
  const setGuessEnforced = useCallback((wordId: string, rawGuess: string) => {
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
  }, [getPrefilledGuess]);

  /**
   * Authoritative board sync — fetches all game state from the server and
   * re-derives guess state using `deriveGuessState`. This is the single
   * source of truth for board state.
   *
   * Queues concurrent calls to prevent overlapping fetches.
   */
  const syncBoardFromServer = useCallback(async (
    reason: string,
    callbacks: {
      setGame: React.Dispatch<React.SetStateAction<GameData | null>>;
      setWords: (words: GameWord[]) => void;
      updateSolvedCells: (words: GameWord[]) => void;
      setActiveWordIdSafe: (id: string | null) => void;
    },
  ) => {
    if (!gameId || !userIdRef.current) return;
    if (isSyncingRef.current) {
      console.log(`[sync] Queuing "${reason}" — already syncing`);
      pendingSyncRef.current = reason;
      return;
    }
    isSyncingRef.current = true;
    console.log(`[sync] syncBoardFromServer("${reason}") started`);

    try {
      const [gameRes, wordsRes, participantsRes, guessesRes] = await Promise.all([
        supabase.from('games').select('current_turn_user_id, status, updated_at').eq('id', gameId).single(),
        supabase.from('game_words_safe').select('*').eq('game_id', gameId),
        (supabase.from('game_participants').select('user_id, score, status, profiles(display_name, avatar_url)') as any).eq('game_id', gameId),
        supabase.from('game_guesses').select('word_id, guess, feedback, is_correct, user_id, crossover_feedback, created_at')
          .eq('game_id', gameId).order('created_at', { ascending: false }),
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
      callbacks.setGame(prev => {
        if (!prev) return prev;
        const turnChanged = prev.current_turn_user_id !== gd.current_turn_user_id;
        const nowMyTurn = gd.current_turn_user_id === userIdRef.current;
        if (turnChanged && nowMyTurn && gd.status === 'active') {
          toast({ title: 'Your turn!', description: "It's your turn to guess." });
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
      callbacks.setWords(finalWords);
      callbacks.updateSolvedCells(finalWords);

      if (isOver) {
        callbacks.setActiveWordIdSafe(null);
      }

      // Derive all guess state from the full snapshot
      // Cast from Supabase Json type to our stricter GuessRecord interface
      const savedGuesses = (guessesRes.data || []) as unknown as GuessRecord[];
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

      // ─── Gazumped catch-up: evaluate opponent solves ───
      // On first load, include words solved in the last 90 seconds (covers page reload / navigation).
      // On subsequent syncs, only evaluate words newly solved since the last sync.
      const opponentSolvedNow = new Set(
        finalWords
          .filter(w => Boolean(w.id) && w.is_solved && w.solved_by_user_id && w.solved_by_user_id !== userIdRef.current)
          .map(w => w.id!),
      );
      let newlyOpponentSolvedIds: Set<string>;
      if (hasGazumpBaselineRef.current) {
        newlyOpponentSolvedIds = new Set([...opponentSolvedNow].filter(id => !seenOpponentSolvedIdsRef.current.has(id)));
      } else {
        // First load: check recently-solved words using the correct guess timestamp
        const recentThreshold = Date.now() - 90_000; // 90 seconds
        const recentlySolvedIds = new Set<string>();
        for (const guess of savedGuesses) {
          if (
            guess.is_correct &&
            guess.user_id !== userIdRef.current &&
            opponentSolvedNow.has(guess.word_id) &&
            new Date(guess.created_at).getTime() > recentThreshold
          ) {
            recentlySolvedIds.add(guess.word_id);
          }
        }
        newlyOpponentSolvedIds = recentlySolvedIds;
        hasGazumpBaselineRef.current = true;
      }

      if (onGazumpedRef.current && !isOver && newlyOpponentSolvedIds.size > 0) {
        for (const word of finalWords) {
          const wordId = word.id;
          if (!wordId) continue;
          if (!newlyOpponentSolvedIds.has(wordId)) continue;
          if (!word.is_solved || !word.solved_by_user_id) continue;
          if (word.solved_by_user_id === userIdRef.current) continue;
          // Skip if already triggered by realtime INSERT handler OR previous catch-up
          if (gazumpedCatchupIdsRef.current.has(wordId)) continue;
          if (realtimeGazumpedIdsRef?.current?.has(wordId)) continue;
          // Skip short words (same rule as realtime handler)
          const wordLen = getWordLen(word);
          if (wordLen <= 2) continue;
          // Check if current user had a near-miss (all but one letter correct)
          const wordHistory = derived.allGuessHistory.get(wordId) || [];
          const myGuesses = wordHistory.filter(e => e.userId === userIdRef.current);
          const hadNearMiss = myGuesses.some(entry => {
            const fb = Array.isArray(entry.feedback) ? entry.feedback : [];
            return fb.filter(f => f === 'correct').length === wordLen - 1;
          });
          const remainingUnsolved = finalWords.filter(w => !w.is_solved && w.id !== word.id);
          if (hadNearMiss && remainingUnsolved.length > 0) {
            // Mark in both catch-up and realtime dedup sets so replayed INSERT events can't retrigger this word
            gazumpedCatchupIdsRef.current.add(wordId);
            realtimeGazumpedIdsRef?.current?.add(wordId);
            console.log(`[gazumped] Catch-up triggered for word ${wordId} during "${reason}" sync`);
            setTimeout(() => onGazumpedRef.current?.(), 300);
            break; // One gazumped per sync
          }
        }
      }
      seenOpponentSolvedIdsRef.current = opponentSolvedNow;

      // Restore last guess banner
      if (derived.lastGuessOverall) {
        const participants = participantsRes.data || gameRef.current?.game_participants || [];
        const banner = buildBannerGuess(derived.lastGuessOverall, finalWords, userIdRef.current, participants, savedGuesses as GuessRecord[]);
        setLastGuess(banner.lastGuess);
        setLastPlayedWordId(banner.lastPlayedWordId);
      }

      // Clear stale local typing buffer on turn handoff
      if (reason === 'turn_to_me' || reason === 'subscribed' || reason === 'broadcast_turn') {
        setGuesses(new Map());
        guessesRef.current = new Map();
        setLetterFeedback(new Map());
        callbacks.setActiveWordIdSafe(null);
      }

      console.log(`[sync] syncBoardFromServer("${reason}") complete`);
    } catch (e) {
      console.warn(`[sync] syncBoardFromServer("${reason}") failed:`, e);
    } finally {
      isSyncingRef.current = false;
      const pending = pendingSyncRef.current;
      if (pending) {
        pendingSyncRef.current = null;
        console.log(`[sync] Processing queued sync: "${pending}"`);
        syncBoardFromServer(pending, callbacks);
      }
    }
  }, [gameId, toast]);

  return {
    // State
    guesses, setGuesses,
    letterFeedback, setLetterFeedback,
    previousGuesses, setPreviousGuesses,
    previousFeedback, setPreviousFeedback,
    perWordUsedKeys, setPerWordUsedKeys,
    confirmedCorrect, setConfirmedCorrect,
    allGuessHistory, setAllGuessHistory,
    lastGuess, setLastGuess,
    lastPlayedWordId, setLastPlayedWordId,
    scoreAnims, setScoreAnims,
    wordScoreAnim, setWordScoreAnim,
    // Refs
    guessesRef, previousGuessesRef, previousFeedbackRef,
    confirmedCorrectRef, allGuessHistoryRef,
    userIdRef, gameRef, wordsRef,
    // Functions
    getPrefilledGuess, setGuessEnforced, syncBoardFromServer,
  };
}
