import { useCallback, useEffect, useMemo, useState } from "react";
import { router } from "expo-router";
import * as Haptics from "expo-haptics";
import {
  Pressable,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  View,
  AppState,
} from "react-native";
import {
  deriveGuessState,
  generateBoard,
  getCellsForWord,
  type BoardCell,
  type GameData,
  type GameWord,
  type GuessRecord,
} from "@babblebattle/game-engine";
import { loadGame, submitGuess } from "../services/games";
import { supabase } from "../lib/supabase";
import { GameChat } from "../components/GameChat";
import {
  buildFeedbackCellMap,
  getCellLetter,
  getLatestGuess,
  getNextUnsolvedWord,
  getPremiumLabel,
  getPremiumSquare,
  getSolvedCellKeys,
  getWordCellKeys,
  mapGameWordsToBoardWords,
  type BoardWord,
  type FeedbackStatus,
} from "../lib/boardPresentation";

const seedWords = new Set([
  "BATTLE",
  "BOARD",
  "WORDS",
  "TILE",
  "SCORE",
  "GUESS",
  "CROSS",
  "LEVEL",
  "ROUND",
  "SMART",
  "CHAIN",
  "GREEN",
  "PHONE",
  "NATIVE",
  "REACT",
]);

interface BoardScreenProps {
  gameId?: string;
}

const keyboardRows = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM"];

export function BoardScreen({ gameId }: BoardScreenProps) {
  const preview = useMemo(
    () => generateBoard("mobile-preview", 15, seedWords, seedWords),
    [],
  );

  const [board, setBoard] = useState<BoardCell[][]>(preview.board);
  const [game, setGame] = useState<GameData | null>(null);
  const [words, setWords] = useState<BoardWord[]>(preview.words);
  const [gameWords, setGameWords] = useState<GameWord[]>([]);
  const [savedGuesses, setSavedGuesses] = useState<GuessRecord[]>([]);
  const [userId, setUserId] = useState("");
  const [activeWord, setActiveWord] = useState<BoardWord | null>(
    preview.words[0] ?? null,
  );
  const [guess, setGuess] = useState("");
  const [loading, setLoading] = useState(Boolean(gameId));
  const [message, setMessage] = useState("");

  const refreshGame = useCallback(async () => {
    if (!gameId) return;
    setLoading(true);
    setMessage("");
    try {
      const loaded = await loadGame(gameId);
      const mappedWords = mapGameWordsToBoardWords(loaded.words);
      setGame(loaded.game);
      setBoard(loaded.board);
      setWords(mappedWords);
      setGameWords(loaded.words);
      setSavedGuesses(loaded.guesses);
      setUserId(loaded.userId);
      setActiveWord(getNextUnsolvedWord(mappedWords));
    } catch (error: any) {
      setMessage(error.message ?? "Failed to load game.");
    } finally {
      setLoading(false);
    }
  }, [gameId]);

  useEffect(() => {
    refreshGame();
  }, [refreshGame]);

  useEffect(() => {
    if (!gameId) return;

    const channel = supabase
      .channel(`mobile-game-${gameId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "game_guesses",
          filter: `game_id=eq.${gameId}`,
        },
        () => refreshGame(),
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "game_words",
          filter: `game_id=eq.${gameId}`,
        },
        () => refreshGame(),
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "games",
          filter: `id=eq.${gameId}`,
        },
        () => refreshGame(),
      )
      .subscribe();

    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshGame();
    });

    return () => {
      appStateSubscription.remove();
      supabase.removeChannel(channel);
    };
  }, [gameId, refreshGame]);

  const activeCells = useMemo(() => {
    if (!activeWord) return new Set<string>();
    return getWordCellKeys(activeWord);
  }, [activeWord]);

  const derivedGuessState = useMemo(() => {
    if (!userId || gameWords.length === 0) return null;
    return deriveGuessState(savedGuesses, gameWords, userId);
  }, [gameWords, savedGuesses, userId]);

  const solvedCells = useMemo(() => getSolvedCellKeys(gameWords), [gameWords]);

  const feedbackCells = useMemo(
    () => buildFeedbackCellMap(
      gameWords,
      derivedGuessState?.previousFeedback ?? new Map<string, Map<number, FeedbackStatus>>(),
    ),
    [derivedGuessState?.previousFeedback, gameWords],
  );

  const latestGuess = useMemo(() => getLatestGuess(savedGuesses), [savedGuesses]);
  const activeWordId = activeWord?.id;
  const activeUsedKeys = useMemo(() => {
    if (!activeWordId) return new Map<string, FeedbackStatus>();
    return derivedGuessState?.perWordUsedKeys.get(activeWordId) ?? new Map<string, FeedbackStatus>();
  }, [activeWordId, derivedGuessState?.perWordUsedKeys]);
  const tilesLeft = useMemo(() => {
    const wordCells = new Set<string>();
    gameWords.forEach((word) => {
      getWordCellKeys({
        id: word.id,
        word: word.word ?? "".padEnd(word.word_length, " "),
        startRow: word.start_row,
        startCol: word.start_col,
        direction: word.direction as "horizontal" | "vertical",
        points: word.points,
      }).forEach((key) => wordCells.add(key));
    });
    return Math.max(0, wordCells.size - solvedCells.size);
  }, [gameWords, solvedCells]);
  const isWaiting = game?.status === "waiting";
  const isGameOver = game?.status === "completed" || game?.status === "resigned";
  const isMultiplayer = (game?.game_participants?.length ?? 0) > 1;
  const isMyTurn = !isMultiplayer || !game?.current_turn_user_id || game.current_turn_user_id === userId;

  const getDisplayLetter = (cell: BoardCell): string => {
    const key = `${cell.row}-${cell.col}`;
    const activeGameWord = activeWord?.id
      ? gameWords.find((word) => word.id === activeWord.id)
      : null;

    if (activeGameWord && activeCells.has(key)) {
      const activeCellsForWord = getCellsForWord(
        activeGameWord.start_row,
        activeGameWord.start_col,
        activeGameWord.word ?? activeGameWord.word_length,
        activeGameWord.direction,
      );
      const index = activeCellsForWord.findIndex(
        (wordCell) => wordCell.row === cell.row && wordCell.col === cell.col,
      );
      if (index >= 0) {
        const typed = guess[index];
        if (typed && typed !== " ") return typed;
        const previous = derivedGuessState?.previousGuesses.get(activeGameWord.id)?.[index];
        if (previous && previous !== " ") return previous;
      }
    }

    for (const word of gameWords) {
      const cells = getCellsForWord(
        word.start_row,
        word.start_col,
        word.word ?? word.word_length,
        word.direction,
      );
      const index = cells.findIndex(
        (wordCell) => wordCell.row === cell.row && wordCell.col === cell.col,
      );
      if (index === -1) continue;

      if (word.is_solved && word.word?.[index]) return word.word[index];
      const previous = derivedGuessState?.previousGuesses.get(word.id)?.[index];
      if (previous && previous !== " ") return previous;
    }

    return getCellLetter(cell);
  };

  const selectCell = (cell: BoardCell) => {
    const match = words.find((word) =>
      getCellsForWord(
        word.startRow,
        word.startCol,
        word.word,
        word.direction,
      ).some((wordCell) => wordCell.row === cell.row && wordCell.col === cell.col),
    );
    if (match) {
      Haptics.selectionAsync();
      setActiveWord(match);
      setGuess("");
    }
  };

  const appendLetter = (letter: string) => {
    if (!activeWord || guess.length >= activeWord.word.length) return;
    if (!isMyTurn || isGameOver || isWaiting) return;
    setGuess((current) => `${current}${letter}`);
  };

  const submitActiveGuess = async () => {
    if (!gameId || !activeWord?.id) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setMessage("This preview board is local only.");
      return;
    }
    if (!isMyTurn || isGameOver || isWaiting) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setMessage("Waiting for your opponent.");
      return;
    }
    const normalized = guess.trim().toUpperCase();
    if (normalized.length !== activeWord.word.length) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      setMessage(`Enter ${activeWord.word.length} letters.`);
      return;
    }

    setLoading(true);
    setMessage("");
    try {
      await submitGuess(gameId, activeWord.id, normalized);
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setGuess("");
      await refreshGame();
    } catch (error: any) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setMessage(error.message ?? "Guess failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.replace("/dashboard")} style={styles.homeButton}>
          <Text style={styles.homeText}>⌂</Text>
        </Pressable>
        <View style={styles.headerCenter}>
          {latestGuess ? (
            <View style={styles.lastGuessBanner}>
              <Text style={styles.lastGuessPrefix}>
                {latestGuess.user_id === userId ? "You played" : "Opponent played"}
              </Text>
              <View style={styles.lastGuessTiles}>
                {latestGuess.guess.toUpperCase().split("").map((letter, index) => (
                  <View
                    key={`${letter}-${index}`}
                    style={[
                      styles.lastGuessTile,
                      getFeedbackStyle((latestGuess.feedback[index] as FeedbackStatus | undefined)),
                    ]}
                  >
                    <Text style={styles.lastGuessTileText}>{letter}</Text>
                  </View>
                ))}
              </View>
            </View>
          ) : (
            <Text style={styles.title}>BabbleBattle</Text>
          )}
          <Text style={styles.subtitle}>
            {loading
              ? "Loading..."
              : isWaiting
                ? "Waiting for opponent to accept"
                : activeWord
                  ? `${activeWord.direction.toUpperCase()} • ${activeWord.word.length} letters • ${tilesLeft} tiles left`
                  : `${tilesLeft} tiles left`}
          </Text>
        </View>
        <Pressable onPress={() => router.replace("/dashboard")}>
          <Text style={styles.headerAction}>Games</Text>
        </Pressable>
      </View>
      {game?.game_participants?.length ? (
        <View style={styles.playerRow}>
          {game.game_participants.map((participant) => {
            const turn = game.current_turn_user_id === participant.user_id;
            return (
              <View
                key={participant.user_id}
                style={[
                  styles.playerCard,
                  turn && styles.playerCardActive,
                ]}
              >
                <View style={styles.avatar}>
                  <Text style={styles.avatarText}>
                    {participant.profiles.display_name.charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={styles.playerTextWrap}>
                  <Text style={styles.playerName} numberOfLines={1}>
                    {participant.profiles.display_name}
                  </Text>
                  <Text style={styles.playerScore}>{participant.score}</Text>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}
      {!isMyTurn && !isGameOver && !isWaiting ? (
        <View style={styles.turnNotice}>
          <Text style={styles.turnNoticeText}>Waiting for opponent's turn...</Text>
        </View>
      ) : null}

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.board}>
          {board.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.row}>
              {row.map((cell) => {
                const key = `${cell.row}-${cell.col}`;
                const isActive = activeCells.has(key);
                const premium = getPremiumSquare(cell.row, cell.col);
                const premiumLabel = getPremiumLabel(premium);
                const cellLetter = getDisplayLetter(cell);
                const feedback = feedbackCells.get(key);
                return (
                  <Pressable
                    key={key}
                    onPress={() => selectCell(cell)}
                    style={[
                      styles.cell,
                      getPremiumCellStyle(premium),
                      cell.isWordCell && styles.wordCell,
                      getFeedbackStyle(feedback),
                      solvedCells.has(key) && styles.solvedCell,
                      isActive && styles.activeCell,
                    ]}
                  >
                    {!cell.isWordCell && premiumLabel ? (
                      <Text style={styles.premiumBackgroundLabel}>
                        {premium === "center" ? "★" : premiumLabel}
                      </Text>
                    ) : null}
                    {cell.isWordCell && premiumLabel ? (
                      <Text style={styles.premiumTileLabel}>{premiumLabel}</Text>
                    ) : null}
                    <Text
                      style={[
                        styles.cellText,
                        (feedback || solvedCells.has(key)) && styles.validatedCellText,
                      ]}
                    >
                      {cellLetter}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>

        <View style={styles.guessPanel}>
          <Text style={styles.guessLabel}>Current guess</Text>
          <Text style={styles.guessText}>
            {activeWord
              ? guess.padEnd(activeWord.word.length, "_").split("").join(" ")
              : "_"}
          </Text>
          {derivedGuessState ? (
            <Text style={styles.guessMeta}>
              {isGameOver ? "Game over" : isWaiting ? "Waiting room" : isMyTurn ? "Your turn" : "Opponent's turn"} • {gameWords.filter((word) => word.is_solved).length}/{gameWords.length} solved
            </Text>
          ) : null}
          {latestGuess ? (
            <Text style={styles.lastGuess}>
              Last guess: {latestGuess.guess.toUpperCase()} {latestGuess.is_correct ? "✓" : ""}
            </Text>
          ) : null}
          {message ? <Text style={styles.message}>{message}</Text> : null}
        </View>

        <View style={styles.keyboard}>
          {keyboardRows.map((row) => (
            <View key={row} style={styles.keyboardRow}>
              {row.split("").map((letter) => (
                <Pressable
                  key={letter}
                  onPress={() => appendLetter(letter)}
                  style={[styles.key, getKeyFeedbackStyle(activeUsedKeys.get(letter))]}
                >
                  <Text style={[styles.keyText, activeUsedKeys.get(letter) && styles.validatedKeyText]}>{letter}</Text>
                  <Text style={[styles.keyPoints, activeUsedKeys.get(letter) && styles.validatedKeyText]}>{letterPoints[letter] ?? ""}</Text>
                </Pressable>
              ))}
            </View>
          ))}
          <View style={styles.keyboardRow}>
            <Pressable
              onPress={() => setGuess((current) => current.slice(0, -1))}
              style={[styles.commandKey, styles.key]}
            >
              <Text style={styles.keyText}>DEL</Text>
            </Pressable>
            <Pressable
              onPress={() => setGuess("")}
              style={[styles.commandKey, styles.key]}
            >
              <Text style={styles.keyText}>CLEAR</Text>
            </Pressable>
            <Pressable
              onPress={submitActiveGuess}
              disabled={!isMyTurn || isGameOver || isWaiting}
              style={[
                styles.commandKey,
                styles.submitKey,
                (!isMyTurn || isGameOver || isWaiting) && styles.disabledKey,
              ]}
            >
              <Text style={styles.commandKeyText}>ENTER</Text>
            </Pressable>
          </View>
        </View>
        {gameId ? <GameChat gameId={gameId} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function getFeedbackStyle(feedback: FeedbackStatus | undefined) {
  switch (feedback) {
    case "correct":
      return styles.correctCell;
    case "present":
      return styles.presentCell;
    case "purple":
      return styles.purpleCell;
    case "absent":
      return styles.absentCell;
    default:
      return null;
  }
}

function getKeyFeedbackStyle(feedback: FeedbackStatus | undefined) {
  switch (feedback) {
    case "correct":
      return styles.keyCorrect;
    case "present":
      return styles.keyPresent;
    case "purple":
      return styles.keyPurple;
    case "absent":
      return styles.keyAbsent;
    default:
      return null;
  }
}

function getPremiumCellStyle(square: ReturnType<typeof getPremiumSquare>) {
  switch (square) {
    case "triple-word":
    case "triple-letter":
      return styles.bluePremiumCell;
    case "double-word":
    case "double-letter":
    case "center":
      return styles.rosePremiumCell;
    default:
      return null;
  }
}

const letterPoints: Record<string, number> = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8,
  K: 5, L: 1, M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1,
  U: 1, V: 4, W: 4, X: 8, Y: 4, Z: 10,
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#111827",
  },
  header: {
    alignItems: "center",
    flexDirection: "row",
    justifyContent: "space-between",
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: "#1F2937",
    backgroundColor: "#0B1020",
  },
  headerCenter: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 8,
  },
  homeButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  homeText: {
    color: "#F9FAFB",
    fontSize: 24,
    fontWeight: "900",
  },
  title: {
    color: "#F9FAFB",
    fontSize: 20,
    fontWeight: "900",
  },
  subtitle: {
    color: "#9CA3AF",
    fontSize: 13,
    marginTop: 4,
  },
  headerAction: {
    color: "#93C5FD",
    fontSize: 13,
    fontWeight: "800",
  },
  lastGuessBanner: {
    alignItems: "center",
    flexDirection: "row",
    gap: 6,
  },
  lastGuessPrefix: {
    color: "#F9FAFB",
    fontSize: 12,
  },
  lastGuessTiles: {
    flexDirection: "row",
    gap: 2,
  },
  lastGuessTile: {
    width: 21,
    height: 21,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
    backgroundColor: "#4B5563",
  },
  lastGuessTileText: {
    color: "#F9FAFB",
    fontSize: 12,
    fontWeight: "900",
  },
  playerRow: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: "#0B1020",
  },
  playerCard: {
    flex: 1,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 8,
    backgroundColor: "#172033",
    padding: 6,
  },
  playerCardActive: {
    backgroundColor: "#2563EB",
    borderWidth: 2,
    borderColor: "#93C5FD",
  },
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#374151",
    borderWidth: 2,
    borderColor: "#60A5FA",
  },
  avatarText: {
    color: "#F9FAFB",
    fontWeight: "900",
  },
  playerTextWrap: {
    flex: 1,
  },
  playerName: {
    color: "#F9FAFB",
    fontSize: 11,
    fontWeight: "800",
  },
  playerScore: {
    color: "#F9FAFB",
    fontSize: 18,
    fontWeight: "900",
  },
  turnNotice: {
    alignSelf: "center",
    marginTop: 6,
    borderRadius: 8,
    backgroundColor: "rgba(0,0,0,0.65)",
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  turnNoticeText: {
    color: "#93C5FD",
    fontSize: 13,
    fontWeight: "800",
  },
  content: {
    alignItems: "center",
    padding: 12,
    gap: 18,
  },
  board: {
    width: "100%",
    maxWidth: 390,
    aspectRatio: 1,
    gap: 2,
    backgroundColor: "#111827",
    borderRadius: 4,
  },
  row: {
    flex: 1,
    flexDirection: "row",
    gap: 2,
  },
  cell: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 4,
    backgroundColor: "#1F2937",
    position: "relative",
    overflow: "hidden",
  },
  bluePremiumCell: {
    backgroundColor: "rgba(96,165,250,0.18)",
  },
  rosePremiumCell: {
    backgroundColor: "rgba(253,164,175,0.20)",
  },
  wordCell: {
    backgroundColor: "#F9FAFB",
    borderWidth: 1,
    borderTopColor: "rgba(255,255,255,0.9)",
    borderLeftColor: "rgba(255,255,255,0.8)",
    borderRightColor: "rgba(156,163,175,0.7)",
    borderBottomColor: "rgba(156,163,175,0.8)",
  },
  activeCell: {
    borderWidth: 3,
    borderColor: "#60A5FA",
  },
  solvedCell: {
    backgroundColor: "#15803D",
    borderColor: "#86EFAC",
  },
  correctCell: {
    backgroundColor: "#15803D",
    borderColor: "#86EFAC",
  },
  presentCell: {
    backgroundColor: "#D97706",
    borderColor: "#FCD34D",
  },
  purpleCell: {
    backgroundColor: "#7C3AED",
    borderColor: "#C4B5FD",
  },
  absentCell: {
    backgroundColor: "#374151",
    borderColor: "#6B7280",
  },
  cellText: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "900",
    zIndex: 3,
  },
  validatedCellText: {
    color: "#F9FAFB",
  },
  premiumBackgroundLabel: {
    color: "rgba(255,255,255,0.55)",
    fontSize: 8,
    fontWeight: "900",
    position: "absolute",
  },
  premiumTileLabel: {
    color: "rgba(17,24,39,0.65)",
    fontSize: 5,
    fontWeight: "900",
    position: "absolute",
    right: 2,
    bottom: 1,
    zIndex: 4,
  },
  guessPanel: {
    width: "100%",
    maxWidth: 390,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "#374151",
    padding: 14,
    backgroundColor: "#172033",
  },
  guessLabel: {
    color: "#9CA3AF",
    fontSize: 12,
    textTransform: "uppercase",
  },
  guessText: {
    color: "#F9FAFB",
    fontSize: 24,
    fontWeight: "800",
    marginTop: 6,
  },
  guessMeta: {
    color: "#9CA3AF",
    fontSize: 12,
    marginTop: 8,
  },
  message: {
    color: "#FCA5A5",
    fontSize: 13,
    marginTop: 8,
  },
  lastGuess: {
    color: "#CBD5E1",
    fontSize: 13,
    marginTop: 8,
  },
  keyboard: {
    width: "100%",
    maxWidth: 390,
    gap: 7,
  },
  keyboardRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 5,
  },
  key: {
    minWidth: 31,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: "#F9FAFB",
    paddingHorizontal: 8,
    borderWidth: 2,
    borderTopColor: "rgba(255,255,255,0.95)",
    borderLeftColor: "rgba(255,255,255,0.85)",
    borderBottomColor: "#9CA3AF",
    borderRightColor: "#9CA3AF",
  },
  commandKey: {
    minWidth: 82,
  },
  submitKey: {
    minWidth: 92,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
    backgroundColor: "#2563EB",
    paddingHorizontal: 8,
  },
  keyText: {
    color: "#111827",
    fontSize: 13,
    fontWeight: "800",
  },
  commandKeyText: {
    color: "#F9FAFB",
    fontSize: 13,
    fontWeight: "900",
  },
  validatedKeyText: {
    color: "#F9FAFB",
  },
  keyPoints: {
    position: "absolute",
    right: 3,
    top: 2,
    color: "rgba(17,24,39,0.55)",
    fontSize: 9,
    fontWeight: "900",
  },
  keyCorrect: {
    backgroundColor: "#22C55E",
  },
  keyPresent: {
    backgroundColor: "#F97316",
  },
  keyPurple: {
    backgroundColor: "#A855F7",
  },
  keyAbsent: {
    backgroundColor: "#6B7280",
  },
  keyCorrectText: {},
  disabledKey: {
    opacity: 0.45,
  },
});
