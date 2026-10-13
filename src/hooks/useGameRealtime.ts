/**
 * Manages the Supabase Realtime channel lifecycle for the game:
 * - game_guesses INSERT handler (opponent guess processing, gazumped detection)
 * - game_words UPDATE handler (word solved events)
 * - games UPDATE handler (turn/status changes)
 * - Broadcast handlers (turn_taken, emoji_reaction, pass_turn)
 * - Visibility/foreground refetch and push notification sync
 * - Auto-reconnect with exponential backoff
 *
 * @module hooks/useGameRealtime
 */
import { useEffect, useRef } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { getCellsForWord } from '@/lib/wordSearchGenerator';
import type { GameData, GameWord } from '@/types/game';
import { getWordLen, wordOrLen } from '@/types/game';
import { enrichBannerFeedbackWithPurple, mergeKeyboardFeedback, applyCrossoverUpdates } from '@/lib/feedbackEngine';
import type { FeedbackStatus } from '@/lib/feedbackEngine';
import { onNativeMessage } from '@/lib/nativeBridge';
import type { useGameGuessState } from './useGameGuessState';
import type { useGameLoader } from './useGameLoader';


export interface UseGameRealtimeParams {
  gameId: string | undefined;
  loader: ReturnType<typeof useGameLoader>;
  guessState: ReturnType<typeof useGameGuessState>;
  /** Callback to trigger the "gazumped" overlay when opponent steals a near-miss word */
  onGazumped: (solverName?: string) => void;
  /** Callback for other players: passive "X was gazumped by Z" notice (no reaction bar) */
  onGazumpedNotice?: (info: { victimName: string; solverName: string }) => void;
  /** Callback to trigger emoji rain animation */
  onEmojiRain: (emoji: string) => void;
  /** Callback invoked after channel reconnects (used to check unseen emoji reactions) */
  onReconnected?: () => void;
  /** Shared dedup set for gazumped word IDs — prevents duplicate triggers across realtime + catch-up */
  gazumpedWordIdsRef: React.MutableRefObject<Set<string>>;
}

export function useGameRealtime(params: UseGameRealtimeParams) {
  const { gameId, gazumpedWordIdsRef } = params;
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  /** Stores the gazumped delay timer so it can be cleared on unmount */
  const gazumpTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Dedup set to prevent emoji rain playing twice (broadcast + DB insert can both fire) */
  const seenEmojiIds = useRef<Set<string>>(new Set());

  // Keep callback refs current to avoid stale closures in channel listeners
  const onGazumpedRef = useRef(params.onGazumped);
  onGazumpedRef.current = params.onGazumped;
  const onGazumpedNoticeRef = useRef(params.onGazumpedNotice);
  onGazumpedNoticeRef.current = params.onGazumpedNotice;
  const onEmojiRainRef = useRef(params.onEmojiRain);
  onEmojiRainRef.current = params.onEmojiRain;
  const onReconnectedRef = useRef(params.onReconnected);
  onReconnectedRef.current = params.onReconnected;

  // ─── Stable proxies over the per-render loader/guessState objects ───
  // These objects are recreated on every render. Depending on them directly
  // would tear down and re-create the realtime channel on every keystroke,
  // so we read them through refs instead and keep the effect keyed on gameId.
  const loaderRef = useRef(params.loader);
  loaderRef.current = params.loader;
  const guessStateRef = useRef(params.guessState);
  guessStateRef.current = params.guessState;

  const guessState = useRef(
    new Proxy({} as ReturnType<typeof useGameGuessState>, {
      get: (_t, prop) => (guessStateRef.current as any)[prop],
    }),
  ).current;

  const setGame: ReturnType<typeof useGameLoader>['setGame'] = useRef(
    ((v: any) => loaderRef.current.setGame(v)) as any,
  ).current;
  const setWords: ReturnType<typeof useGameLoader>['setWords'] = useRef(
    ((v: any) => loaderRef.current.setWords(v)) as any,
  ).current;
  const updateSolvedCells = useRef((w: GameWord[]) => loaderRef.current.updateSolvedCells(w)).current;
  const setActiveWordIdSafe = useRef((id: string | null) => loaderRef.current.setActiveWordIdSafe(id)).current;

  // Create sync callbacks object for syncBoardFromServer
  const syncCallbacks = useRef({
    setGame,
    setWords: (w: GameWord[]) => setWords(w),
    updateSolvedCells,
    setActiveWordIdSafe,
  });


  /** Exposed by the realtime effect so the visibility effect can force a fresh socket on resume (iOS PWA zombie-socket fix). */
  const forceResubscribeRef = useRef<(() => void) | null>(null);
  /** Timestamp of the last visibility-driven resync, used to debounce visibilitychange + pageshow firing together. */
  const lastResyncAtRef = useRef<number>(0);

  // ─── Realtime subscription with auto-reconnect ───
  useEffect(() => {
    if (!gameId) return;
    let isActive = true;
    let reconnectTimeout: ReturnType<typeof setTimeout>;
    let currentChannel: ReturnType<typeof supabase.channel> | null = null;
    let intentionalRemoval = false;
    let backoff = 5000;

    let generation = 0;
    const createChannel = async () => {
      if (!isActive) return;
      clearTimeout(reconnectTimeout);
      const myGen = ++generation;
      if (currentChannel) {
        intentionalRemoval = true;
        const old = currentChannel;
        currentChannel = null;
        channelRef.current = null;
        // removeChannel is async — wait so we never re-join a topic that is still closing
        try { await supabase.removeChannel(old); } catch { /* ignore */ }
      }
      // A newer createChannel call (or unmount) superseded us while awaiting
      if (!isActive || myGen !== generation) return;

      const channel = supabase
        .channel(`game-${gameId}`)
        // ─── Live guess INSERT ───
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'game_guesses', filter: `game_id=eq.${gameId}` },
          (payload) => {
            console.log('[RT] game_guesses INSERT received');
            const g = payload.new as { word_id: string; guess: string; feedback: any; is_correct: boolean; user_id: string; crossover_feedback?: any };

            // ─── Early dedup guard: skip replayed realtime events for opponent guesses ───
            if (g.user_id !== guessState.userIdRef.current) {
              const existingHistory = guessState.allGuessHistoryRef.current.get(g.word_id) || [];
              const isReplayedEvent = existingHistory.some(
                e => e.guess.toUpperCase() === g.guess.toUpperCase() && e.userId === g.user_id
              );
              if (isReplayedEvent) return; // Entire handler skipped for duplicate events
            }

            // Append to history for opponent guesses (dedup already handled above)
            if (g.user_id !== guessState.userIdRef.current) {
              const updatedHistory = new Map(guessState.allGuessHistoryRef.current);
              const existingArr = updatedHistory.get(g.word_id) || [];
              const arr = [...existingArr];
              arr.push({ guess: g.guess, feedback: g.feedback as string[], userId: g.user_id, crossoverFeedback: g.crossover_feedback as import('@/types/game').CrossoverFeedbackEntry[] | null });
              updatedHistory.set(g.word_id, arr);
              guessState.allGuessHistoryRef.current = updatedHistory;
              guessState.setAllGuessHistory(updatedHistory);
            }

            // Update lastGuess banner for opponent
            if (g.user_id !== guessState.userIdRef.current) {
              const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
              const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
              fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
              const realtimeCfBanner = (payload.new as any).crossover_feedback as Array<{ word_id: string; index: number; letter: string; feedback: string }> | null;
              const enrichedFb = enrichBannerFeedbackWithPurple(fbMap, g.word_id, realtimeCfBanner, guessState.wordsRef.current);
              const opponentName = guessState.gameRef.current?.game_participants.find(p => p.user_id === g.user_id)?.profiles.display_name || 'Opponent';

              if (g.is_correct) {
                const wordObj = guessState.wordsRef.current.find(w => w.id === g.word_id);
                guessState.setLastGuess({ word: g.guess.toUpperCase(), points: wordObj?.points, feedback: enrichedFb, playerName: opponentName });

                // ─── Gazumped detection: near-miss check ───
                const gazumpWordObj = guessState.wordsRef.current.find(w => w.id === g.word_id);
                const wordHistory = guessState.allGuessHistoryRef.current.get(g.word_id) || [];
                const gazumpWordLength =
                  (gazumpWordObj ? getWordLen(gazumpWordObj) : 0) ||
                  (Array.isArray(wordHistory[0]?.feedback) ? wordHistory[0].feedback.length : 0) ||
                  g.guess.length;

                if (gazumpWordLength > 2) {
                  const myGuesses = wordHistory.filter(e => e.userId === guessState.userIdRef.current);
                  const hadNearMiss = myGuesses.some(entry => {
                    const fb = Array.isArray(entry.feedback) ? entry.feedback : [];
                    if (fb.length !== gazumpWordLength) return false;
                    const correctCount = fb.filter(f => f === 'correct').length;
                    if (correctCount === gazumpWordLength - 1) return true;
                    const allLettersInWord = fb.every(f => f === 'correct' || f === 'present' || f === 'purple');
                    return allLettersInWord && correctCount < gazumpWordLength;
                  });
                  const remainingUnsolved = guessState.wordsRef.current.filter(w => !w.is_solved && w.id !== g.word_id);
                  const isGameEnding = remainingUnsolved.length === 0;

                  if (hadNearMiss && !isGameEnding && !gazumpedWordIdsRef.current.has(g.word_id)) {
                    gazumpedWordIdsRef.current.add(g.word_id);
                    gazumpTimerRef.current = setTimeout(() => onGazumpedRef.current(opponentName), 300);
                  }
                }
              } else {
                guessState.setLastGuess({ word: g.guess.toUpperCase(), feedback: enrichedFb, playerName: opponentName });
              }
              // Points are stamped on the row right after insert — fetch them for the banner
              const rowId = (payload.new as { id?: string }).id;
              if (rowId) {
                const word = g.guess.toUpperCase();
                supabase.from('game_guesses').select('points_awarded').eq('id', rowId).maybeSingle()
                  .then(({ data }) => {
                    const pts = (data as { points_awarded: number | null } | null)?.points_awarded;
                    if (pts == null) return;
                    guessState.setLastGuess(prev => (prev && prev.word === word && prev.playerName === opponentName) ? { ...prev, points: pts } : prev);
                  });
              }
            }

            // Apply opponent's incorrect guess to board overlays
            if (!g.is_correct && g.user_id !== guessState.userIdRef.current) {
              const fbArray = g.feedback as Array<'correct' | 'present' | 'absent'>;
              const fbMap = new Map<number, 'correct' | 'present' | 'absent'>();
              fbArray.forEach((fb, idx) => fbMap.set(idx, fb));
              guessState.setPreviousGuesses(prev => { const next = new Map(prev); next.set(g.word_id, g.guess); guessState.previousGuessesRef.current = next; return next; });
              guessState.setPreviousFeedback(prev => { const next = new Map(prev); next.set(g.word_id, fbMap); guessState.previousFeedbackRef.current = next; return next; });
              const guessUpper = g.guess.toUpperCase();
              guessState.setPerWordUsedKeys(prev => {
                const next = new Map(prev);
                const usedKeysForWord = new Map(next.get(g.word_id) || new Map<string, FeedbackStatus>());
                fbArray.forEach((fb, idx) => {
                  const letter = guessUpper[idx];
                  if (!letter) return;
                  usedKeysForWord.set(letter, mergeKeyboardFeedback(usedKeysForWord.get(letter), fb));
                });
                next.set(g.word_id, usedKeysForWord);
                return next;
              });
              guessState.setConfirmedCorrect(prev => {
                const next = new Map(prev);
                const existing = next.get(g.word_id) || new Map<number, string>();
                const copy = new Map(existing);
                fbArray.forEach((fb, idx) => { if (fb === 'correct') copy.set(idx, guessUpper[idx]); });
                next.set(g.word_id, copy);
                guessState.confirmedCorrectRef.current = next;
                return next;
              });
            }

            // Update crossover cells in OTHER words when opponent guesses
            if (g.user_id !== guessState.userIdRef.current) {
              const guessedWord = guessState.wordsRef.current.find(w => w.id === g.word_id);
              if (guessedWord) {
                const guessedCells = getCellsForWord(guessedWord.start_row, guessedWord.start_col, wordOrLen(guessedWord), guessedWord.direction);
                const guessUpper = g.guess.toUpperCase();
                const guessedCellMap = new Map<string, { guessIdx: number; letter: string }>();
                guessedCells.forEach((cell, idx) => {
                  guessedCellMap.set(`${cell.row}-${cell.col}`, { guessIdx: idx, letter: guessUpper[idx] || '' });
                });

                for (const otherWord of guessState.wordsRef.current) {
                  if (otherWord.id === g.word_id || otherWord.is_solved) continue;
                  const otherCells = getCellsForWord(otherWord.start_row, otherWord.start_col, wordOrLen(otherWord), otherWord.direction);
                  const overlaps: Array<{ otherIdx: number; letter: string }> = [];
                  otherCells.forEach((cell, idx) => {
                    const hit = guessedCellMap.get(`${cell.row}-${cell.col}`);
                    if (hit) overlaps.push({ otherIdx: idx, letter: hit.letter });
                  });
                  if (overlaps.length === 0) continue;

                  guessState.setGuesses(prev => {
                    const currentGuess = prev.get(otherWord.id);
                    if (!currentGuess) return prev;
                    const arr = currentGuess.split('');
                    overlaps.forEach(o => { if (o.otherIdx < arr.length) arr[o.otherIdx] = ' '; });
                    const next = new Map(prev);
                    next.set(otherWord.id, arr.join(''));
                    guessState.guessesRef.current = next;
                    return next;
                  });

                  guessState.setPreviousGuesses(prev => {
                    const next = new Map(prev);
                    const wLen = getWordLen(otherWord);
                    let existing = next.get(otherWord.id) || '';
                    if (existing.length < wLen) existing = existing.padEnd(wLen, ' ');
                    const arr = existing.split('');
                    overlaps.forEach(o => { arr[o.otherIdx] = o.letter; });
                    next.set(otherWord.id, arr.join(''));
                    guessState.previousGuessesRef.current = next;
                    return next;
                  });

                  guessState.setPreviousFeedback(prev => {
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
                    guessState.previousFeedbackRef.current = next;
                    return next;
                  });

                  guessState.setConfirmedCorrect(prev => {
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
                    guessState.confirmedCorrectRef.current = next;
                    return next;
                  });
                }
              }
            }

            // Re-derive all board state — only for opponent guesses.
            // The user's own guess is handled optimistically in handleEnter;
            // re-syncing here would overwrite that state with a network round-trip delay.
            if (g.user_id !== guessState.userIdRef.current) {
              guessState.syncBoardFromServer('opponent_crossover', syncCallbacks.current);

              // Apply crossover_feedback from realtime payload
              const realtimeCf = (payload.new as any).crossover_feedback as Array<{ word_id: string; index: number; letter: string; feedback: string }> | null;
              if (realtimeCf && Array.isArray(realtimeCf)) {
                for (const entry of realtimeCf) {
                  const targetWord = guessState.wordsRef.current.find(w => w.id === entry.word_id);
                  if (!targetWord || targetWord.is_solved) continue;
                  if (entry.feedback === 'correct') {
                    guessState.setConfirmedCorrect(prev => {
                      const next = new Map(prev);
                      const existing = next.get(entry.word_id) || new Map<number, string>();
                      const copy = new Map(existing);
                      copy.set(entry.index, entry.letter);
                      next.set(entry.word_id, copy);
                      guessState.confirmedCorrectRef.current = next;
                      return next;
                    });
                  }
                  guessState.setPreviousFeedback(prev => {
                    const next = new Map(prev);
                    const existing = next.get(entry.word_id) || new Map<number, 'correct' | 'present' | 'absent'>();
                    const fbCopy = new Map(existing);
                    if (fbCopy.get(entry.index) !== 'correct') {
                      fbCopy.set(entry.index, entry.feedback as 'correct' | 'present' | 'absent');
                    }
                    next.set(entry.word_id, fbCopy);
                    guessState.previousFeedbackRef.current = next;
                    return next;
                  });
                }
                guessState.setPerWordUsedKeys(prev => {
                  const next = new Map(prev);
                  for (const entry of realtimeCf) {
                    const targetWord = guessState.wordsRef.current.find(w => w.id === entry.word_id);
                    if (!targetWord || targetWord.is_solved) continue;
                    const letterUpper = entry.letter.toUpperCase();
                    const existing = next.get(entry.word_id) || new Map<string, FeedbackStatus>();
                    const copy = new Map(existing);
                    copy.set(letterUpper, mergeKeyboardFeedback(copy.get(letterUpper), entry.feedback as 'correct' | 'present' | 'absent'));
                    next.set(entry.word_id, copy);
                  }
                  return next;
                });
              }
            }
          })

        // ─── Word solved events ───
        .on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_words', filter: `game_id=eq.${gameId}` },
          (payload) => {
            console.log('[RT] game_words UPDATE received');
            const rawWord = payload.new as any;
            const updatedWord: GameWord = {
              ...rawWord,
              word_length: rawWord.word?.length ?? rawWord.word_length ?? 0,
              word: rawWord.is_solved ? rawWord.word : null,
            };
            setWords((prev: GameWord[]) => {
              const newWords = prev.map(w => w.id === updatedWord.id ? updatedWord : w);
              guessState.wordsRef.current = newWords;
              updateSolvedCells(newWords);
              if (newWords.every(w => w.is_solved)) {
                guessState.syncBoardFromServer('all_words_solved', syncCallbacks.current);
              }
              return newWords;
            });
            if (updatedWord.is_solved && updatedWord.solved_by_user_id && updatedWord.solved_by_user_id !== guessState.userIdRef.current) {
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
            const updated = payload.new as any;
            if (updated.status === 'resigned' || updated.status === 'completed') {
              guessState.syncBoardFromServer('game_over', syncCallbacks.current);
            } else if (updated.current_turn_user_id === guessState.userIdRef.current) {
              guessState.syncBoardFromServer('turn_to_me', syncCallbacks.current);
            }
          })

        // ─── Broadcast handlers (skip self-sent to prevent solver triggering own gazumped) ───
        .on('broadcast', { event: 'turn_taken' }, (payload) => {
          if (payload.payload?.user_id === guessState.userIdRef.current) return;
          console.log('[RT] Broadcast turn_taken received');
          guessState.syncBoardFromServer('broadcast_turn', syncCallbacks.current);
        })
        .on('broadcast', { event: 'emoji_reaction' }, (payload) => {
          const emoji = payload.payload?.emoji;
          const senderId = payload.payload?.user_id;
          console.log('[RT] Broadcast emoji_reaction received', { emoji, senderId, myId: guessState.userIdRef.current });
          if (emoji && senderId !== guessState.userIdRef.current) {
            const key = `${senderId}:${emoji}:${Date.now() >> 10}`; // ~1s dedup window
            if (!seenEmojiIds.current.has(key)) {
              seenEmojiIds.current.add(key);
              console.log('[RT] Triggering emoji rain from broadcast:', emoji);
              onEmojiRainRef.current(emoji);
            } else {
              console.log('[RT] Deduped broadcast emoji_reaction:', key);
            }
          }
        })
        // ─── Emoji reaction via dedicated table (reliable fallback for offline delivery) ───
        .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'emoji_reactions', filter: `game_id=eq.${gameId}` },
          (payload) => {
            const reaction = payload.new as { id: string; sender_id: string; emoji: string; game_id: string };
            console.log('[RT] postgres_changes emoji_reactions INSERT', { id: reaction.id, senderId: reaction.sender_id, emoji: reaction.emoji, gameId: reaction.game_id });
            if (reaction.game_id === gameId && reaction.sender_id !== guessState.userIdRef.current) {
              // Don't trigger emoji rain here — broadcast handler covers live delivery.
              // Just mark as seen so checkUnseenReactions won't replay it.
              seenEmojiIds.current.add(reaction.id);
              console.log('[RT] DB INSERT emoji_reaction — marking seen (no animation):', reaction.id);
              supabase.from('emoji_reactions').update({ seen: true }).eq('id', reaction.id).then(() => {});
            }
          })
        // ─── Gazumped notice: passive banner for players not involved in the near-miss ───
        .on('broadcast', { event: 'gazumped' }, (payload) => {
          const p = payload.payload as { victim_id?: string; victim_name?: string; solver_name?: string } | undefined;
          if (!p) return;
          if (p.victim_id === guessState.userIdRef.current) return; // victim sees the full overlay instead
          console.log('[RT] Broadcast gazumped notice received', p);
          onGazumpedNoticeRef.current?.({
            victimName: p.victim_name || 'A player',
            solverName: p.solver_name || 'an opponent',
          });
        })
        .on('broadcast', { event: 'pass_turn' }, (payload) => {
          if (payload.payload?.user_id === guessState.userIdRef.current) return;
          console.log('[RT] Broadcast pass_turn received');
          guessState.syncBoardFromServer('broadcast_pass', syncCallbacks.current);
        })

        .subscribe((status, err) => {
          if (status === 'SUBSCRIBED') {
            console.log('[RT] Game channel subscribed');
            backoff = 5000;
            guessState.syncBoardFromServer('subscribed', syncCallbacks.current);
            onReconnectedRef.current?.();
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            if (intentionalRemoval) { intentionalRemoval = false; return; }
            console.warn(`[RT] Game channel ${status}, reconnecting in ${backoff / 1000}s`, err || '');
            if (isActive) {
              reconnectTimeout = setTimeout(createChannel, backoff);
              backoff = Math.min(backoff * 2, 30000);
            }
          }
        });

      currentChannel = channel;
      channelRef.current = channel;
    };

    createChannel();
    forceResubscribeRef.current = () => {
      if (!isActive) return;
      console.log('[RT] Force re-subscribing channel (resume)');
      backoff = 5000;
      createChannel();
    };

    return () => {
      isActive = false;
      clearTimeout(reconnectTimeout);
      // Clear any pending gazumped delay timer to prevent orphaned state updates
      if (gazumpTimerRef.current) clearTimeout(gazumpTimerRef.current);
      if (currentChannel) {
        intentionalRemoval = true;
        supabase.removeChannel(currentChannel);
      }
      channelRef.current = null;
      forceResubscribeRef.current = null;
    };
    // Keyed on gameId only — all other dependencies are accessed through stable refs/proxies.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gameId]);

  // ─── Foreground refetch + force re-subscribe (fixes iOS PWA zombie sockets) ───
  useEffect(() => {
    if (!gameId) return;
    const RESYNC_DEBOUNCE_MS = 2000;
    const handleResume = (source: string) => {
      const now = Date.now();
      if (now - lastResyncAtRef.current < RESYNC_DEBOUNCE_MS) return;
      lastResyncAtRef.current = now;
      console.log(`[sync] Resume (${source}) — force re-subscribing channel and syncing`);
      // Force a fresh WebSocket — iOS PWAs frequently hold half-open zombie sockets
      // where no CLOSED event ever fires, so the normal reconnect path can't kick in.
      forceResubscribeRef.current?.();
      // syncBoardFromServer also runs on the SUBSCRIBED callback, but call it here too
      // in case the new channel takes a moment to subscribe — covers the data gap immediately.
      guessState.syncBoardFromServer('visibility', syncCallbacks.current);
    };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') handleResume('visibilitychange');
    };
    const onPageShow = () => handleResume('pageshow');
    // Android Chrome PWAs don't always fire visibilitychange on resume; focus/online cover it
    const onFocus = () => handleResume('focus');
    const onOnline = () => handleResume('online');
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    const onSwMessage = (event: MessageEvent) => {
      if (event.data?.type !== 'PUSH_RECEIVED') return;
      // Filter: ignore pushes targeted at other games (chat/turn pushes for other games shouldn't trigger our resync).
      // If url is missing, fall through and resync anyway (safe default).
      const url: string | undefined = event.data?.url;
      if (url && url.includes('/game/') && !url.includes(`/game/${gameId}`)) {
        return;
      }
      console.log('[sync] Push notification received in foreground — force re-subscribing channel and syncing');
      // Reuse the same debounce as the visibility resync to avoid double-fire when push + visibility coincide.
      const now = Date.now();
      if (now - lastResyncAtRef.current < RESYNC_DEBOUNCE_MS) {
        guessState.syncBoardFromServer('push_received_debounced', syncCallbacks.current);
        return;
      }
      lastResyncAtRef.current = now;
      // Force a fresh WebSocket — covers the "tab open, socket dead, push arrived" case (iOS PWA zombie socket while foregrounded).
      forceResubscribeRef.current?.();
      guessState.syncBoardFromServer('push_received', syncCallbacks.current);
    };
    navigator.serviceWorker?.addEventListener('message', onSwMessage);

    // Native shell (Expo WebView) has no service worker — it relays push events
    // through the native bridge instead.
    const offNative = onNativeMessage((msg) => {
      if (msg.type !== 'PUSH_RECEIVED' && msg.type !== 'NOTIFICATION_CLICKED' && msg.type !== 'APP_RESUMED') return;
      const msgGameId = (msg.gameId ?? msg.game_id) as string | undefined;
      if (msgGameId && msgGameId !== gameId) return;
      console.log('[sync] Native push/resume received — force re-subscribing channel and syncing');
      handleResume('native');
    });

    // Health check: a half-open socket never emits CLOSED, so the reconnect path
    // never fires and live events silently stop arriving. Poll the channel state
    // while the game is visible and rebuild it if it isn't joined.
    const healthInterval = setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const state = (channelRef.current as any)?.state;
      if (state && state !== 'joined') {
        console.warn('[sync] Channel not joined (state:', state, ') — rebuilding');
        forceResubscribeRef.current?.();
      }
      guessState.syncBoardFromServer('health_poll', syncCallbacks.current);
    }, 20000);

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
      navigator.serviceWorker?.removeEventListener('message', onSwMessage);
      offNative();
      clearInterval(healthInterval);
    };
  }, [gameId, guessState]);


  return { channelRef };
}
