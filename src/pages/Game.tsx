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
import { Loader2, Home, Sparkles } from 'lucide-react';
import GameMenu from '@/components/game/GameMenu';
import GameOverOverlay from '@/components/game/GameOverOverlay';
import GameChat from '@/components/game/GameChat';
import GazumpedOverlay from '@/components/game/GazumpedOverlay';
import EmojiRain from '@/components/game/EmojiRain';
import MultiplierFlash from '@/components/game/MultiplierFlash';
import PlayerCardsWithNotch from '@/components/game/PlayerCardsWithNotch';
import PlayerCardsCompact from '@/components/game/PlayerCardsCompact';
import { nextPlayer, orderedActivePlayers } from '@/lib/turnOrder';
import WhatsNewOverlay, { useWhatsNewOverlay } from '@/components/game/WhatsNewOverlay';
import { useToast } from '@/hooks/use-toast';
import { getCellsForWord, type BoardCell } from '@/lib/wordSearchGenerator';
import { isWordInDictionary } from '@/lib/dictionaryLoader';
import { WordSearchGrid } from '@/components/game/WordSearchGrid';
import { Keyboard } from '@/components/game/Keyboard';
import GameToolbar from '@/components/game/GameToolbar';
import { getScrabbleLetterValue, getLetterMultiplier, getWordMultiplier, type ScoreAnimData } from '@/lib/scrabbleValues';
import type { GameData, GameWord } from '@/types/game';
import { getWordLen, wordOrLen } from '@/types/game';
import { enrichBannerFeedbackWithPurple, buildKeyboardStateForWord, applyCrossoverUpdates, mergeKeyboardFeedback } from '@/lib/feedbackEngine';
import type { FeedbackStatus } from '@/lib/feedbackEngine';
import { clearGameNotifications, requestBadgeRefresh, syncNativeBadge } from '@/lib/pushLifecycle';

// Hooks
import { useGameGuessState } from '@/hooks/useGameGuessState';
import { useGameLoader } from '@/hooks/useGameLoader';
import { useGameRealtime } from '@/hooks/useGameRealtime';
import { useGameKeyboard } from '@/hooks/useGameKeyboard';

/** Memoized single-player card to prevent avatar flicker on keystroke re-renders */
const SinglePlayerCard = React.memo(({ participant, isTurn, onClick }: {
  participant: { user_id: string; score: number; profiles: { display_name: string; avatar_url: string | null } };
  isTurn: boolean;
  onClick: (id: string) => void;
}) => (
  <div
    className={`rounded-lg p-1 sm:p-1.5 transition-colors relative overflow-hidden cursor-pointer ${isTurn ? 'border-2 border-primary bg-primary text-primary-foreground' : 'border-0 bg-card'}`}
    onClick={() => onClick(participant.user_id)}
    role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); (e.currentTarget as HTMLElement).click(); } }} aria-label={`View ${participant.profiles.display_name} profile`}
  >
    <div className="flex items-center gap-1.5 sm:gap-2 h-full">
      <div className="flex-shrink-0 aspect-square h-full min-h-[1.4rem] max-h-[2.5rem] rounded-full bg-muted flex items-center justify-center overflow-hidden ring-2 ring-primary m-0.5">
        {participant.profiles.avatar_url ? (
          <img src={participant.profiles.avatar_url} alt="" className="w-full h-full object-cover" />
        ) : (
          <span className="text-xs sm:text-sm font-bold text-muted-foreground">{participant.profiles.display_name.charAt(0).toUpperCase()}</span>
        )}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[9px] sm:text-[10px] font-bold truncate">{participant.profiles.display_name}</p>
        <p className="text-sm sm:text-lg font-bold text-primary">{participant.score}</p>
      </div>
    </div>
  </div>
));

const Game = () => {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const { toast } = useToast();

  // ─── UI overlay state (owned by component, not hooks) ───
  const [showGazumped, setShowGazumped] = useState(false);
  const [dismissedGameOverId, setDismissedGameOverId] = useState<string | null>(null);
  const [showGuessHistory, setShowGuessHistory] = useState(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const { showWhatsNew, dismissWhatsNew, reshowWhatsNew } = useWhatsNewOverlay();
  const [zoomTargetBounds, setZoomTargetBounds] = useState<{ wordId: string; left: number; top: number; width: number; height: number } | null>(null);
  const [showDefinition, setShowDefinition] = useState(false);
  const [definition, setDefinition] = useState<string | null>(null);
  const [definitionLoading, setDefinitionLoading] = useState(false);

  const fetchDefinition = useCallback(async (word: string) => {
    setDefinitionLoading(true);
    try {
      const { fetchWordMeaning } = await import('@/lib/wordMeaning');
      const meaning = await fetchWordMeaning(word);
      setDefinition(meaning);
    } catch {
      setDefinition('Unable to load definition.');
    } finally {
      setDefinitionLoading(false);
    }
  }, []);

  const handleToggleHistory = useCallback(() => {
    setShowGuessHistory(prev => {
      if (!prev) setShowDefinition(false); // close definition when opening history
      return !prev;
    });
  }, []);

  const handleToggleDefinition = useCallback((word?: string) => {
    setShowDefinition(prev => {
      const next = !prev;
      if (next) {
        setShowGuessHistory(false); // close history when opening definition
        if (word && !definition) fetchDefinition(word);
      }
      return next;
    });
  }, [definition, fetchDefinition]);
  const prevActiveWordRef = useRef<string | null>(null);

  // ─── Debug: fetch real word answers when ?debug=1 ───
  const isDebug = new URLSearchParams(window.location.search).get('debug') === '1' || sessionStorage.getItem('babble_debug') === '1';
  const [debugAnswers, setDebugAnswers] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!isDebug || !gameId) return;
    supabase.from('game_words').select('id, word').eq('game_id', gameId).then(({ data }) => {
      if (data) setDebugAnswers(Object.fromEntries(data.map(w => [w.id, w.word])));
    });
  }, [isDebug, gameId]);
  const [emojiRainEmoji, setEmojiRainEmoji] = useState<string | null>(null);
  const clearEmojiRain = useCallback(() => setEmojiRainEmoji(null), []);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [multiplierFlash, setMultiplierFlash] = useState<2 | 3 | null>(null);
  const clearMultiplierFlash = useCallback(() => setMultiplierFlash(null), []);

  // Keep auth token warm so RPC calls never stall on an implicit refresh
  useEffect(() => {
    supabase.auth.getSession();
    const interval = setInterval(() => { supabase.auth.getSession(); }, 4 * 60 * 1000);
    return () => clearInterval(interval);
  }, []);

  // ─── Hook composition ───
  // Shared dedup set for gazumped detection — used by both realtime INSERT handler and catch-up sync
  const gazumpedWordIdsRef = useRef<Set<string>>(new Set());
  // Ref indirection so the gazumped handler can use channelRef (declared after the hooks that consume it)
  const handleGazumpedRef = useRef<(solverName?: string) => void>(() => {});
  const [gazumpedNotice, setGazumpedNotice] = useState<{ victimName: string; solverName: string } | null>(null);
  const gazumpedNoticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showGazumpedNotice = useCallback((info: { victimName: string; solverName: string }) => {
    setGazumpedNotice(info);
    if (gazumpedNoticeTimerRef.current) clearTimeout(gazumpedNoticeTimerRef.current);
    gazumpedNoticeTimerRef.current = setTimeout(() => setGazumpedNotice(null), 5000);
  }, []);
  useEffect(() => () => {
    if (gazumpedNoticeTimerRef.current) clearTimeout(gazumpedNoticeTimerRef.current);
  }, []);
  const guessState = useGameGuessState({ gameId, onGazumped: (solverName) => handleGazumpedRef.current(solverName), realtimeGazumpedIdsRef: gazumpedWordIdsRef });
  const loader = useGameLoader({ gameId, guessState });
  const { channelRef } = useGameRealtime({
    gameId,
    loader,
    guessState,
    onGazumped: (solverName) => handleGazumpedRef.current(solverName),
    onGazumpedNotice: showGazumpedNotice,
    onEmojiRain: (emoji) => setEmojiRainEmoji(emoji),
    onReconnected: () => checkUnseenReactionsRef.current(),
    gazumpedWordIdsRef,
  });

  // Victim-side handler: show the full overlay and notify the other players
  handleGazumpedRef.current = (solverName?: string) => {
    setShowGazumped(true);
    const myId = guessState.userIdRef.current;
    const myName = guessState.gameRef.current?.game_participants.find(p => p.user_id === myId)?.profiles.display_name || 'Someone';
    channelRef.current?.send({
      type: 'broadcast',
      event: 'gazumped',
      payload: { victim_id: myId, victim_name: myName, solver_name: solverName || 'an opponent' },
    });
  };

  const {
    game, setGame, words, setWords, board, loading, userId,
    solvedCells, wordCells, activeWordId, setActiveWordIdSafe,
    activeWordIdRefLocal, dictionary, updateSolvedCells, boardLetterCounts, themeTitle, themeBoardBannerUrl,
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

  // Close overlays when active word changes
  if (prevActiveWordRef.current !== activeWordId) {
    prevActiveWordRef.current = activeWordId;
    if (showGuessHistory) setShowGuessHistory(false);
    if (showDefinition) setShowDefinition(false);
    setDefinition(null);
    if (isZoomed) setIsZoomed(false);
  }

  // ─── Unseen emoji reactions checker ───
  // Only plays on first load; subsequent calls (tab switch, reconnect) are no-ops
  const hasPlayedUnseenRef = useRef(false);
  const checkUnseenReactions = useCallback(async () => {
    if (!gameId || !userId) return;
    if (hasPlayedUnseenRef.current) return; // already played once this session
    const { data } = await supabase
      .from('emoji_reactions')
      .select('id, emoji')
      .eq('game_id', gameId)
      .eq('seen', false)
      .neq('sender_id', userId);
    if (data && data.length > 0) {
      hasPlayedUnseenRef.current = true;
      // Animate the first unseen reaction
      setEmojiRainEmoji(data[0].emoji);
      // Mark all as seen
      await supabase
        .from('emoji_reactions')
        .update({ seen: true })
        .in('id', data.map(d => d.id));
    }
  }, [gameId, userId]);
  const checkUnseenReactionsRef = useRef(checkUnseenReactions);
  checkUnseenReactionsRef.current = checkUnseenReactions;

  // ─── Load unseen emoji reactions on game entry + visibility change ───
  useEffect(() => {
    if (!gameId || !userId || loading) return;
    checkUnseenReactions();
    // The user is now looking at this game; clear any stale turn/expiry/chat
    // notifications and refresh the badge immediately.
    clearGameNotifications(gameId);
    requestBadgeRefresh();
    syncNativeBadge(gameId);
    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkUnseenReactions();
        clearGameNotifications(gameId);
        requestBadgeRefresh();
      }
    };
    const onResume = () => {
      checkUnseenReactions();
      clearGameNotifications(gameId);
      requestBadgeRefresh();
    };
    // A push arriving while the game is open must not leave a stale alert/badge
    const onSwMessage = (event: MessageEvent) => {
      const type = event.data?.type;
      if (type === 'PUSH_RECEIVED' || type === 'NOTIFICATION_CLICKED') {
        clearGameNotifications(gameId);
        requestBadgeRefresh();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onResume);
    window.addEventListener('pageshow', onResume);
    navigator.serviceWorker?.addEventListener('message', onSwMessage);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onResume);
      window.removeEventListener('pageshow', onResume);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
    };
  }, [gameId, userId, loading, checkUnseenReactions]);


  // ─── Immediate sync on game entry ───
  // The gazumped catch-up check runs inside syncBoardFromServer. Waiting for the
  // realtime channel to subscribe delayed it noticeably, so kick off one sync as
  // soon as the game has loaded.
  const didInitialSyncRef = useRef(false);
  useEffect(() => {
    if (!gameId || !userId || loading) return;
    if (didInitialSyncRef.current) return;
    didInitialSyncRef.current = true;
    guessState.syncBoardFromServer('initial_load', {
      setGame,
      setWords: (w) => setWords(w),
      updateSolvedCells,
      setActiveWordIdSafe,
    });
  }, [gameId, userId, loading, guessState, setGame, setWords, updateSolvedCells, setActiveWordIdSafe]);

  // Keep refs synced
  const dictionaryRef = useRef<Set<string>>(dictionary);
  useEffect(() => { dictionaryRef.current = dictionary; }, [dictionary]);

  /** Derived keyboard state — uses centralized engine for purple propagation at crossover tiles. */
  const usedKeys = useMemo(() => {
    if (!activeWordId) return new Map<string, FeedbackStatus>();
    const activeWord = words.find(w => w.id === activeWordId);
    const prefilled = activeWord && board.length > 0 ? getPrefilledGuess(activeWord, words) : '';
    return buildKeyboardStateForWord(activeWordId, words, perWordUsedKeys, previousFeedback, previousGuesses, prefilled);
  }, [activeWordId, perWordUsedKeys, words, previousFeedback, previousGuesses, board, getPrefilledGuess]);

  const activeWordPrefilledGuess = useMemo(() => {
    if (!activeWordId) return '';
    const activeWord = words.find(w => w.id === activeWordId);
    return activeWord ? getPrefilledGuess(activeWord, words) : '';
  }, [activeWordId, words, getPrefilledGuess]);

  /** Letters where every tile on the board has been correctly placed. */
  const exhaustedLetters = useMemo(() => {
    if (boardLetterCounts.size === 0) return new Set<string>();
    const solvedCounts = new Map<string, number>();
    solvedCells.forEach(key => {
      const [r, c] = key.split('-').map(Number);
      const letter = board[r]?.[c]?.letter;
      if (letter) solvedCounts.set(letter, (solvedCounts.get(letter) || 0) + 1);
    });
    const exhausted = new Set<string>();
    for (const [letter, total] of boardLetterCounts) {
      if ((solvedCounts.get(letter) || 0) >= total) exhausted.add(letter);
    }
    return exhausted;
  }, [boardLetterCounts, solvedCells, board]);
  const exhaustedLettersRef = useRef(exhaustedLetters);
  useEffect(() => { exhaustedLettersRef.current = exhaustedLetters; }, [exhaustedLetters]);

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
    if (matchingWords.length === 0) { setActiveWordIdSafe(null); return; }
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

  // ─── Arrow-key word navigation ───
  const handleCycleWord = useCallback((step: 1 | -1) => {
    const currentGame = gameRef.current;
    if (currentGame?.status === 'resigned' || currentGame?.status === 'completed') return;
    const latestWords = wordsRef.current;
    const selectable = latestWords.filter(w => !w.is_solved);
    if (selectable.length === 0) return;
    const currentActiveId = activeWordIdRefLocal.current;
    const currentIdx = selectable.findIndex(w => w.id === currentActiveId);
    const nextIdx = currentIdx === -1
      ? (step === 1 ? 0 : selectable.length - 1)
      : (currentIdx + step + selectable.length) % selectable.length;
    const word = selectable[nextIdx];
    setActiveWordIdSafe(word.id);
    const prefilled = getPrefilledGuess(word, latestWords);
    const existing = guessesRef.current.get(word.id) || prefilled;
    const merged = existing.split('').map((ch, i) => prefilled[i] !== ' ' ? prefilled[i] : ch).join('');
    setGuessEnforced(word.id, merged);
  }, [gameRef, wordsRef, guessesRef, setActiveWordIdSafe, getPrefilledGuess, setGuessEnforced, activeWordIdRefLocal]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      e.preventDefault();
      handleCycleWord(e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleCycleWord]);

  // ─── Key press / backspace handlers ───
  const handleKeyPress = useCallback((key: string) => {
    if (exhaustedLettersRef.current.has(key)) return;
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

      // The user has just acted on this game. Clear its notifications and
      // refresh the badge so the icon no longer shows a stale count.
      clearGameNotifications(gameId);
      requestBadgeRefresh();
      syncNativeBadge(gameId);

      const result = data as {
        is_correct: boolean;
        points: number;
        feedback: Array<'correct' | 'present' | 'absent'>;
        crossover_updates: Array<{ word_id: string; index: number; letter: string; feedback: 'correct' | 'present' | 'absent' }>;
        chain_solved: Array<{ word_id: string; word: string; points: number }>;
        green_letter_points: number;
        penalty_points?: number;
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
        } else {
          setLastGuess({ word: guessWord, points: totalPoints, feedback: enrichedCorrectFb });
        }

        setLastPlayedWordId(currentActiveId);
        setWordScoreAnim({ wordId: currentActiveId, points: totalPoints, delay: 0.6 });

        // Flash "DOUBLE POINTS" or "TRIPLE POINTS" if word sits on a word multiplier
        const wMult = getWordMultiplier(activeWord.start_row, activeWord.start_col, wordLen, activeWord.direction);
        if (wMult > 1) setMultiplierFlash(wMult % 3 === 0 ? 3 : 2);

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

        // Clean up state for solved words — update refs imperatively first
        const cleanPrevGuesses = new Map(previousGuessesRef.current);
        const cleanPrevFeedback = new Map(previousFeedbackRef.current);
        const cleanPerWordKeys = new Map(perWordUsedKeys);
        const cleanConfirmed = new Map(confirmedCorrectRef.current);
        allSolvedIds.forEach(id => {
          cleanPrevGuesses.delete(id);
          cleanPrevFeedback.delete(id);
          cleanPerWordKeys.delete(id);
          cleanConfirmed.delete(id);
        });
        previousGuessesRef.current = cleanPrevGuesses;
        previousFeedbackRef.current = cleanPrevFeedback;
        confirmedCorrectRef.current = cleanConfirmed;
        guessesRef.current = new Map([...guessesRef.current].filter(([k]) => !allSolvedIds.includes(k)));

        // Apply crossover updates for correct guesses using centralized engine
        const correctCrossoverUpdates = result.crossover_updates || [];
        let finalCPG = cleanPrevGuesses;
        let finalCPF = cleanPrevFeedback;
        let finalCC = cleanConfirmed;
        let finalCPK = cleanPerWordKeys;
        if (correctCrossoverUpdates.length > 0) {
          const deltas = applyCrossoverUpdates(
            correctCrossoverUpdates, wordsRef.current,
            cleanPrevGuesses, cleanPrevFeedback,
            cleanConfirmed, cleanPerWordKeys,
          );
          finalCPG = deltas.previousGuesses;
          finalCPF = deltas.previousFeedback;
          finalCC = deltas.confirmedCorrect;
          finalCPK = deltas.perWordUsedKeys;
        }
        previousGuessesRef.current = finalCPG;
        previousFeedbackRef.current = finalCPF;
        confirmedCorrectRef.current = finalCC;
        setGuesses(guessesRef.current);
        setPreviousGuesses(finalCPG);
        setPreviousFeedback(finalCPF);
        setPerWordUsedKeys(finalCPK);
        setConfirmedCorrect(finalCC);

        setActiveWordIdSafe(null);
        // Optimistic updates above are sufficient — skip redundant syncBoardFromServer
        // which fires 4 network requests and causes noticeable lag after submission.
        // The realtime channel will handle any server-side corrections if needed.

        // …except when this guess finished the board: pull the authoritative
        // status so the Game Over overlay appears immediately instead of only
        // on the next visit to the game.
        const stillUnsolved = wordsRef.current.filter(
          w => !w.is_solved && !allSolvedIds.includes(w.id!),
        );
        if (stillUnsolved.length === 0) {
          setTimeout(() => {
            guessState.syncBoardFromServer('self_game_over', {
              setGame, setWords, updateSolvedCells, setActiveWordIdSafe,
            });
          }, 2600);
        }



        if (currentIsMultiplayer) {
          const upNext = nextPlayer(currentAccepted, currentUserId);
          if (upNext) setGame(prev => prev ? { ...prev, current_turn_user_id: upNext.user_id } : prev);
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
      // Evil mode: show red negative points floating off each wrong (grey) letter
      if ((result.penalty_points || 0) > 0) {
        fbArray.forEach((fb, idx) => {
          if (fb !== 'absent') return;
          const row = activeCells[idx].row;
          const col = activeCells[idx].col;
          if (solvedCells.has(`${row}-${col}`)) return;
          const basePoints = getScrabbleLetterValue(guessWord[idx]);
          if (basePoints <= 0) return;
          greenAnims.push({ row, col, basePoints, multiplier: 1, startDelay: animCumulativeDelay, negative: true });
          animCumulativeDelay += 0.45;
        });
      }
      if (greenAnims.length > 0) {
        setScoreAnims(greenAnims);
        setTimeout(() => setScoreAnims([]), (animCumulativeDelay + 1) * 1000);
      }

      // Build keyboard + confirmed state for this guess using centralized merge
      const existingKeys = perWordUsedKeys.get(currentActiveId) || new Map<string, FeedbackStatus>();
      const newUsedKeys = new Map(existingKeys);
      const wordConfirmed = new Map(confirmedCorrectRef.current.get(currentActiveId) || new Map<number, string>());
      fbArray.forEach((fb, idx) => {
        const letter = guessWord[idx];
        newUsedKeys.set(letter, mergeKeyboardFeedback(newUsedKeys.get(letter), fb));
        if (fb === 'correct') wordConfirmed.set(idx, letter);
      });

      // ── Update refs IMPERATIVELY first so applyCrossoverUpdates gets fresh data ──
      const nextPrevGuesses = new Map(previousGuessesRef.current);
      nextPrevGuesses.set(currentActiveId, finalGuess);
      previousGuessesRef.current = nextPrevGuesses;

      const nextPrevFeedback = new Map(previousFeedbackRef.current);
      nextPrevFeedback.set(currentActiveId, feedback);
      previousFeedbackRef.current = nextPrevFeedback;

      const nextConfirmed = new Map(confirmedCorrectRef.current);
      nextConfirmed.set(currentActiveId, wordConfirmed);
      confirmedCorrectRef.current = nextConfirmed;

      // Apply crossover updates from server using centralized engine
      const crossoverUpdates = result.crossover_updates || [];
      let finalPrevGuesses = nextPrevGuesses;
      let finalPrevFeedback = nextPrevFeedback;
      let finalConfirmed = nextConfirmed;
      let finalPerWordKeys = new Map(perWordUsedKeys);
      finalPerWordKeys.set(currentActiveId, newUsedKeys);

      if (crossoverUpdates.length > 0) {
        const deltas = applyCrossoverUpdates(
          crossoverUpdates, wordsRef.current,
          nextPrevGuesses, nextPrevFeedback,
          nextConfirmed, finalPerWordKeys,
        );
        finalPrevGuesses = deltas.previousGuesses;
        finalPrevFeedback = deltas.previousFeedback;
        finalConfirmed = deltas.confirmedCorrect;
        finalPerWordKeys = deltas.perWordUsedKeys;
      }

      // ── Now set state all at once with the final merged values ──
      previousGuessesRef.current = finalPrevGuesses;
      previousFeedbackRef.current = finalPrevFeedback;
      confirmedCorrectRef.current = finalConfirmed;
      setPreviousGuesses(finalPrevGuesses);
      setPreviousFeedback(finalPrevFeedback);
      setConfirmedCorrect(finalConfirmed);
      setPerWordUsedKeys(finalPerWordKeys);
      setLetterFeedback(prev => { const next = new Map(prev); next.set(currentActiveId, feedback); return next; });

      // Handle chain-solved words from crossover completions
      let chainBonusPoints = 0;
      if (result.chain_solved && result.chain_solved.length > 0) {
        for (const cs of result.chain_solved) {
          // Keep wordsRef synchronously current so re-selecting a word sees the solve immediately
          wordsRef.current = wordsRef.current.map(w => w.id === cs.word_id ? { ...w, is_solved: true, solved_by_user_id: currentUserId, word: cs.word } : w);
          setWords(prev => {
            const updated = prev.map(w => w.id === cs.word_id ? { ...w, is_solved: true, solved_by_user_id: currentUserId, word: cs.word } : w);
            updateSolvedCells(updated);
            return updated;
          });
        }
        chainBonusPoints = result.chain_solved.reduce((sum: number, cs: any) => sum + cs.points, 0);
        // chain bonus points handled via score animation
      }

      const greenPts = result.green_letter_points || 0;
      const penaltyPts = result.penalty_points || 0; // evil mode: wrong letters cost points
      const totalIncorrectPoints = greenPts + chainBonusPoints - penaltyPts;
      if (totalIncorrectPoints !== 0) {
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
      // green letter points handled via score animation

      setAllGuessHistory(prev => {
        const next = new Map(prev);
        const arr = [...(next.get(currentActiveId) || [])];
        arr.push({ guess: guessWord, feedback: fbArray as string[], userId: currentUserId, crossoverFeedback: result.crossover_updates || null });
        next.set(currentActiveId, arr);
        allGuessHistoryRef.current = next;
        return next;
      });

      const enrichedIncorrectFb = enrichBannerFeedbackWithPurple(feedback, currentActiveId, result.crossover_updates || [], wordsRef.current);
      setLastGuess({ word: guessWord, points: totalIncorrectPoints, feedback: enrichedIncorrectFb });
      // Clear the draft buffer synchronously so re-selecting the word shows the submitted result, not the stale draft
      const clearedGuesses = new Map(guessesRef.current); clearedGuesses.delete(currentActiveId);
      guessesRef.current = clearedGuesses;
      setGuesses(clearedGuesses);
      setActiveWordIdSafe(null);
      // Safety-net reconcile for devices whose realtime socket was suspended (Android/iOS PWAs)
      setTimeout(() => guessState.syncBoardFromServer('post_guess', {
        setGame, setWords, updateSolvedCells, setActiveWordIdSafe,
      }), 1500);

      if (currentIsMultiplayer) {
        const upNext = nextPlayer(currentAccepted, currentUserId);
        if (upNext) setGame(prev => prev ? { ...prev, current_turn_user_id: upNext.user_id } : prev);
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

  const sortedParticipants = useMemo(() => {
    if (!game) return [];
    return [...game.game_participants].sort((a, b) => {
      if (a.user_id === userId) return -1;
      if (b.user_id === userId) return 1;
      return 0;
    });
  }, [game?.game_participants, userId]);

  const participantProfiles = useMemo(() => {
    if (!game) return {};
    return Object.fromEntries(
      game.game_participants.map(p => [p.user_id, { displayName: p.profiles.display_name, avatarUrl: p.profiles.avatar_url }])
    );
  }, [game?.game_participants]);

  const handleProfileClick = useCallback((id: string) => navigate(`/profile/${id}`), [navigate]);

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
        <p className="text-lg font-medium text-foreground text-center">
          {game.game_participants.filter(p => p.status === 'pending').length > 1
            ? 'Waiting for the other players to accept the invite...'
            : 'Waiting for your opponent to accept the invite...'}
        </p>
        <Button variant="outline" onClick={() => navigate('/dashboard')}>Back to Dashboard</Button>
      </div>
    );
  }

  const isGameOver = game.status === 'resigned' || game.status === 'completed';

  const handleResigned = (gameContinues: boolean) => {
    if (gameContinues) {
      // Group game: you left, others keep playing — leave the board
      navigate('/dashboard', { replace: true });
      return;
    }
    setWords(prev => {
      const revealed = prev.map(w => ({ ...w, is_solved: true }));
      updateSolvedCells(revealed);
      return revealed;
    });
    setGame(prev => prev ? { ...prev, status: 'resigned' } : prev);
    setActiveWordIdSafe(null);
  };

  const tilesLeft = wordCells.size - solvedCells.size;

  return (
    <div className="h-[100dvh] bg-background overflow-x-hidden flex flex-col">
      <div className="w-full max-w-4xl mx-auto px-1 sm:px-2 flex flex-col flex-1 min-h-0">
        {/* Header */}
        <div className="pb-1.5 mb-1 sm:mb-2 border-b border-gray-800 bg-header-bg -mx-1 sm:-mx-2 px-1 sm:px-2 pt-1.5 sm:pt-2">
          <div className="flex items-center gap-1.5 sm:gap-2 mb-1.5 sm:mb-2 pt-0.5 sm:pt-1">
            <Button variant="ghost" size="icon" aria-label="Back to dashboard" onClick={() => navigate('/dashboard')} className="text-white hover:text-white/80 h-8 w-8 flex-shrink-0">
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
              activePlayerCount={acceptedParticipants.filter(p => !p.resigned).length}
              hasResigned={!!acceptedParticipants.find(p => p.user_id === userId)?.resigned}
              activeWordId={activeWordId}
              guessHistory={allGuessHistory}
              profiles={participantProfiles}
              channelRef={channelRef}
              onShowWhatsNew={reshowWhatsNew}
            />
          </div>

          {/* Player Cards */}
          {isMultiplayer && acceptedParticipants.length > 2 ? (
            <PlayerCardsCompact
              participants={[...acceptedParticipants].sort((a, b) => (a.turn_order ?? 0) - (b.turn_order ?? 0))}
              isGameOver={isGameOver}
              currentTurnUserId={game?.current_turn_user_id ?? null}
              gameId={gameId!}
              userId={userId}
              gameUpdatedAt={game?.updated_at ?? game?.created_at}
              profiles={participantProfiles}
              onProfileClick={handleProfileClick}
            />
          ) : isMultiplayer && sortedParticipants.length > 1 ? (
            <PlayerCardsWithNotch
              sortedParticipants={sortedParticipants}
              isGameOver={isGameOver}
              currentTurnUserId={game?.current_turn_user_id ?? null}
              isMultiplayer={isMultiplayer}
              gameId={gameId!}
              userId={userId}
              gameUpdatedAt={game.updated_at ?? game.created_at}
              profiles={participantProfiles}
              onProfileClick={handleProfileClick}
            />
          ) : (
            <div className="grid grid-cols-1">
              {sortedParticipants.map((participant) => (
                <SinglePlayerCard
                  key={participant.user_id}
                  participant={participant}
                  isTurn={isMultiplayer && game?.current_turn_user_id === participant.user_id}
                  onClick={handleProfileClick}
                />
              ))}
            </div>
          )}
        </div>

        {game.theme_id && (
          themeBoardBannerUrl ? (
            <div className="relative w-full pb-0.5" aria-label={`Themed game: ${themeTitle || 'Themed game'}`}>
              <img src={themeBoardBannerUrl} alt={themeTitle ? `${themeTitle} game banner` : 'Themed game banner'} className="block h-auto w-full" />
              <div className="absolute inset-y-0 left-0 flex max-w-full items-center gap-1 bg-black/55 px-2 backdrop-blur-[1px]">
                <Sparkles className="h-3 w-3 shrink-0 text-white/90" aria-hidden="true" />
                <span className="shrink-0 text-[10px] font-semibold tracking-wide text-white/90">Theme: {themeTitle || 'Themed game'}</span>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-1.5 pb-0.5 text-[11px] font-semibold leading-tight" aria-label={`Themed game: ${themeTitle || 'Themed game'}`}>
              <div className="flex min-w-0 flex-1 items-center gap-1.5 border-l-2 border-primary bg-primary/10 px-2 py-1 text-foreground">
                <Sparkles className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                <span className="shrink-0 text-primary">Theme:</span>
                <span className="min-w-0 break-words">{themeTitle || 'Themed game'}</span>
              </div>
            </div>
          )
        )}

        {/* Debug answer banner */}
        {isDebug && activeWordId && debugAnswers[activeWordId] && (
          <div className="bg-yellow-500/20 border border-yellow-500/50 rounded px-3 py-1 text-center text-yellow-300 text-xs font-mono tracking-widest">
            🐛 Answer: <span className="font-bold">{debugAnswers[activeWordId]}</span>
          </div>
        )}

        {/* Top spacer */}
        {!isGameOver && <div className="flex-[1] min-h-1.5 sm:min-h-4" />}

        {/* Game Board */}
        <div className="flex justify-center w-full px-px sm:px-0 relative overflow-visible" style={{ zIndex: 1, contain: isZoomed ? 'paint' : undefined }}>
          <div
            className="w-full max-w-2xl"
            style={(() => {
              if (!isZoomed || !activeWordId) return { transition: 'transform 0.35s ease-out' };
              const aw = words.find(w => w.id === activeWordId);
              if (!aw) return {};

              const gridSize = 15;
              const wordLen = getWordLen(aw);
              const isVert = aw.direction === 'vertical';
              const fallbackBounds = {
                left: aw.start_col / gridSize,
                top: aw.start_row / gridSize,
                width: (isVert ? 1 : wordLen) / gridSize,
                height: (isVert ? wordLen : 1) / gridSize,
              };
              const targetBounds = zoomTargetBounds?.wordId === activeWordId ? zoomTargetBounds : fallbackBounds;
              const targetWidth = Math.max(targetBounds.width, 1 / gridSize);
              const targetHeight = Math.max(targetBounds.height, 1 / gridSize);
              const targetCx = targetBounds.left + targetWidth / 2;
              const targetCy = targetBounds.top + targetHeight / 2;
              const maxFill = wordLen <= 4 ? 0.65 : 0.96;
              const scale = Math.min(maxFill / targetWidth, maxFill / targetHeight);
              const tx = (0.5 - targetCx) * 100;
              const ty = (0.5 - targetCy) * 100;

              return {
                transform: `scale(${scale}) translate(${tx}%, ${ty}%)`,
                transition: 'transform 0.35s ease-out',
                transformOrigin: '50% 50%',
              };
            })()}
          >
            <WordSearchGrid
              board={board}
              solvedCells={solvedCells}
              onCellClick={handleCellClick}
              wordCells={wordCells}
              activeWordId={activeWordId}
              activeWordPrefilledGuess={activeWordPrefilledGuess}
              words={words}
              guesses={guesses}
              letterFeedback={letterFeedback}
              previousGuesses={previousGuesses}
              previousFeedback={previousFeedback}
              lastPlayedWordId={lastPlayedWordId}
              scoreAnims={scoreAnims}
              wordScoreAnim={wordScoreAnim}
              showHistory={showGuessHistory}
              onToggleHistory={handleToggleHistory}
              guessHistory={allGuessHistory}
               profiles={participantProfiles}
              isZoomed={isZoomed}
              onZoomTargetChange={setZoomTargetBounds}
              showDefinition={showDefinition}
              definition={definition}
              definitionLoading={definitionLoading}
              onToggleDefinition={handleToggleDefinition}
            />
          </div>
          {isGameOver && dismissedGameOverId !== gameId && (
            <GameOverOverlay
              onDismiss={() => setDismissedGameOverId(gameId ?? null)}
              isMultiplayer={isMultiplayer}
              userId={userId}
              participants={game.game_participants}
              gameStatus={game.status}
              opponentId={game.game_participants.find(p => p.user_id !== userId)?.user_id}
              startedAt={game.created_at}
              endedAt={game.updated_at}
              gameId={gameId}
              onReaction={async (emoji) => {
                console.log('[Emoji] GameOver reaction:', emoji);
                const { error } = await supabase.from('emoji_reactions').insert({ game_id: gameId!, sender_id: userId!, emoji });
                if (error) console.error('[Emoji] DB insert error:', error);
                channelRef.current?.send({ type: 'broadcast', event: 'emoji_reaction', payload: { user_id: userId, emoji } });
              }}
            />
          )}
          <MultiplierFlash multiplier={multiplierFlash} onComplete={clearMultiplierFlash} />
        </div>

        <GazumpedOverlay
          visible={showGazumped}
          onReaction={async (emoji) => {
            console.log('[Emoji] Sending reaction:', emoji, 'channel alive:', !!channelRef.current);
            const { error } = await supabase.from('emoji_reactions').insert({ game_id: gameId!, sender_id: userId!, emoji });
            if (error) console.error('[Emoji] DB insert error:', error);
            else console.log('[Emoji] DB insert success');
            channelRef.current?.send({ type: 'broadcast', event: 'emoji_reaction', payload: { user_id: userId, emoji } });
            console.log('[Emoji] Broadcast sent');
            setShowGazumped(false);
          }}
          onDismiss={() => setShowGazumped(false)}
        />
        {/* Spectator overlay: same style, different message, no reaction bar */}
        <GazumpedOverlay
          visible={!!gazumpedNotice}
          notice={gazumpedNotice}
          onDismiss={() => setGazumpedNotice(null)}
        />
        <EmojiRain emoji={emojiRainEmoji} onComplete={clearEmojiRain} />

        {/* What's New overlay — shown once per version on in-progress games */}
        {showWhatsNew && !isGameOver && <WhatsNewOverlay onDismiss={dismissWhatsNew} />}

        {/* Toolbar between grid and keyboard */}
        {!isGameOver && (
          <div className="py-1.5 relative z-0">
            <GameToolbar
              activeWordId={activeWordId}
              words={words}
              guesses={guesses}
              guessHistory={allGuessHistory}
              profiles={participantProfiles}
              showHistory={showGuessHistory}
              onToggleHistory={handleToggleHistory}
              showDefinition={showDefinition}
              onToggleDefinition={handleToggleDefinition}
              isZoomed={isZoomed}
              onToggleZoom={() => setIsZoomed(prev => !prev)}
              dictionary={dictionary}
              board={board}
              solvedCells={solvedCells}
              confirmedCorrect={confirmedCorrect}
              evilMode={!!game.evil_mode}
            />
          </div>
        )}

        {/* Spacer above keyboard */}
        {!isGameOver && <div className="flex-[1] min-h-1.5 sm:min-h-4" />}

        {!isGameOver && (
          <div className="relative flex justify-center min-h-[10rem]">
            {isMultiplayer && !isMyTurn && (
              <div className="absolute -top-8 left-0 right-0 flex justify-center pointer-events-none"><span className="bg-black/60 text-primary text-sm font-medium px-3 py-1 rounded-md">{(() => {
                const turnPlayer = acceptedParticipants.find(p => p.user_id === game?.current_turn_user_id);
                return turnPlayer && acceptedParticipants.length > 2
                  ? `Waiting for ${turnPlayer.profiles.display_name}'s turn...`
                  : "Waiting for opponent's turn...";
              })()}</span></div>
            )}
            <Keyboard
              onKeyPress={handleKeyPress}
              onBackspace={handleBackspace}
              onEnter={handleEnter}
              usedKeys={usedKeys}
              exhaustedKeys={exhaustedLetters}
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
