/**
 * Handles initial game loading: auth check, game fetch, dictionary/word pool,
 * board generation/reconstruction, word insertion, and initial guess hydration.
 *
 * @module hooks/useGameLoader
 */
import { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { useToast } from '@/hooks/use-toast';
import { generateBoard, reconstructBoardFromWords, getCellsForWord, type BoardCell } from '@/lib/wordSearchGenerator';
import { loadDictionary, loadWordPool, type DictionaryType } from '@/lib/dictionaryLoader';
import type { GameData, GameWord } from '@/types/game';
import { wordOrLen } from '@/types/game';
import { deriveGuessState, buildBannerGuess } from '@/lib/gameLogic';
import type { useGameGuessState } from './useGameGuessState';

/** Parameters for the loader hook. */
export interface UseGameLoaderParams {
  gameId: string | undefined;
  guessState: ReturnType<typeof useGameGuessState>;
}

export function useGameLoader({ gameId, guessState }: UseGameLoaderParams) {
  const navigate = useNavigate();
  const { toast } = useToast();

  const [game, setGame] = useState<GameData | null>(null);
  const [words, setWords] = useState<GameWord[]>([]);
  const [board, setBoard] = useState<BoardCell[][]>([]);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState('');
  const [solvedCells, setSolvedCells] = useState<Set<string>>(new Set());
  const [wordCells, setWordCells] = useState<Set<string>>(new Set());
  const [activeWordId, setActiveWordId] = useState<string | null>(null);
  const [dictionary, setDictionary] = useState<Set<string>>(new Set());
  const [boardLetterCounts, setBoardLetterCounts] = useState<Map<string, number>>(new Map());
  const [themeTitle, setThemeTitle] = useState<string | null>(null);
  const [themeBoardBannerUrl, setThemeBoardBannerUrl] = useState<string | null>(null);

  const activeWordIdRef = guessState.wordsRef; // re-use pattern; see below
  const activeWordIdRefLocal = useState({ current: null as string | null })[0];

  const setActiveWordIdSafe = useCallback((id: string | null) => {
    activeWordIdRefLocal.current = id;
    setActiveWordId(id);
  }, [activeWordIdRefLocal]);

  const updateSolvedCells = useCallback((wordsList: GameWord[]) => {
    const solved = new Set<string>();
    wordsList.forEach(word => {
      if (!word.is_solved) return;
      const cells = getCellsForWord(word.start_row, word.start_col, wordOrLen(word), word.direction);
      cells.forEach(c => solved.add(`${c.row}-${c.col}`));
    });
    setSolvedCells(solved);
  }, []);

  const setWordsAndRef = useCallback((w: GameWord[] | ((prev: GameWord[]) => GameWord[])) => {
    setWords(prev => {
      const next = typeof w === 'function' ? w(prev) : w;
      guessState.wordsRef.current = next;
      return next;
    });
  }, [guessState.wordsRef]);

  const setGameAndRef = useCallback((g: GameData | null | ((prev: GameData | null) => GameData | null)) => {
    setGame(prev => {
      const next = typeof g === 'function' ? g(prev) : g;
      guessState.gameRef.current = next;
      return next;
    });
  }, [guessState.gameRef]);

  // Initial game load
  useEffect(() => {
    const fetchGame = async () => {
      if (!gameId) { navigate('/dashboard'); return; }
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { navigate('/auth'); return; }
      setUserId(user.id);
      guessState.userIdRef.current = user.id;

      const { data, error } = await (supabase.from('games').select(`
        id, status, created_at, updated_at, board_seed, current_turn_user_id, theme_id, evil_mode,
        game_participants(user_id, score, status, turn_order, resigned, profiles(display_name, avatar_url))
      `) as any).eq('id', gameId).single();

      if (error) {
        console.error('Error fetching game:', error);
        toast({ title: 'Error', description: 'Failed to load game.', variant: 'destructive' });
        navigate('/dashboard');
        return;
      }

      setGame(data);
      guessState.gameRef.current = data;

      const dictType = ((data as any).dictionary || 'international') as DictionaryType;
      const [loadedDictionary, loadedWordPool] = await Promise.all([
        loadDictionary(dictType),
        loadWordPool(dictType),
      ]);

      // Themed games: the board is built strictly from the theme's word list,
      // and those words are always accepted as valid guesses.
      let activeDictionary = loadedDictionary;
      let activeWordPool = loadedWordPool;
      const themeId = (data as any).theme_id as string | null;
      if (themeId) {
        const { data: themeRow } = await supabase.from('game_themes')
          .select('title, words, gameboard_banner_path').eq('id', themeId).maybeSingle();
        setThemeTitle(themeRow?.title || null);
        if (themeRow?.gameboard_banner_path) {
          const { data: signedBanner } = await supabase.storage
            .from('theme-banners')
            .createSignedUrl(themeRow.gameboard_banner_path, 60 * 60);
          setThemeBoardBannerUrl(signedBanner?.signedUrl || null);
        } else setThemeBoardBannerUrl(null);
        const themeWords: string[] = (themeRow?.words || []).map((w: string) => w.toUpperCase());
        if (themeWords.length > 0) {
          activeWordPool = new Set(themeWords);
          activeDictionary = new Set([...loadedDictionary, ...themeWords]);
        }
      }
      else { setThemeTitle(null); setThemeBoardBannerUrl(null); }
      setDictionary(activeDictionary);


      const { data: existingWords, error: wordsError } = await supabase
        .from('game_words_safe').select('*').eq('game_id', gameId);

      if (wordsError) { console.error('Error fetching words:', wordsError); setLoading(false); return; }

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
        const { board: generatedBoard, words: generatedWords } = generateBoard(data.board_seed, 15, activeDictionary, activeWordPool);
        finalBoard = generatedBoard;
        const wordsToInsert = generatedWords.map(w => ({
          game_id: gameId, word: w.word, start_row: w.startRow, start_col: w.startCol, direction: w.direction, points: w.points,
        }));
        const { data: insertedWords, error: insertError } = await supabase
          .from('game_words').insert(wordsToInsert).select();
        if (insertError) { console.error('Error inserting words:', insertError); setLoading(false); return; }
        finalWords = (insertedWords || []).map((w: any) => ({ ...w, word_length: w.word?.length ?? 0 }));
      }

      // If game is already over, reveal all words
      if (data.status === 'resigned' || data.status === 'completed') {
        finalWords = finalWords.map(w => ({ ...w, is_solved: true }));
      }

      setWords(finalWords);
      guessState.wordsRef.current = finalWords;
      setBoard(finalBoard);
      updateSolvedCells(finalWords);

      const wordCellsSet = new Set<string>();
      finalWords.forEach(word => {
        const cells = getCellsForWord(word.start_row, word.start_col, wordOrLen(word), word.direction);
        cells.forEach(c => wordCellsSet.add(`${c.row}-${c.col}`));
      });
      setWordCells(wordCellsSet);

      // Hydrate guess state from saved guesses
      const { data: savedGuesses } = await supabase
        .from('game_guesses').select('word_id, guess, feedback, is_correct, user_id, crossover_feedback, created_at, is_chain_solved, points_awarded')
        .eq('game_id', gameId).order('created_at', { ascending: false });

      if (savedGuesses && savedGuesses.length > 0) {
        const typedGuesses = savedGuesses as unknown as import('@/types/game').GuessRecord[];
        const derived = deriveGuessState(typedGuesses, finalWords, user.id);
        guessState.setAllGuessHistory(derived.allGuessHistory);
        guessState.allGuessHistoryRef.current = derived.allGuessHistory;
        guessState.setPreviousGuesses(derived.previousGuesses);
        guessState.previousGuessesRef.current = derived.previousGuesses;
        guessState.setPreviousFeedback(derived.previousFeedback);
        guessState.previousFeedbackRef.current = derived.previousFeedback;
        guessState.setPerWordUsedKeys(derived.perWordUsedKeys);
        guessState.setConfirmedCorrect(derived.confirmedCorrect);
        guessState.confirmedCorrectRef.current = derived.confirmedCorrect;

        if (derived.lastGuessOverall) {
          const banner = buildBannerGuess(derived.lastGuessOverall, finalWords, user.id, data.game_participants || [], typedGuesses);
          guessState.setLastGuess(banner.lastGuess);
          guessState.setLastPlayedWordId(banner.lastPlayedWordId);
        }
      }
      // Fetch aggregate letter counts (safe — no positional info)
      try {
        const { data: lc } = await (supabase as any).rpc('get_game_letter_counts', { p_game_id: gameId });
        if (lc && typeof lc === 'object' && !lc.error) {
          const m = new Map<string, number>();
          for (const [k, v] of Object.entries(lc)) m.set(k, v as number);
          setBoardLetterCounts(m);
        }
      } catch (e) { console.warn('letter counts fetch failed', e); }

      setLoading(false);
    };
    fetchGame();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  return {
    game, setGame: setGameAndRef,
    words, setWords: setWordsAndRef,
    board,
    loading,
    userId,
    solvedCells, setSolvedCells,
    wordCells,
    activeWordId, setActiveWordIdSafe,
    activeWordIdRefLocal,
    dictionary,
    boardLetterCounts,
    themeTitle,
    themeBoardBannerUrl,
    updateSolvedCells,
  };
}
