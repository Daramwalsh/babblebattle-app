# BabbleBattle — Game Structure & Rules

This document records how the game is set up and played: board generation, tile placement rules, scoring, turn logic, multiplayer behaviour, and lifecycle rules. It is the reference of record for how the game works.

## Overview

BabbleBattle is a turn-based word-guessing game. Hidden words are placed on a 15×15 Scrabble-style board. Players take turns selecting a word slot and guessing the word, Wordle-style. Correctly guessing a word wins its points. The player with the most points when all words are solved wins.

Games can be solo or multiplayer with **2–4 players** (player count chosen at creation; multiplayer defaults to 2).

## The Board

- **Size:** 15×15 grid, generated deterministically from a per-game `board_seed` stored on the game row. The same seed always reconstructs the same board.
- **Dictionaries:** dual-dictionary architecture — a **word pool** (words that can be placed on the board) and a larger **validation dictionary** (words accepted as guesses). Two dictionary sets exist; `international` is the default.
- **Anti-cheat:** unsolved word text is never sent to the client. The `game_words_safe` view masks the answer until the word is solved; only the word length is exposed.

## Tile Placement Rules

Board generation (`src/lib/wordSearchGenerator.ts`):

- Words are placed horizontally or vertically and may cross each other.
- **Crossings must share the letter** — a word can only cross an existing word at a cell where the letters match.
- **No accidental words:** any perpendicular run of 2+ letters created by a placement must itself be a valid dictionary word, otherwise the placement is rejected.
- **No adjacency:** a word may not be placed directly alongside or end-to-end with another word (cells before/after the word along its axis must be empty).
- **Premium-square avoidance:** words of 8+ letters prefer placements off premium squares where possible.
- **Length bias:** word selection is biased toward medium-length words.
- **Outlier rebalance:** after placement, any word worth more than **25% of total board points** (and 6+ letters long) is re-placed to a lower-scoring position when a valid alternative exists, so no single word dominates the board.
- Words score with standard Scrabble letter values plus premium-square multipliers (see Scoring).

## Scoring

- **Letter values** (standard Scrabble):
  - 1: E A I O N R T L S U
  - 2: D G
  - 3: B C M P
  - 4: F H V W Y
  - 5: K
  - 8: J X
  - 10: Q Z
- **Premium squares:**
  - **2L / 3L** (double/triple letter) multiply the letter on that square.
  - **2W / 3W** (double/triple word) multiply the whole word; the board centre counts as 2W.
  - Letter multipliers apply first, then word multipliers (standard Scrabble order).
- A word's stored `points` value is its full Scrabble value at its board position. Correctly guessing the word awards those points to the solver.
- A "DOUBLE POINTS" / "TRIPLE POINTS" flash is shown when a word multiplier applies.

## Guessing & Feedback

Players select a word slot on the board and type a guess of that word's length. Feedback is Wordle-style, computed server-side by the `submit_game_guess` RPC (the only authoritative game call):

- **Green (correct):** right letter, right spot.
- **Orange (present):** right letter, wrong spot in this word.
- **Grey (absent):** letter not in the word.

**Crossover squares** (cells shared by two crossing words) get feedback against *both* words:

- **Orange at a crossover:** the letter belongs in both crossing words (just not at this square).
- **Purple at a crossover:** the letter belongs in only one of the two crossing words.
- A reverse crossover pass ensures confirmed correct positions propagate between crossing words.

**Keyboard colouring priority:** correct (green) > purple > present (orange) > absent (grey).

**Exhausted letters:** when every instance of a letter on the board has been correctly guessed, that letter can no longer be played; its keyboard key shows a thick semi-transparent grey diagonal line.

**Duplicate guesses:** submitting an exact repeat of a previous guess is rejected (`already_guessed`).

**Chain solving:** solving a word can confirm letters in crossing words; if that fully reveals a crossing word, it is auto-solved and its points are awarded too.

**Gazumped:** if you have a near-miss on a word and another player then solves it, you see the full-screen "You've been GAZUMPED!" overlay with emoji reactions. Other players see the same overlay as spectators ("X was GAZUMPED! by Z") with no reaction bar.

## Turn Structure (Multiplayer)

- Multiplayer games support **2, 3, or 4 players**, chosen at creation.
- **Starting:** the creator invites friends; the game stays pending until **everyone accepts**. A decline cancels the game. Play order (`turn_order`) is shuffled randomly when the game activates; the first player is random.
- **Rotation:** turns rotate in fixed seat order (next higher `turn_order`, wrapping to the lowest).
- **Resignation:**
  - 1v1: resigning ends the game (opponent wins).
  - 3–4 players: the resigning player is dropped from the rotation and the game continues; it only ends when fewer than two active players remain or all words are solved.
- **Poke:** you can nudge the player whose turn it is after 5 minutes of their inactivity, with a 1-minute cooldown.
- **Winning:** the highest score when all words are solved wins; ties are shared draws.

## Game Lifecycle

- **Statuses:** `pending` (invites outstanding) → `active` → `completed` / `resigned` / `expired`.
- **Expiry:** 72 hours of inactivity expires a game; a proactive push notification is sent at 48 hours.
- **Cleanup:** players can delete finished games manually; a daily job purges game records older than 7 days.
- **Stats:** player stats (games, wins, words solved, scores) are aggregated server-side via `record_game_stats`, which counts all solved words including chain-solved ones.

## Social & Supporting Systems

- **Friends:** you must be friends (request accepted) before inviting someone to a game.
- **Chat:** per-game chat with text, GIFs (KLIPY via edge function), and sender-grouped bubbles; unread messages count toward the app badge.
- **Notifications:** web push (RFC 8291, VAPID) and Expo push (iOS/Android), targeted at the recipient; chat previews show "Sent a GIF" for GIF messages. Notification clicks deep-link to the game (or its chat for message notifications).
- **App badge (PWA):** sum of active games awaiting your turn + pending friend requests/invites + unread chat messages.

## Technical Architecture (Rules-Relevant)

- **Zero-fetch loop:** `submit_game_guess` RPC is the only authoritative write; the client updates optimistically and reconciles from realtime sync.
- **Server-side validation:** guesses, feedback, scoring, turn handoff, and chain-solving are all computed in the RPC — the client dictionary is only a pre-check.
- **Realtime:** board, chat, and gazump events sync over Supabase realtime channels with reconnect/backoff and sync fallbacks.

## Evil Mode (optional)

Set when creating a game (stored on `games.evil_mode`). When enabled, every grey (absent) letter in an incorrect guess subtracts its Scrabble letter value from the guessing player's score (no square multipliers applied). Correct-letter bonuses and word points are unchanged. Scores may go negative.
