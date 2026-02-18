

# Guess History in Game Menu

## Overview
When a word is selected (active) and the hamburger menu is opened, a "Guess History" section will appear showing all previous guesses for that word, stacked vertically with Wordle-style color-coded letter tiles. Each guess row will show who made it (player initial/name) and the color-coded letters.

## What Changes

### 1. Store Full Guess History (not just latest)
Currently `Game.tsx` fetches all guesses but only keeps the most recent per word. We need an additional state to store ALL guesses per word for display purposes.

- Add a new state: `allGuessHistory` -- a `Map<string, Array<{ guess: string; feedback: Array<string>; userId: string }>>` keyed by word_id
- Populate it during the initial fetch and update it via realtime events
- Each entry includes the guess text, feedback array, and the user who made it

### 2. Pass Data to GameMenu
Extend `GameMenu` props to receive:
- `activeWordId` -- the currently selected word (or null)
- `guessHistory` -- the full guess history map
- `profiles` -- a map of user_id to display_name for labeling who guessed

### 3. Render Guess History in GameMenu
Between the action buttons (Pass/Resign) and the bottom Profile/Logout section, add a scrollable area that shows:
- A header like "Guess History" with the word length indicator
- Each guess as a row of color-coded tiles (green for correct, yellow for present, gray for absent)
- A small label next to each row showing the player's name/initial
- Ordered chronologically (oldest first, newest at bottom)
- Only shown when `activeWordId` is set and there are guesses for that word

## Technical Details

### `src/pages/Game.tsx`
- Add `allGuessHistory` state as `Map<string, Array<{guess: string, feedback: string[], userId: string}>>`
- In the initial `fetchGame` effect (around line 227), while processing `savedGuesses`, also populate `allGuessHistory` (guesses are fetched desc, so reverse for chronological order)
- In the realtime handler for `game_guesses INSERT` (around line 308), append new guesses to `allGuessHistory`
- In `handleEnter` (around line 744), after a local guess, append to `allGuessHistory`
- Pass `activeWordId`, `allGuessHistory`, and a profiles map to `GameMenu`
- Build profiles map from `game.game_participants`

### `src/components/game/GameMenu.tsx`
- Extend `GameMenuProps` to accept `activeWordId`, `guessHistory`, and `profiles`
- Add a new section in the menu panel (between actions and the flex-1 spacer) that renders guess history when available
- Each guess row: a flex row with colored tiles (same styling as the header's last-guess display) and a player label
- Wrap in a `ScrollArea` if there are many guesses
- Style the tiles with `bg-green-600` (correct), `bg-yellow-600` (present), `bg-gray-600` (absent)

### Visual Layout in Menu

```text
+------------------+
| [X] Close        |
|                  |
| [Pass]           |
| [Resign]         |
|                  |
| -- Guesses --    |
| Player1: [T][E]  |
| Player2: [T][A]  |
| Player1: [R][E]  |
|                  |
|   (flex spacer)  |
|                  |
| -----------      |
| Profile          |
| Logout           |
+------------------+
```

No database changes needed -- all guess data is already available from the existing `game_guesses` table query.
