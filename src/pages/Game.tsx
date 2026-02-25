import { useEffect, useRef, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Loader2, Home } from "lucide-react";
import GameMenu from "@/components/game/GameMenu";
import { useToast } from "@/hooks/use-toast";
import { generateBoard, reconstructBoardFromWords, getCellsForWord, type BoardCell } from "@/lib/wordSearchGenerator";
import { loadDictionary, loadWordPool, isWordInDictionary, type DictionaryType } from "@/lib/dictionaryLoader";
import { WordSearchGrid } from "@/components/game/WordSearchGrid";
import { Keyboard } from "@/components/game/Keyboard";

interface GameData {
  id: string;
  status: string;
  created_at: string;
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
  word: string;
  start_row: number;
  start_col: number;
  direction: string;
  is_solved: boolean;
  solved_by_user_id: string | null;
  points: number;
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
  const [lastGuess, setLastGuess] = useState<{ word: string; points?: number; feedback: Map<number, 'correct' | 'present' | 'absent'>; playerName?: string } | null>(null);
  const [dictionary, setDictionary] = useState<Set<string>>(new Set());
  const [confirmedCorrect, setConfirmedCorrect] = useState<Map<string, Map<number, string>>>(new Map());
  const [allGuessHistory, setAllGuessHistory] = useState<Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>>(new Map());

  const wordsRef = useRef<GameWord[]>(words);
  const guessesRef = useRef<Map<string, string>>(guesses);
  const activeWordIdRef = useRef<string | null>(activeWordId);
  const previousGuessesRef = useRef<Map<string, string>>(previousGuesses);
  const previousFeedbackRef = useRef<Map<string, Map<number, 'correct' | 'present' | 'absent'>>>(previousFeedback);
  const confirmedCorrectRef = useRef<Map<string, Map<number, string>>>(confirmedCorrect);
  const userIdRef = useRef<string>(userId);
  useEffect(() => { userIdRef.current = userId; }, [userId]);
  const dictionaryRef = useRef<Set<string>>(dictionary);
  useEffect(() => { dictionaryRef.current = dictionary; }, [dictionary]);
  const gameRef = useRef<GameData | null>(game);
  useEffect(() => { gameRef.current = game; }, [game]);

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
    const targetCells = getCellsForWord(targetWord.start_row, targetWord.start_col, targetWord.word, targetWord.direction);
    const prefilledArray = new Array(targetWord.word.length).fill(' ');
    targetCells.forEach((cell, index) => {
      const cellKey = `${cell.row}-${cell.col}`;
      for (const solvedWord of allWords) {
        if (!solvedWord.is_solved) continue;
        const solvedCellsList = getCellsForWord(solvedWord.start_row, solvedWord.start_col, solvedWord.word, solvedWord.direction);
        const solvedIndex = solvedCellsList.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (solvedIndex !== -1) {
          prefilledArray[index] = solvedWord.word[solvedIndex];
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
        const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, otherWord.word, otherWord.direction);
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
      const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, activeWord.word, activeWord.direction);
      const activePrevFb = previousFeedback.get(activeWordId);
      const activePrevGuess = previousGuesses.get(activeWordId);
      if (activePrevFb && activePrevGuess) {
        activeCells.forEach((cell, idx) => {
          const fb = activePrevFb.get(idx);
          if (fb !== 'present') return;
          const cellKey = `${cell.row}-${cell.col}`;
          const letter = (activePrevGuess[idx] || '').toUpperCase();
          if (!letter) return;
          // Check if crossing word also has 'present' at this cell
          let crossHasPresent = false;
          let hasUnsolvedCross = false;
          for (const otherWord of words) {
            if (otherWord.id === activeWordId) continue;
            if (otherWord.is_solved) continue;
            const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, otherWord.word, otherWord.direction);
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

  useEffect(() => {
    const fetchGame = async () => {
      if (!gameId) { navigate("/dashboard"); return; }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { navigate("/auth"); return; }
      setUserId(user.id);

      const { data, error } = await (supabase.from("games").select(`
        id, status, created_at, board_seed, current_turn_user_id,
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
        .from("game_words").select("*").eq("game_id", gameId);

      if (wordsError) { console.error("Error fetching words:", wordsError); setLoading(false); return; }

      let finalWords: GameWord[];
      let finalBoard: BoardCell[][];

      if (existingWords && existingWords.length > 0) {
        finalWords = existingWords;
        finalBoard = reconstructBoardFromWords(
          existingWords.map(w => ({ word: w.word, start_row: w.start_row, start_col: w.start_col, direction: w.direction })),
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
        finalWords = insertedWords || [];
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
        const cells = getCellsForWord(word.start_row, word.start_col, word.word, word.direction);
        cells.forEach(c => wordCellsSet.add(`${c.row}-${c.col}`));
      });
      setWordCells(wordCellsSet);

      const { data: savedGuesses } = await supabase
        .from("game_guesses").select("word_id, guess, feedback, is_correct, user_id")
        .eq("game_id", gameId).order("created_at", { ascending: false });

      if (savedGuesses && savedGuesses.length > 0) {
        const prevGuessMap = new Map<string, string>();
        const prevFbMap = new Map<string, Map<number, 'correct' | 'present' | 'absent'>>();
        const keyboardMap = new Map<string, Map<string, 'correct' | 'present' | 'absent'>>();
        const confirmedMap = new Map<string, Map<number, string>>();
        const historyMap = new Map<string, Array<{ guess: string; feedback: string[]; userId: string }>>();

        // savedGuesses is desc order; build history in chronological order
        for (const g of [...savedGuesses].reverse()) {
          const arr = historyMap.get(g.word_id) || [];
          arr.push({ guess: g.guess, feedback: g.feedback as string[], userId: g.user_id });
          historyMap.set(g.word_id, arr);
        }
        setAllGuessHistory(historyMap);

        for (const g of savedGuesses) {
          const wordObj = finalWords.find(w => w.id === g.word_id);
          if (!wordObj || wordObj.is_solved || g.is_correct) continue;

          const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;

          // Only store the most recent guess/feedback for display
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
              const wordConfirmed = confirmedMap.get(g.word_id) || new Map<number, string>();
              wordConfirmed.set(idx, guessUpper[idx]);
              confirmedMap.set(g.word_id, wordConfirmed);
            }
          });

          // Accumulate keyboard state from ALL guesses
          const usedKeysForWord = keyboardMap.get(g.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
          fbArray.forEach((fb, idx) => {
            const letter = guessUpper[idx];
            if (!letter) return;
            const existing = usedKeysForWord.get(letter);
            if (fb === 'correct') {
              usedKeysForWord.set(letter, 'correct');
            } else if (fb === 'present' && existing !== 'correct') {
              usedKeysForWord.set(letter, 'present');
            } else if (!existing) {
              usedKeysForWord.set(letter, 'absent');
            }
          });
          keyboardMap.set(g.word_id, usedKeysForWord);
        }
        setPreviousGuesses(prevGuessMap);
        previousGuessesRef.current = prevGuessMap;
        setPreviousFeedback(prevFbMap);
        previousFeedbackRef.current = prevFbMap;
        setPerWordUsedKeys(keyboardMap);
        setConfirmedCorrect(confirmedMap);
        confirmedCorrectRef.current = confirmedMap;
      }
      setLoading(false);
    };
    fetchGame();
  }, [gameId, navigate, toast]);

  // Realtime subscription for game updates with auto-reconnect and debouncing
  useEffect(() => {
    if (!gameId) return;
    let isActive = true;
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let currentChannel: ReturnType<typeof supabase.channel> | null = null;
    let intentionalRemoval = false;



    const createChannel = () => {
      if (!isActive) return;
      if (currentChannel) {
        intentionalRemoval = true;
        supabase.removeChannel(currentChannel);
        currentChannel = null;
      }

      const channelName = `game-${gameId}-${Date.now()}`;
      const channel = supabase
        .channel(channelName)
        // Signal-based: listen for new guesses (1 event per turn)
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_guesses', filter: `game_id=eq.${gameId}` },
          (payload) => {
            console.log('[RT] game_guesses INSERT received');
            const g = payload.new as { word_id: string; guess: string; feedback: any; is_correct: boolean; user_id: string };
            // Append to allGuessHistory only for opponent guesses (local guesses are added in handleSubmitGuess)
            if (g.user_id !== userIdRef.current) {
              setAllGuessHistory(prev => {
                const next = new Map(prev);
                const arr = [...(next.get(g.word_id) || [])];
                arr.push({ guess: g.guess, feedback: g.feedback as string[], userId: g.user_id });
                next.set(g.word_id, arr);
                return next;
              });
            }
            // Update lastGuess banner for opponent guesses
            if (g.user_id !== userIdRef.current) {
              const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
              const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
              fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
              const opponentName = gameRef.current?.game_participants.find(p => p.user_id === g.user_id)?.profiles.display_name || 'Opponent';
              if (g.is_correct) {
                const wordObj = wordsRef.current.find(w => w.id === g.word_id);
                setLastGuess({ word: g.guess.toUpperCase(), points: wordObj?.points, feedback: fbMap, playerName: opponentName });
              } else {
                setLastGuess({ word: g.guess.toUpperCase(), feedback: fbMap, playerName: opponentName });
              }
            }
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
                  if (fb === 'correct') {
                    usedKeysForWord.set(letter, 'correct');
                  } else if (fb === 'present' && existing !== 'correct') {
                    usedKeysForWord.set(letter, 'present');
                  } else if (!existing) {
                    usedKeysForWord.set(letter, 'absent');
                  }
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
            // Clear crossover cells in OTHER words when opponent guesses
            if (g.user_id !== userIdRef.current) {
              const guessedWord = wordsRef.current.find(w => w.id === g.word_id);
              if (guessedWord) {
                const guessedCells = getCellsForWord(guessedWord.start_row, guessedWord.start_col, guessedWord.word, guessedWord.direction);
                const guessedCellKeys = new Set(guessedCells.map(c => `${c.row}-${c.col}`));

                // For every other unsolved word, clear positions that overlap with the guessed word
                for (const otherWord of wordsRef.current) {
                  if (otherWord.id === g.word_id || otherWord.is_solved) continue;
                  const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, otherWord.word, otherWord.direction);
                  const overlapIndices: number[] = [];
                  otherCells.forEach((cell, idx) => {
                    if (guessedCellKeys.has(`${cell.row}-${cell.col}`)) overlapIndices.push(idx);
                  });
                  if (overlapIndices.length === 0) continue;

                  // Clear the typing buffer at crossover positions
                  setGuesses(prev => {
                    const currentGuess = prev.get(otherWord.id);
                    if (!currentGuess) return prev;
                    const arr = currentGuess.split('');
                    overlapIndices.forEach(idx => { if (idx < arr.length) arr[idx] = ' '; });
                    const next = new Map(prev);
                    next.set(otherWord.id, arr.join(''));
                    guessesRef.current = next;
                    return next;
                  });

                  // Clear previousGuesses at crossover positions
                  setPreviousGuesses(prev => {
                    const prevGuess = prev.get(otherWord.id);
                    if (!prevGuess) return prev;
                    const arr = prevGuess.split('');
                    overlapIndices.forEach(idx => { if (idx < arr.length) arr[idx] = ' '; });
                    const next = new Map(prev);
                    next.set(otherWord.id, arr.join(''));
                    previousGuessesRef.current = next;
                    return next;
                  });

                  // Clear previousFeedback at crossover positions
                  setPreviousFeedback(prev => {
                    const prevFb = prev.get(otherWord.id);
                    if (!prevFb) return prev;
                    const copy = new Map(prevFb);
                    overlapIndices.forEach(idx => copy.delete(idx));
                    const next = new Map(prev);
                    next.set(otherWord.id, copy);
                    previousFeedbackRef.current = next;
                    return next;
                  });
                }
              }
            }
            // No DB fetch needed — local state already updated from payload above
          })
        // Listen for word solved events — only need words data
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_words', filter: `game_id=eq.${gameId}` },
          (payload) => {
            console.log('[RT] game_words UPDATE received');
            const updatedWord = payload.new as GameWord;
            // Apply directly to local state instead of re-fetching
            setWords(prev => {
              const updated = prev.map(w => w.id === updatedWord.id ? updatedWord : w);
              wordsRef.current = updated;
              updateSolvedCells(updated);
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
        // Listen for game status/turn changes — handled inline from payload, fetch game data for scores
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'games', filter: `id=eq.${gameId}` },
          async (payload) => {
            console.log('[RT] games UPDATE received');
            const newData = payload.new as any;
            const previousTurnUserId = gameRef.current?.current_turn_user_id;
            setGame(prev => {
              if (prev && newData.current_turn_user_id === userIdRef.current && prev.current_turn_user_id !== userIdRef.current) {
                toast({ title: "Your turn!", description: "It's your turn to guess." });
              }
              return prev ? { ...prev, current_turn_user_id: newData.current_turn_user_id, status: newData.status } : prev;
            });
            // If game ended (resigned/completed), reveal all words
            if (newData.status === 'resigned' || newData.status === 'completed') {
              setWords(prev => {
                const revealed = prev.map(w => ({ ...w, is_solved: true }));
                wordsRef.current = revealed;
                updateSolvedCells(revealed);
                return revealed;
              });
              setActiveWordIdSafe(null);
            }
            // Catch-up: if turn changed to us, fetch latest opponent guess + words in case we missed the INSERT event
            if (newData.current_turn_user_id === userIdRef.current && previousTurnUserId !== userIdRef.current && newData.status === 'active') {
              try {
                const [latestGuessRes, wordsRes, participantsRes] = await Promise.all([
                  supabase.from("game_guesses").select("*").eq("game_id", gameId).neq("user_id", userIdRef.current!).order("created_at", { ascending: false }).limit(1),
                  supabase.from("game_words").select("*").eq("game_id", gameId),
                  (supabase.from("game_participants").select("user_id, score, status, profiles(display_name, avatar_url)") as any).eq("game_id", gameId),
                ]);
                // Sync words & scores
                if (wordsRes.data && isActive) {
                  setWords(prev => {
                    const updated = wordsRes.data!.map((w: GameWord) => w);
                    const changed = updated.some((w: GameWord, i: number) => prev[i]?.is_solved !== w.is_solved || prev[i]?.solved_by_user_id !== w.solved_by_user_id);
                    if (!changed) return prev;
                    wordsRef.current = updated;
                    updateSolvedCells(updated);
                    return updated;
                  });
                }
                if (participantsRes.data && isActive) {
                  setGame(prev => prev ? { ...prev, game_participants: participantsRes.data } : prev);
                }
                // Replay the latest opponent guess if we haven't seen it
                if (latestGuessRes.data?.[0] && isActive) {
                  const g = latestGuessRes.data[0];
                  setAllGuessHistory(prev => {
                    const existing = prev.get(g.word_id) || [];
                    // Check if we already have this guess
                    if (existing.some(h => h.guess === g.guess && h.userId === g.user_id)) return prev;
                    const next = new Map(prev);
                    next.set(g.word_id, [...existing, { guess: g.guess, feedback: g.feedback as string[], userId: g.user_id }]);
                    return next;
                  });
                  // Update visual feedback
                  const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
                  const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
                  fbArray.forEach((fb: 'correct' | 'present' | 'absent', idx: number) => fbMap.set(idx, fb));
                  const opponentName = gameRef.current?.game_participants.find(p => p.user_id === g.user_id)?.profiles.display_name || 'Opponent';
                  if (g.is_correct) {
                    const wordObj = wordsRef.current.find(w => w.id === g.word_id);
                    setLastGuess({ word: g.guess.toUpperCase(), points: wordObj?.points, feedback: fbMap, playerName: opponentName });
                  } else {
                    setLastGuess({ word: g.guess.toUpperCase(), feedback: fbMap, playerName: opponentName });
                    setPreviousGuesses(prev => { const next = new Map(prev); next.set(g.word_id, g.guess); previousGuessesRef.current = next; return next; });
                    setPreviousFeedback(prev => { const next = new Map(prev); next.set(g.word_id, fbMap); previousFeedbackRef.current = next; return next; });
                  }
                }
              } catch (e) {
                console.warn('[RT] Turn-change catch-up fetch failed:', e);
              }
            }
          })
        .subscribe(async (status, err) => {
          console.log(`[RT] Game channel status: ${status}`, err || '');
          if (status === 'SUBSCRIBED') {
            console.log('[RT] Channel subscribed successfully — syncing state');
            // Refetch critical state to close the race window between subscribe and first event
            try {
              const [gameRes, wordsRes, participantsRes] = await Promise.all([
                supabase.from("games").select("current_turn_user_id, status").eq("id", gameId).single(),
                supabase.from("game_words").select("*").eq("game_id", gameId),
                (supabase.from("game_participants").select("user_id, score, status, profiles(display_name, avatar_url)") as any).eq("game_id", gameId),
              ]);
              if (gameRes.data && isActive) {
                const gd = gameRes.data as any;
                setGame(prev => {
                  if (!prev) return prev;
                  if (prev.current_turn_user_id !== gd.current_turn_user_id && gd.current_turn_user_id === userIdRef.current) {
                    toast({ title: "Your turn!", description: "It's your turn to guess." });
                  }
                  return { ...prev, current_turn_user_id: gd.current_turn_user_id, status: gd.status, game_participants: participantsRes.data || prev.game_participants };
                });
                if (gd.status === 'resigned' || gd.status === 'completed') {
                  setWords(prev => {
                    const revealed = prev.map(w => ({ ...w, is_solved: true }));
                    wordsRef.current = revealed;
                    updateSolvedCells(revealed);
                    return revealed;
                  });
                  setActiveWordIdSafe(null);
                }
              }
              if (wordsRes.data && isActive) {
                setWords(prev => {
                  const currentGame = gameRef.current;
                  const isOver = currentGame?.status === 'resigned' || currentGame?.status === 'completed';
                  const updated = wordsRes.data!.map((w: GameWord) => isOver ? { ...w, is_solved: true } : w);
                  // Only update if something actually changed
                  const changed = updated.some((w: GameWord, i: number) => prev[i]?.is_solved !== w.is_solved || prev[i]?.solved_by_user_id !== w.solved_by_user_id);
                  if (!changed) return prev;
                  wordsRef.current = updated;
                  updateSolvedCells(updated);
                  return updated;
                });
              }
            } catch (e) {
              console.warn('[RT] Post-subscribe sync failed:', e);
            }
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            // Only reconnect on actual errors, not intentional removals
            console.warn(`Game channel ${status}, reconnecting in 5s...`);
            if (isActive) {
              reconnectTimeout = setTimeout(createChannel, 5000);
            }
          } else if (status === 'CLOSED') {
            // Only reconnect if this wasn't an intentional removal
            if (!intentionalRemoval && isActive) {
              console.warn(`Game channel unexpectedly CLOSED, reconnecting in 5s...`);
              reconnectTimeout = setTimeout(createChannel, 5000);
            }
            intentionalRemoval = false;
          }
        });

      currentChannel = channel;
    };

    createChannel();

    return () => {
      isActive = false;
      clearTimeout(reconnectTimeout);
      
      if (currentChannel) {
        intentionalRemoval = true;
        supabase.removeChannel(currentChannel);
      }
    };
  }, [gameId]);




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

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
      const key = event.key.toUpperCase();
      if (key.length === 1 && key >= 'A' && key <= 'Z') { event.preventDefault(); handleKeyPress(key); }
      else if (event.key === 'Backspace') { event.preventDefault(); handleBackspace(); }
      else if (event.key === 'Enter') { event.preventDefault(); handleEnter(); }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => { window.removeEventListener('keydown', handleKeyDown); };
  }, []);

  const fetchGameData = async () => {
    if (!gameId) return;
    const { data } = await (supabase.from("games").select(`
      id, status, created_at, board_seed, current_turn_user_id,
      game_participants(user_id, score, status, profiles(display_name, avatar_url))
    `) as any).eq("id", gameId).single();
    if (data) setGame(data);
  };

  const fetchWordsData = async () => {
    if (!gameId) return;
    const { data: latestWords } = await supabase
      .from("game_words").select("*").eq("game_id", gameId);
    if (latestWords && latestWords.length > 0) {
      wordsRef.current = latestWords;
      updateSolvedCells(latestWords);
      setWords(latestWords);
    }
  };

  const fetchGuessesData = async () => {
    if (!gameId) return;
    const { data: savedGuesses } = await supabase
      .from("game_guesses").select("word_id, guess, feedback, is_correct, user_id")
      .eq("game_id", gameId).order("created_at", { ascending: false });

    if (!savedGuesses || savedGuesses.length === 0) return;

    const latestWords = wordsRef.current;
    const prevGuessMap = new Map<string, string>();
    const prevFbMap = new Map<string, Map<number, 'correct' | 'present' | 'absent'>>();
    const keyboardMap = new Map<string, Map<string, 'correct' | 'present' | 'absent'>>();

    // Process ALL guesses to accumulate keyboard state and confirmed correct positions
    const confirmedMap = new Map<string, Map<number, string>>();
    for (const g of savedGuesses) {
      const wordObj = latestWords.find(w => w.id === g.word_id);
      if (!wordObj || wordObj.is_solved || g.is_correct) continue;

      const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;

      // Only store the most recent guess/feedback for display (first seen = most recent due to desc order)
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
          const wordConfirmed = confirmedMap.get(g.word_id) || new Map<number, string>();
          wordConfirmed.set(idx, guessUpper[idx]);
          confirmedMap.set(g.word_id, wordConfirmed);
        }
      });

      // Accumulate keyboard state from ALL guesses for this word
      const usedKeysForWord = keyboardMap.get(g.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
      fbArray.forEach((fb, idx) => {
        const letter = guessUpper[idx];
        if (!letter) return;
        const existing = usedKeysForWord.get(letter);
        // Priority: correct > present > absent
        if (fb === 'correct') {
          usedKeysForWord.set(letter, 'correct');
        } else if (fb === 'present' && existing !== 'correct') {
          usedKeysForWord.set(letter, 'present');
        } else if (!existing) {
          usedKeysForWord.set(letter, 'absent');
        }
      });
      keyboardMap.set(g.word_id, usedKeysForWord);
    }
    setPreviousGuesses(prevGuessMap);
    previousGuessesRef.current = prevGuessMap;
    setPreviousFeedback(prevFbMap);
    previousFeedbackRef.current = prevFbMap;
    setPerWordUsedKeys(keyboardMap);
    setConfirmedCorrect(confirmedMap);
    confirmedCorrectRef.current = confirmedMap;
  };

  const updateSolvedCells = (currentWords: GameWord[]) => {
    const solved = new Set<string>();
    currentWords.forEach(word => {
      if (word.is_solved) {
        const cells = getCellsForWord(word.start_row, word.start_col, word.word, word.direction);
        cells.forEach(cell => solved.add(`${cell.row}-${cell.col}`));
      }
    });
    setSolvedCells(solved);
  };

  const handleCellClick = (row: number, col: number) => {
    const latestWords = wordsRef.current;
    const cellKey = `${row}-${col}`;
    const matchingWords = latestWords.filter(w => {
      if (w.is_solved) return false;
      const cells = getCellsForWord(w.start_row, w.start_col, w.word, w.direction);
      return cells.some(c => `${c.row}-${c.col}` === cellKey);
    });
    if (matchingWords.length === 0) return;
    if (matchingWords.length === 1) {
      const word = matchingWords[0];
      setActiveWordIdSafe(word.id);
      const prefilled = getPrefilledGuess(word, latestWords);
      const existing = guessesRef.current.get(word.id) || prefilled;
      const merged = existing.split('').map((ch, i) => prefilled[i] !== ' ' ? prefilled[i] : ch).join('');
      setGuessEnforced(word.id, merged);
      return;
    }
    const currentIndex = matchingWords.findIndex(w => w.id === activeWordId);
    const clickingActiveWord = currentIndex !== -1 && (() => {
      const activeWord = matchingWords[currentIndex];
      const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, activeWord.word, activeWord.direction);
      return activeCells.some(c => `${c.row}-${c.col}` === cellKey);
    })();
    let selectedWord;
    if (clickingActiveWord && currentIndex !== -1) {
      const nextIndex = (currentIndex + 1) % matchingWords.length;
      selectedWord = matchingWords[nextIndex];
    } else {
      selectedWord = matchingWords.reduce((best, word) => {
        const cells = getCellsForWord(word.start_row, word.start_col, word.word, word.direction);
        const maxAlign = Math.max(cells.filter(c => c.row === row).length, cells.filter(c => c.col === col).length);
        const bestCells = getCellsForWord(best.start_row, best.start_col, best.word, best.direction);
        const bestMaxAlign = Math.max(bestCells.filter(c => c.row === row).length, bestCells.filter(c => c.col === col).length);
        return maxAlign > bestMaxAlign ? word : best;
      });
    }
    setActiveWordIdSafe(selectedWord.id);
    const prefilled = getPrefilledGuess(selectedWord, latestWords);
    const existing = guessesRef.current.get(selectedWord.id) || prefilled;
    const merged = existing.split('').map((ch, i) => prefilled[i] !== ' ' ? prefilled[i] : ch).join('');
    setGuessEnforced(selectedWord.id, merged);
  };

  const handleKeyPress = (key: string) => {
    const currentActiveId = activeWordIdRef.current;
    if (!currentActiveId) return;
    const latestWords = wordsRef.current;
    const latestGuesses = guessesRef.current;
    const activeWord = latestWords.find(w => w.id === currentActiveId);
    if (!activeWord) return;
    const currentGuess = latestGuesses.get(currentActiveId) || '';
    const guessArray = currentGuess.split('');
    while (guessArray.length < activeWord.word.length) guessArray.push(' ');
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
    if (!activeWord) return;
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
    // Use refs to avoid stale closures from keydown handler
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
    const currentGuess = latestGuesses.get(currentActiveId) || '';
    if (currentGuess.includes(' ') || currentGuess.length !== activeWord.word.length) {
      toast({ title: "Incomplete guess", description: `Please enter all ${activeWord.word.length} letters.`, variant: "destructive" });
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

    if (finalGuess.toUpperCase() === activeWord.word.toUpperCase()) {
      const correctFeedback = new Map<number, 'correct' | 'present' | 'absent'>();
      for (let i = 0; i < activeWord.word.length; i++) correctFeedback.set(i, 'correct');
      setLastGuess({ word: activeWord.word.toUpperCase(), points: activeWord.points, feedback: correctFeedback });
      await submitGuess(activeWord);
      setGuesses(prev => { const next = new Map(prev); next.delete(currentActiveId); guessesRef.current = next; return next; });
      setPreviousGuesses(prev => { const next = new Map(prev); next.delete(currentActiveId); previousGuessesRef.current = next; return next; });
      setPreviousFeedback(prev => { const next = new Map(prev); next.delete(currentActiveId); previousFeedbackRef.current = next; return next; });
      setPerWordUsedKeys(prev => { const next = new Map(prev); next.delete(currentActiveId); return next; });
      setConfirmedCorrect(prev => { const next = new Map(prev); next.delete(currentActiveId); confirmedCorrectRef.current = next; return next; });
      setActiveWordIdSafe(null);
      return;
    }

    // Wordle-style feedback
    const feedback = new Map<number, 'correct' | 'present' | 'absent'>();
    const existingKeys = perWordUsedKeys.get(currentActiveId) || new Map<string, 'correct' | 'present' | 'absent'>();
    const newUsedKeys = new Map(existingKeys);
    const targetWord = activeWord.word.toUpperCase();
    const guessWord = finalGuess.toUpperCase();
    const targetLetterCounts = new Map<string, number>();
    for (const letter of targetWord) targetLetterCounts.set(letter, (targetLetterCounts.get(letter) || 0) + 1);
    
    // First pass: mark correct positions in current guess
    for (let i = 0; i < guessWord.length; i++) {
      const letter = guessWord[i];
      if (targetWord[i] === letter) {
        feedback.set(i, 'correct');
        newUsedKeys.set(letter, 'correct');
        targetLetterCounts.set(letter, targetLetterCounts.get(letter)! - 1);
      }
    }
    
    // After first pass, merge new greens into confirmedCorrect
    const wordConfirmed = new Map(confirmedCorrectRef.current.get(currentActiveId) || new Map<number, string>());
    for (let i = 0; i < guessWord.length; i++) {
      if (feedback.get(i) === 'correct') {
        wordConfirmed.set(i, guessWord[i]);
      }
    }
    
    // Pre-decrement counts for ALL confirmed correct positions (accumulated across all guesses)
    // where the current guess does NOT have the correct letter (already handled in first pass above)
    for (const [pos, letter] of wordConfirmed.entries()) {
      if (!feedback.has(pos)) {
        // This position was confirmed green in a previous guess but current guess has a different letter
        const remaining = targetLetterCounts.get(letter) || 0;
        if (remaining > 0) {
          targetLetterCounts.set(letter, remaining - 1);
        }
      }
    }
    for (let i = 0; i < guessWord.length; i++) {
      if (feedback.has(i)) continue;
      const letter = guessWord[i];
      const availableCount = targetLetterCounts.get(letter) || 0;
      if (availableCount > 0) {
        feedback.set(i, 'present');
        if (newUsedKeys.get(letter) !== 'correct') newUsedKeys.set(letter, 'present');
        targetLetterCounts.set(letter, availableCount - 1);
      } else {
        feedback.set(i, 'absent');
        if (!newUsedKeys.has(letter)) newUsedKeys.set(letter, 'absent');
      }
    }

    setPreviousGuesses(prev => { const next = new Map(prev); next.set(currentActiveId, currentGuess); previousGuessesRef.current = next; return next; });
    setPreviousFeedback(prev => { const next = new Map(prev); next.set(currentActiveId, feedback); previousFeedbackRef.current = next; return next; });
    setLetterFeedback(prev => { const next = new Map(prev); next.set(currentActiveId, feedback); return next; });
    setPerWordUsedKeys(prev => { const next = new Map(prev); next.set(currentActiveId, newUsedKeys); return next; });
    // Persist accumulated confirmed correct positions
    setConfirmedCorrect(prev => { const next = new Map(prev); next.set(currentActiveId, wordConfirmed); confirmedCorrectRef.current = next; return next; });

    // Propagate green letters to overlapping words
    const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, activeWord.word, activeWord.direction);
    const allLatestWords = wordsRef.current;
    const correctUpdates: Array<{ wordId: string; index: number; letter: string }> = [];
    const letterUpdates: Array<{ wordId: string; index: number; letter: string; feedback: 'correct' | 'present' | 'absent' }> = [];
    // Track ALL crossing letters for display propagation (even without feedback)
    const displayUpdates: Array<{ wordId: string; index: number; letter: string }> = [];
    for (let i = 0; i < activeCells.length; i++) {
      const cellKey = `${activeCells[i].row}-${activeCells[i].col}`;
      const letter = guessWord[i];
      const fb = feedback.get(i) || 'absent';
      for (const otherWord of allLatestWords) {
        if (otherWord.id === currentActiveId || otherWord.is_solved) continue;
        const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, otherWord.word, otherWord.direction);
        const otherIndex = otherCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (otherIndex !== -1) {
          // Always propagate letter for display
          displayUpdates.push({ wordId: otherWord.id, index: otherIndex, letter });
          // Only propagate 'correct' feedback to crossing words.
          // 'present'/'absent' are contextual to the active word only.
          const crossingTargetLetter = otherWord.word[otherIndex]?.toUpperCase();
          if (letter.toUpperCase() === crossingTargetLetter) {
            letterUpdates.push({ wordId: otherWord.id, index: otherIndex, letter, feedback: 'correct' });
            correctUpdates.push({ wordId: otherWord.id, index: otherIndex, letter });
          }
        }
      }
    }
    if (displayUpdates.length > 0) {
      // Propagate ALL guessed letters to crossing words' previousGuesses
      setPreviousGuesses(prev => {
        const next = new Map(prev);
        for (const upd of displayUpdates) {
          const otherWord = allLatestWords.find(w => w.id === upd.wordId);
          const wordLen = otherWord ? otherWord.word.length : upd.index + 1;
          let existing = next.get(upd.wordId) || '';
          if (existing.length < wordLen) existing = existing.padEnd(wordLen, ' ');
          const arr = existing.split(''); arr[upd.index] = upd.letter; next.set(upd.wordId, arr.join(''));
        }
        previousGuessesRef.current = next; return next;
      });
      // Propagate feedback for ALL letters to crossing words
      setPreviousFeedback(prev => {
        const next = new Map(prev);
        for (const upd of letterUpdates) {
          const existing = next.get(upd.wordId) || new Map<number, 'correct' | 'present' | 'absent'>();
          const fbCopy = new Map(existing);
          // Only upgrade: don't downgrade correct to present/absent
          const currentFb = fbCopy.get(upd.index);
          if (currentFb !== 'correct') {
            fbCopy.set(upd.index, upd.feedback);
          }
          next.set(upd.wordId, fbCopy);
        }
        previousFeedbackRef.current = next; return next;
      });
      setLetterFeedback(prev => {
        const next = new Map(prev);
        for (const upd of letterUpdates) {
          const existing = next.get(upd.wordId) || new Map<number, 'correct' | 'present' | 'absent'>();
          const fbCopy = new Map(existing);
          const currentFb = fbCopy.get(upd.index);
          if (currentFb !== 'correct') {
            fbCopy.set(upd.index, upd.feedback);
          }
          next.set(upd.wordId, fbCopy);
        }
        return next;
      });
      // Propagate confirmed correct positions to crossing words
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

    // Append to allGuessHistory for local guess
    setAllGuessHistory(prev => {
      const next = new Map(prev);
      const arr = [...(next.get(currentActiveId) || [])];
      const fbArr: string[] = [];
      for (let i = 0; i < guessWord.length; i++) fbArr.push(feedback.get(i) || 'absent');
      arr.push({ guess: finalGuess.toUpperCase(), feedback: fbArr, userId: userIdRef.current });
      next.set(currentActiveId, arr);
      return next;
    });

    setLastGuess({ word: finalGuess.toUpperCase(), feedback });

    setGuesses(prev => { const next = new Map(prev); next.delete(currentActiveId); guessesRef.current = next; return next; });
    setActiveWordIdSafe(null);
    // No toast for incorrect guesses — color hints speak for themselves

    // Server-side RPC handles turn switching; fetchGameData() below will refresh state

    if (gameId && userId) {
      try {
        const { data, error } = await (supabase.rpc as any)("submit_game_guess", {
          p_game_id: gameId, p_word_id: currentActiveId, p_guess: finalGuess,
        });
        if (error) console.error("Error saving guess:", error);
        if (data?.error === 'not_your_turn') {
          toast({ title: "Not your turn", description: "Wait for the other player.", variant: "destructive" });
        }
      } catch (err) {
        console.error("Error submitting guess:", err);
      }
    }
  };

  const submitGuess = async (word: GameWord) => {
    if (!gameId || !userId) return;
    try {
      const { data, error } = await (supabase.rpc as any)("submit_game_guess", {
        p_game_id: gameId, p_word_id: word.id, p_guess: word.word,
      });
      if (error) throw error;
      const result = data as { is_correct?: boolean; error?: string; points?: number } | null;
      if (result?.error) throw new Error(result.error);
      // Only update local state after RPC succeeds
      setWords(prev => {
        const updated = prev.map(w => w.id === word.id ? { ...w, is_solved: true, solved_by_user_id: userId } : w);
        wordsRef.current = updated;
        updateSolvedCells(updated);
        return updated;
      });
      setGame(prev => {
        if (!prev) return prev;
        return {
          ...prev,
          game_participants: prev.game_participants.map(p =>
            p.user_id === userId ? { ...p, score: p.score + word.points } : p
          )
        };
      });
      setGuesses(prev => { const next = new Map(prev); next.delete(word.id); guessesRef.current = next; return next; });
      setLetterFeedback(prev => { const next = new Map(prev); next.delete(word.id); return next; });
      toast({ title: `You got ${word.word.toUpperCase()} for ${word.points}pts` });
    } catch (error) {
      console.error("Error submitting guess:", error);
      toast({ title: "Error", description: "Failed to submit guess.", variant: "destructive" });
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!game) return null;

  // Show waiting state for multiplayer games not yet accepted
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
    // Reveal all words on the board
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
      <div className="w-full max-w-4xl mx-auto px-0.5 sm:px-2 flex flex-col flex-1 min-h-0">
        {/* Header */}
        <div className="pb-1.5 mb-1 sm:mb-2 border-b border-gray-800 bg-header-bg -mx-0.5 sm:-mx-2 px-0.5 sm:px-2 pt-1.5 sm:pt-2">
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
            />
          </div>

          {/* Player Cards */}
          <div className="grid grid-cols-2 gap-1 sm:gap-2 flex-1 min-h-[3rem]" style={{ maxHeight: '5rem' }}>
            {sortedParticipants.map((participant) => {
              const isTurn = isMultiplayer && game?.current_turn_user_id === participant.user_id;
              return (
                <div
                  key={participant.user_id}
                  className={`bg-card rounded-lg p-1.5 sm:p-2 border-2 transition-colors relative overflow-hidden cursor-pointer ${isTurn ? "border-primary" : participant.user_id === userId ? "border-primary/30" : "border-border"}`}
                  onClick={() => navigate(`/profile/${participant.user_id}`)}
                >
                  {isTurn && <div className="absolute bottom-0 left-0 right-0 h-1 bg-primary" />}
                  <div className="flex items-center gap-1.5 sm:gap-3">
                    <div className="flex-shrink-0 w-8 h-8 sm:w-12 sm:h-12 rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary">
                      {participant.profiles.avatar_url ? (
                        <img src={participant.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <span className="text-sm sm:text-lg font-bold text-muted-foreground">{participant.profiles.display_name.charAt(0).toUpperCase()}</span>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-[10px] sm:text-xs font-medium truncate">{participant.profiles.display_name}{participant.user_id === userId && " (You)"}</p>
                      <p className="text-base sm:text-xl font-bold text-primary">{participant.score}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Game Board */}
        <div className="flex justify-center mb-1.5 sm:mb-4 w-full px-px sm:px-0">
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
            />
          </div>
        </div>

        {isGameOver && (
          <div className="text-center py-4 px-4">
            <p className="text-lg font-bold text-foreground mb-1">
              {game.status === 'resigned' ? 'Game Resigned' : 'Game Over'}
            </p>
            <p className="text-sm text-muted-foreground mb-3">All words have been revealed.</p>
            <Button onClick={() => navigate("/dashboard")}>Back to Dashboard</Button>
          </div>
        )}

        {!isGameOver && isMultiplayer && !isMyTurn && (
          <div className="text-center text-primary text-sm font-medium mb-2">Waiting for opponent's turn...</div>
        )}

        {!isGameOver && (
          <div className="flex justify-center flex-1 min-h-[4rem] pb-1 sm:pb-2 items-end">
            <Keyboard
              onKeyPress={handleKeyPress}
              onBackspace={handleBackspace}
              onEnter={handleEnter}
              usedKeys={usedKeys}
              disabled={!activeWordId || (isMultiplayer && !isMyTurn)}
            />
          </div>
        )}
      </div>
    </div>
  );
};

export default Game;
