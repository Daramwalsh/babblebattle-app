import {
  generateBoard,
  reconstructBoardFromWords,
  type BoardCell,
  type GameData,
  type GameWord,
  type GuessRecord,
} from "@babblebattle/game-engine";
import { supabase } from "../lib/supabase";

const starterWords = new Set([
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
  "APPLE",
  "SWIFT",
  "LOGIC",
  "PLAYER",
  "PUZZLE",
]);

export interface LoadedGame {
  game: GameData;
  words: GameWord[];
  board: BoardCell[][];
  guesses: GuessRecord[];
  userId: string;
}

export async function loadGame(gameId: string): Promise<LoadedGame> {
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();

  if (userError || !user) {
    throw new Error("You need to sign in first.");
  }

  const { data: game, error: gameError } = await supabase
    .from("games")
    .select(
      `
      id, status, created_at, updated_at, board_seed, current_turn_user_id,
      game_participants(user_id, score, status, profiles(display_name, avatar_url))
    `,
    )
    .eq("id", gameId)
    .single();

  if (gameError || !game) {
    throw new Error(gameError?.message ?? "Failed to load game.");
  }

  const { data: existingWords, error: wordsError } = await supabase
    .from("game_words_safe")
    .select("*")
    .eq("game_id", gameId);

  if (wordsError) {
    throw new Error(wordsError.message);
  }

  let words: GameWord[];
  let board: BoardCell[][];

  if (existingWords && existingWords.length > 0) {
    words = existingWords.map((word: any) => ({
      ...word,
      word_length: word.word_length ?? word.word?.length ?? 0,
    }));
    board = reconstructBoardFromWords(
      words.map((word) => ({
        word: word.word,
        word_length: word.word_length,
        start_row: word.start_row,
        start_col: word.start_col,
        direction: word.direction,
      })),
      game.board_seed,
    );
  } else {
    const generated = generateBoard(
      game.board_seed,
      15,
      starterWords,
      starterWords,
    );
    board = generated.board;

    const { data: insertedWords, error: insertError } = await supabase
      .from("game_words")
      .insert(
        generated.words.map((word) => ({
          game_id: gameId,
          word: word.word,
          start_row: word.startRow,
          start_col: word.startCol,
          direction: word.direction,
          points: word.points,
        })),
      )
      .select();

    if (insertError) {
      throw new Error(insertError.message);
    }

    words = (insertedWords ?? []).map((word: any) => ({
      ...word,
      word_length: word.word?.length ?? 0,
    }));
  }

  const { data: savedGuesses, error: guessesError } = await supabase
    .from("game_guesses")
    .select("word_id, guess, feedback, is_correct, user_id, crossover_feedback, created_at, is_chain_solved")
    .eq("game_id", gameId)
    .order("created_at", { ascending: false });

  if (guessesError) {
    throw new Error(guessesError.message);
  }

  return {
    game: game as unknown as GameData,
    words,
    board,
    guesses: (savedGuesses ?? []) as unknown as GuessRecord[],
    userId: user.id,
  };
}

export async function createSoloGame(): Promise<string> {
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    throw new Error("You need to sign in first.");
  }

  const { data: game, error: gameError } = await supabase
    .from("games")
    .insert({
      status: "active",
      board_seed: `${Date.now()}-${Math.random()}`,
      current_turn_user_id: user.id,
      created_by: user.id,
      dictionary: "international",
    } as any)
    .select()
    .single();

  if (gameError || !game) {
    throw new Error(gameError?.message ?? "Failed to create game.");
  }

  const { error: participantError } = await supabase
    .from("game_participants")
    .insert({
      game_id: game.id,
      user_id: user.id,
      status: "accepted",
    });

  if (participantError) {
    throw new Error(participantError.message);
  }

  return game.id;
}

export async function submitGuess(
  gameId: string,
  wordId: string,
  guess: string,
) {
  const { data, error } = await supabase.rpc("submit_game_guess" as any, {
    p_game_id: gameId,
    p_word_id: wordId,
    p_guess: guess,
  });

  if (error) {
    throw new Error(error.message);
  }

  return data;
}
