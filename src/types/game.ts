/**
 * Shared game type definitions used across the game module.
 * Centralizes interfaces that were previously duplicated in Game.tsx and WordSearchGrid.tsx.
 * @module types/game
 */

/** Core game data returned from the initial game fetch, including participant details. */
export interface GameData {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
  board_seed: string;
  current_turn_user_id: string | null;
  theme_id?: string | null;
  evil_mode?: boolean;
  game_participants: GameParticipant[];
}

/** A participant in a game with their profile info and current score. */
export interface GameParticipant {
  user_id: string;
  score: number;
  status: string;
  /** Seat position used for turn rotation (1-based). */
  turn_order?: number | null;
  /** True once the player has resigned from a 3-4 player game. */
  resigned?: boolean | null;
  profiles: {
    display_name: string;
    avatar_url: string | null;
  };
}

/**
 * A word placed on the game board.
 * `word` is null for unsolved words — the `game_words_safe` view masks it to prevent cheating.
 * `word_length` is always available for layout and feedback calculations.
 */
export interface GameWord {
  id: string;
  /** Null for unsolved words (masked by game_words_safe view). Revealed once solved. */
  word: string | null;
  /** Always available — used for layout when `word` is masked. */
  word_length: number;
  start_row: number;
  start_col: number;
  direction: string;
  is_solved: boolean;
  solved_by_user_id: string | null;
  points: number;
}

/**
 * Get word length whether the word string is available or not.
 * Falls back through: word.length → word_length → 0.
 */
export const getWordLen = (w: GameWord): number => w.word?.length ?? w.word_length ?? 0;

/**
 * For getCellsForWord — pass word string if available, otherwise length.
 * getCellsForWord accepts either a string (to place letters) or a number (for layout only).
 */
export const wordOrLen = (w: GameWord): string | number => w.word ?? w.word_length ?? 0;

/**
 * Derived guess state computed by deriveGuessState from raw DB guess rows.
 * This is the single source of truth for board guess state, used by initial load,
 * turn-handoff sync, and channel (re)subscribe sync.
 */
export interface GuessHistoryEntry {
  guess: string;
  feedback: string[];
  userId: string;
  crossoverFeedback?: CrossoverFeedbackEntry[] | null;
}

export interface DerivedGuessState {
  allGuessHistory: Map<string, GuessHistoryEntry[]>;
  previousGuesses: Map<string, string>;
  previousFeedback: Map<string, Map<number, 'correct' | 'present' | 'absent'>>;
  perWordUsedKeys: Map<string, Map<string, 'correct' | 'present' | 'absent' | 'purple'>>;
  confirmedCorrect: Map<string, Map<number, string>>;
  lastOpponentGuess: GuessRecord | null;
  lastGuessOverall: GuessRecord | null;
}

/** A raw guess record from the database. */
export interface GuessRecord {
  word_id: string;
  guess: string;
  /** Server-computed Wordle-style feedback for each letter position. */
  feedback: Array<'correct' | 'present' | 'absent'>;
  is_correct: boolean;
  user_id: string;
  /** Persisted crossover feedback entries for intersection positions. */
  crossover_feedback?: CrossoverFeedbackEntry[] | null;
  is_chain_solved?: boolean;
  /** Total points this guess scored (null for older guesses). */
  points_awarded?: number | null;
  created_at?: string;
}

/** A crossover feedback entry persisted in game_guesses.crossover_feedback. */
export interface CrossoverFeedbackEntry {
  word_id: string;
  index: number;
  letter: string;
  feedback: string;
}

/** Banner data for the "last guess" display in the game header. */
export interface LastGuessBanner {
  word: string;
  points?: number;
  feedback: Map<number, 'correct' | 'present' | 'absent' | 'purple'>;
  playerName?: string;
}

/** Profile data from the profiles table. Replaces `any` typing in Dashboard/Profile. */
export interface ProfileData {
  id: string;
  username: string;
  display_name: string | null;
  avatar_url: string | null;
  created_at: string;
  updated_at: string;
}

/** Result shape returned by the submit_game_guess RPC. */
export interface SubmitGuessResult {
  error?: string;
  is_correct: boolean;
  points: number;
  feedback: Array<'correct' | 'present' | 'absent'>;
  crossover_updates: Array<CrossoverFeedbackEntry & { feedback: 'correct' | 'present' | 'absent' }>;
  chain_solved: Array<{ word_id: string; word: string; points: number }>;
  green_letter_points: number;
}
