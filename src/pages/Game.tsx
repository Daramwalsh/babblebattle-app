/**
 * Game page component — the main gameplay interface.
 * Composes five specialized hooks to manage game state, realtime subscriptions,
 * guess submission, and keyboard handling.
 *
 * Architecture: Uses ref-mirroring pattern (useState + useRef pairs) so that
 * realtime handlers and the global keydown listener always access current values
 * without re-subscribing to channels.
 *
 * @see useGameLoader — Auth, initial fetch, dictionary, board generation
 * @see useGameGuessState — Guess Maps, refs, syncBoardFromServer, getPrefilledGuess
 * @see useGameRealtime — RT channel lifecycle, gazumped detection, crossover propagation
 * @see useGameKeyboard — Global keydown listener with ref forwarding
 * @see deriveGuessState in gameLogic.ts — Pure state transformer
 */
import React, { useEffect, useRef, useState, useCallback, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Loader2, Home } from 'lucide-react';
import GameMenu from '@/components/game/GameMenu';
import GameOverOverlay from '@/components/game/GameOverOverlay';
import GameChat from '@/components/game/GameChat';
import GazumpedOverlay from '@/components/game/GazumpedOverlay';
import EmojiRain from '@/components/game/EmojiRain';
import PlayerCardsWithNotch from '@/components/game/PlayerCardsWithNotch';
import { useToast } from '@/hooks/use-toast';
import { getCellsForWord, type BoardCell } from '@/lib/wordSearchGenerator';
import { isWordInDictionary } from '@/lib/dictionaryLoader';
import { WordSearchGrid } from '@/components/game/WordSearchGrid';
import { Keyboard } from '@/components/game/Keyboard';
import { getScrabbleLetterValue, getLetterMultiplier, type ScoreAnimData } from '@/lib/scrabbleValues';
import type { GameData, GameWord } from '@/types/game';
import { getWordLen, wordOrLen } from '@/types/game';
import { enrichBannerFeedbackWithPurple, buildKeyboardStateForWord, applyCrossoverUpdates, mergeKeyboardFeedback } from '@/lib/feedbackEngine';
import type { FeedbackStatus } from '@/lib/feedbackEngine';

// Hooks
import { useGameGuessState } from '@/hooks/useGameGuessState';
import { useGameLoader } from '@/hooks/useGameLoader';
import { useGameRealtime } from '@/hooks/useGameRealtime';
import { useGameKeyboard } from '@/hooks/useGameKeyboard';

const Game = () => {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  // ─── UI overlay state (owned by component, not hooks) ───
  const [showGazumped, setShowGazumped] = useState(false);
  const [emojiRainEmoji, setEmojiRainEmoji] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Keep auth token warm so RPC calls never stall on an implicit refresh
  useEffect(() => {
    supabase.auth.getSession();
    const interval = setInterval(() => { supabase.auth.getSession(); }, 4 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // ─── Hook composition ───
  const guessState = useGameGuessState({ gameId });
  const loader = useGameLoader({ gameId, guessState });
  const { channelRef } = useGameRealtime({
    gameId,
    loader,
    guessState,
    onGazumped: () => setShowGazumped(true),
    onEmojiRain: (emoji) => setEmojiRainEmoji(emoji),
  });

  const {
    game, setGame, words, setWords, board, loading, userId,
    solvedCells, wordCells, activeWordId, setActiveWordIdSafe,
    activeWordIdRefLocal, dictionary, updateSolvedCells,
  } = loader;

  const {
    guesses, setGuesses, letterFeedback, setLetterFeedback,
    previousGuesses, setPreviousGuesses, previousFeedback, setPreviousFeedback,
    perWordUsedKeys, setPerWordUsedKeys, confirmedCorrect, setConfirmedCorrect,
    allGuessHistory, setAllGuessHistory, lastGuess, setLastGuess,
    lastPlayedWordId, setLastPlayedWordId, scoreAnims, setScoreAnims,
    wordScoreAnim, setWordScoreAnim,
    guessesRef, previousGuessesRef, previousFeedbackRef,
    confirmedCorrectRef, allGuessHistoryRef, userIdRef, gameRef, wordsRef,
    getPrefilledGuess, setGuessEnforced,
  } = guessState;

  // Keep refs synced
  const dictionaryRef = useRef<Set<string>>(dictionary);
  useEffect(() => { dictionaryRef.current = dictionary; }, [dictionary]);

  /** Derived keyboard state — memoized to avoid recomputing nested loops on every render. */
  const usedKeys = useMemo(() => {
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
  }, [activeWordId, perWordUsedKeys, words, previousFeedback, previousGuesses, board, confirmedCorrect, getPrefilledGuess]);

  // Merge prefilled letters into guesses when words change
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
  }, [words, board, getPrefilledGuess, setGuesses, guessesRef]);

  // ─── Cell click handler ───
  const handleCellClick = useCallback((row: number, col: number) => {
    const currentGame = gameRef.current;
    if (currentGame?.status === 'resigned' || currentGame?.status === 'completed') return;
    const latestWords = wordsRef.current;
    const cellKey = `${row}-${col}`;
    const matchingWords = latestWords.filter(word => {
      const cells = getCellsForWord(word.start_row, word.start_col, wordOrLen(word), word.direction);
      return cells.some(c => `${c.row}-${c.col}` === cellKey);
    });
    if (matchingWords.length === 0) return;
    const unsolvedWords = matchingWords.filter(w => !w.is_solved);
    const preferredWords = unsolvedWords.length > 0 ? unsolvedWords : matchingWords;

    const activateWord = (word: GameWord) => {
      setActiveWordIdSafe(word.id);
      if (!word.is_solved) {
        const prefilled = getPrefilledGuess(word, latestWords);
        const existing = guessesRef.current.get(word.id) || prefilled;
        const merged = existing.split('').map((ch, i) => prefilled[i] !== ' ' ? prefilled[i] : ch).join('');
        setGuessEnforced(word.id, merged);
      }
    };

    if (preferredWords.length === 1) { activateWord(preferredWords[0]); return; }
    const currentActive = activeWordIdRefLocal.current;
    if (currentActive && preferredWords.some(w => w.id === currentActive)) {
      const otherWord = preferredWords.find(w => w.id !== currentActive);
      if (otherWord) { activateWord(otherWord); return; }
    }
    activateWord(preferredWords[0]);
  }, [gameRef, wordsRef, guessesRef, setActiveWordIdSafe, getPrefilledGuess, setGuessEnforced, activeWordIdRefLocal]);

  // ─── Key press / backspace handlers ───
  const handleKeyPress = useCallback((key: string) => {
    const currentActiveId = activeWordIdRefLocal.current;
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
  }, [activeWordIdRefLocal, wordsRef, guessesRef, setGuessEnforced]);

  const handleBackspace = useCallback(() => {
    const currentActiveId = activeWordIdRefLocal.current;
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
  }, [activeWordIdRefLocal, wordsRef, guessesRef, getPrefilledGuess, setGuessEnforced]);

  const acceptedParticipants = game ? game.game_participants.filter(p => p.status === 'accepted') : [];
  const isMultiplayer = acceptedParticipants.length > 1;
  const isMyTurn = !isMultiplayer || game?.current_turn_user_id === userId;

  // ─── Guess submission handler ───
  const handleEnter = useCallback(async () => {
    const currentActiveId = activeWordIdRefLocal.current;
    if (!currentActiveId) return;
    const activeW = wordsRef.current.find(w => w.id === currentActiveId);
    if (activeW?.is_solved) return;
    const currentGame = gameRef.current;
    const currentUserId = userIdRef.current;
    const currentDict = dictionaryRef.current;
    const currentAccepted = currentGame ? currentGame.game_participants.filter(p => p.status === 'accepted') : [];
    const currentIsMultiplayer = currentAccepted.length > 1;
    const currentIsMyTurn = !currentIsMultiplayer || currentGame?.current_turn_user_id === currentUserId;
    if (currentIsMultiplayer && !currentIsMyTurn) {
      toast({ title: 'Not your turn', description: 'Wait for the other player to guess.', variant: 'destructive' });
      return;
    }
    const latestWords = wordsRef.current;
    const latestGuesses = guessesRef.current;
    const activeWord = latestWords.find(w => w.id === currentActiveId);
    if (!activeWord) return;
    const wordLen = getWordLen(activeWord);
    const currentGuess = latestGuesses.get(currentActiveId) || '';
    if (currentGuess.includes(' ') || currentGuess.length !== wordLen) {
      toast({ title: 'Incomplete guess', description: `Please enter all ${wordLen} letters.`, variant: 'destructive' });
      return;
    }
    if (currentDict.size === 0) {
      toast({ title: 'Dictionary loading', description: 'Please wait a moment and try again.', variant: 'destructive' });
      return;
    }
    if (!isWordInDictionary(currentGuess, currentDict)) {
      toast({ title: 'Invalid word', description: `"${currentGuess}" is not in our dictionary, try again!`, variant: 'destructive' });
      return;
    }
    const prefilledGuess = getPrefilledGuess(activeWord, latestWords);
    const guessArray = currentGuess.split('');
    const prefilledArray = prefilledGuess.split('');
    for (let i = 0; i < guessArray.length; i++) {
      if (prefilledArray[i] !== ' ') guessArray[i] = prefilledArray[i];
    }
    const finalGuess = guessArray.join('');

    // Bidirectional validation: check crossing words at crossover tiles
    const activeCells = getCellsForWord(activeWord.start_row, activeWord.start_col, wordLen, activeWord.direction);
    const invalidCrossWords: string[] = [];
    for (let i = 0; i < activeCells.length; i++) {
      const cellKey = `${activeCells[i].row}-${activeCells[i].col}`;
      for (const crossWord of latestWords) {
        if (crossWord.id === currentActiveId || crossWord.is_solved) continue;
        const crossCells = getCellsForWord(crossWord.start_row, crossWord.start_col, wordOrLen(crossWord), crossWord.direction);
        const crossIdx = crossCells.findIndex(c => `${c.row}-${c.col}` === cellKey);
        if (crossIdx === -1) continue;
        const crossPrefilled = getPrefilledGuess(crossWord, latestWords);
        const crossArr = crossPrefilled.split('');
        crossArr[crossIdx] = finalGuess[i].toUpperCase();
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
        title: 'Invalid crossing word',
        description: `Your guess would form ${unique.map(w => `"${w}"`).join(', ')} in a crossing direction, which ${unique.length === 1 ? "isn't" : "aren't"} in our dictionary.`,
        variant: 'destructive',
      });
      return;
    }

    if (!gameId) return;

    setIsSubmitting(true);
    try {
      // Auth token is kept warm by the keep-alive interval — no need to await here
      const { data, error } = await (supabase.rpc as any)('submit_game_guess', {
        p_game_id: gameId, p_word_id: currentActiveId, p_guess: finalGuess,
      });
      if (error) {
        console.error('Error submitting guess:', error);
        toast({ title: 'Error', description: 'Failed to submit guess.', variant: 'destructive' });
        return;
      }
      if (data?.error === 'not_your_turn') {
        toast({ title: 'Not your turn', description: 'Wait for the other player.', variant: 'destructive' });
        return;
      }
      if (data?.error === 'already_guessed') {
        toast({ title: 'Already guessed', description: 'That word has already been tried.', variant: 'destructive' });
        return;
      }
      if (data?.error) {
        console.error('RPC error:', data.error);
        toast({ title: 'Error', description: String(data.error), variant: 'destructive' });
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
          updateSolvedCells(updated);
          return updated;
        });

        let totalPoints = result.points || 0;
        let totalBonusPoints = 0;
        const allSolvedIds = [currentActiveId];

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
            updateSolvedCells(updated);
            return updated;
          });
        }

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
          setLastGuess({ word: guessWord, points: totalPoints + totalBonusPoints, feedback: enrichedCorrectFb });
          toast({ title: `Bonus! Also solved ${result.chain_solved.map(cs => cs.word.toUpperCase()).join(', ')}`, description: `+${totalBonusPoints} bonus points!` });
        } else {
          setLastGuess({ word: guessWord, points: totalPoints, feedback: enrichedCorrectFb });
        }

        toast({ title: `You got ${guessWord} for ${totalPoints}pts` });

        setLastPlayedWordId(currentActiveId);
        setWordScoreAnim({ wordId: currentActiveId, points: totalPoints, delay: 0.6 });

        if (result.chain_solved && result.chain_solved.length > 0) {
          const primaryWordLen = finalGuess.length;
          const primaryDuration = 500 + primaryWordLen * 100 + 1800;
          result.chain_solved.forEach((cs, chainIdx) => {
            const chainWordLen = cs.word.length;
            const chainDelay = primaryDuration + chainIdx * (chainWordLen * 100 + 2000);
            setTimeout(() => {
              setLastPlayedWordId(cs.word_id);
              setWordScoreAnim({ wordId: cs.word_id, points: cs.points, delay: 0.6 });
            }, chainDelay);
          });
          const lastChain = result.chain_solved[result.chain_solved.length - 1];
          const lastChainLen = lastChain.word.length;
          const totalAnimDuration = primaryDuration + (result.chain_solved.length - 1) * (lastChainLen * 100 + 2000) + lastChainLen * 100 + 3500;
          setTimeout(() => { setWordScoreAnim(null); setLastPlayedWordId(null); }, totalAnimDuration);
        } else {
          setTimeout(() => { setWordScoreAnim(null); setLastPlayedWordId(null); }, 3500);
        }

        // Clean up state for solved words
        setGuesses(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); guessesRef.current = next; return next; });
        setPreviousGuesses(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); previousGuessesRef.current = next; return next; });
        setPreviousFeedback(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); previousFeedbackRef.current = next; return next; });
        setPerWordUsedKeys(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); return next; });
        setConfirmedCorrect(prev => { const next = new Map(prev); allSolvedIds.forEach(id => next.delete(id)); confirmedCorrectRef.current = next; return next; });

        // Apply crossover updates for correct guesses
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
              if (fbCopy.get(cu.index) !== 'correct') fbCopy.set(cu.index, cu.feedback);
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
          setPerWordUsedKeys(prev => {
            const next = new Map(prev);
            for (const cu of correctCrossoverUpdates) {
              const letterUpper = cu.letter.toUpperCase();
              const existing = next.get(cu.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
              const copy = new Map(existing);
              const existingFb = copy.get(letterUpper);
              if (cu.feedback === 'correct') copy.set(letterUpper, 'correct');
              else if (cu.feedback === 'present' && existingFb !== 'correct') copy.set(letterUpper, 'present');
              else if (cu.feedback === 'absent' && !existingFb) copy.set(letterUpper, 'absent');
              next.set(cu.word_id, copy);
            }
            return next;
          });
        }

        setActiveWordIdSafe(null);
        // Optimistic updates above are sufficient — skip redundant syncBoardFromServer
        // which fires 4 network requests and causes noticeable lag after submission.
        // The realtime channel will handle any server-side corrections if needed.

        if (currentIsMultiplayer) {
          const opponent = currentAccepted.find(p => p.user_id !== currentUserId);
          if (opponent) setGame(prev => prev ? { ...prev, current_turn_user_id: opponent.user_id } : prev);
          channelRef.current?.send({ type: 'broadcast', event: 'turn_taken', payload: { user_id: currentUserId } });
        }
        return;
      }

      // ─── Incorrect guess — use server feedback ───
      const confirmedBefore = new Map(confirmedCorrectRef.current.get(currentActiveId) || new Map<number, string>());
      const greenAnims: ScoreAnimData[] = [];
      let animCumulativeDelay = 0.3;
      fbArray.forEach((fb, idx) => {
        if (fb === 'correct' && !confirmedBefore.has(idx)) {
          const row = activeCells[idx].row;
          const col = activeCells[idx].col;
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
        setTimeout(() => setScoreAnims([]), (animCumulativeDelay + 1) * 1000);
      }

      const existingKeys = perWordUsedKeys.get(currentActiveId) || new Map<string, 'correct' | 'present' | 'absent'>();
      const newUsedKeys = new Map(existingKeys);
      const wordConfirmed = new Map(confirmedCorrectRef.current.get(currentActiveId) || new Map<number, string>());
      fbArray.forEach((fb, idx) => {
        const letter = guessWord[idx];
        if (fb === 'correct') { newUsedKeys.set(letter, 'correct'); wordConfirmed.set(idx, letter); }
        else if (fb === 'present') { if (newUsedKeys.get(letter) !== 'correct') newUsedKeys.set(letter, 'present'); }
        else { if (!newUsedKeys.has(letter)) newUsedKeys.set(letter, 'absent'); }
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
          letterUpdates.push({ wordId: cu.word_id, index: cu.index, letter: cu.letter, feedback: cu.feedback });
          if (cu.feedback === 'correct') correctUpdates.push({ wordId: cu.word_id, index: cu.index, letter: cu.letter });
        }

        setPerWordUsedKeys(prev => {
          const next = new Map(prev);
          for (const cu of crossoverUpdates) {
            const letterUpper = cu.letter.toUpperCase();
            const existing = next.get(cu.word_id) || new Map<string, 'correct' | 'present' | 'absent'>();
            const copy = new Map(existing);
            const existingFb = copy.get(letterUpper);
            if (cu.feedback === 'correct') copy.set(letterUpper, 'correct');
            else if (cu.feedback === 'present' && existingFb !== 'correct') copy.set(letterUpper, 'present');
            else if (cu.feedback === 'absent' && !existingFb) copy.set(letterUpper, 'absent');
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
                const fbCopy = new Map(existing); fbCopy.delete(upd.index); next.set(upd.wordId, fbCopy);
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
                const fbCopy = new Map(existing); fbCopy.delete(upd.index); next.set(upd.wordId, fbCopy);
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
            updateSolvedCells(updated);
            return updated;
          });
        }
        chainBonusPoints = result.chain_solved.reduce((sum: number, cs: any) => sum + cs.points, 0);
        if (chainBonusPoints > 0) {
          toast({ title: `Bonus! Also solved ${result.chain_solved.map(cs => cs.word.toUpperCase()).join(', ')}`, description: `+${chainBonusPoints} bonus points!` });
        }
      }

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
      if (greenPts > 0) toast({ title: `+${greenPts}pts for correct letters` });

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

      if (currentIsMultiplayer) {
        const opponent = currentAccepted.find(p => p.user_id !== currentUserId);
        if (opponent) setGame(prev => prev ? { ...prev, current_turn_user_id: opponent.user_id } : prev);
        channelRef.current?.send({ type: 'broadcast', event: 'turn_taken', payload: { user_id: currentUserId } });
      }
    } finally {
      setIsSubmitting(false);
    }
  }, [
    gameId, toast, activeWordIdRefLocal, wordsRef, guessesRef, gameRef, userIdRef, dictionaryRef,
    getPrefilledGuess, setGuessEnforced, setGame, setWords, updateSolvedCells, setActiveWordIdSafe,
    setGuesses, setLetterFeedback, setPreviousGuesses, setPreviousFeedback, setPerWordUsedKeys,
    setConfirmedCorrect, setAllGuessHistory, setLastGuess, setLastPlayedWordId, setScoreAnims,
    setWordScoreAnim, previousFeedbackRef, previousGuessesRef, confirmedCorrectRef, allGuessHistoryRef,
    channelRef, guessState, perWordUsedKeys, solvedCells,
  ]);

  // ─── Global keyboard listener ───
  useGameKeyboard({ handleKeyPress, handleBackspace, handleEnter });

  // ─── Render ───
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
        <Button variant="outline" onClick={() => navigate('/dashboard')}>Back to Dashboard</Button>
      </div>
    );
  }

  const isGameOver = game.status === 'resigned' || game.status === 'completed';

  const handleResigned = () => {
    setWords(prev => {
      const revealed = prev.map(w => ({ ...w, is_solved: true }));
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
            <Button variant="ghost" size="icon" onClick={() => navigate('/dashboard')} className="text-white hover:text-white/80 h-8 w-8 flex-shrink-0">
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
                    className={`rounded-lg p-1.5 sm:p-2 transition-colors relative overflow-hidden cursor-pointer ${isTurn ? 'border-2 border-primary bg-muted/50' : 'border-0 bg-card'}`}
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
