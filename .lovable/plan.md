

# Enhanced Selected Word Overlay

## Summary
Add a semi-transparent black backdrop, colored premium tabs, live guess score calculator, repositioned history panel, and info button — while keeping the existing pink border and points circle exactly as they are.

## Changes to `src/components/game/WordSearchGrid.tsx`

### 1. Black backdrop behind existing overlay
- Add a second absolutely positioned `div` rendered **behind** the existing pink border overlay
- Styled with `bg-black/70 rounded-lg`, extending ~8px beyond the tile bounds (slightly larger padding than the border overlay)
- The existing `overlayStyle` with pink border remains unchanged on top

### 2. Premium tabs on active word tiles only
- When rendering tiles inside the active selection that sit on premium squares, **replace** the corner triangle with a small colored tab:
  - **Horizontal words**: tab appears **above** each premium tile
  - **Vertical words**: tab appears **to the left** of each premium tile
- Tab styling: solid background matching existing palette (rose for word multipliers, cyan for 3L, orange for 2L), white bold label text, small rounded rectangle
- Non-active tiles keep the current corner triangle — no change

### 3. Live guess score calculator
- Below the tiles inside the black backdrop, show "Guess Value: X" in white text
- Computed in real-time using `getScrabbleLetterValue`, `getLetterMultiplier`, and `getWordMultiplier` from `scrabbleValues.ts`
- Only shown for unsolved words (no calculator needed for solved words)
- The word's actual score (from `activeWord.points`) is shown in the red circle badge as it already is

### 4. History button inside the black box
- Move the existing history badge from the border overlay corner into the black backdrop area, as a circular icon button next to the guess value
- Same `History` icon, same toggle behavior

### 5. Info button for solved words
- Add a circular `Info` (ⓘ) button next to history, visible only when `activeWord.is_solved`
- On tap, fetch definition from `https://api.dictionaryapi.dev/api/v2/entries/en/{word}` and show in a small popover/card

### 6. Guess history panel below the selected word
- Instead of `fixed inset-0` full-screen modal, render as an absolutely positioned card directly below the black backdrop (or above if near bottom of grid)
- Same content: numbered list of previous guesses with color-coded feedback tiles
- Close button (X) in the header

## Technical Details

**File**: `src/components/game/WordSearchGrid.tsx` (primary), `src/lib/scrabbleValues.ts` (import only — no changes)

**New state**:
- `showDefinition: boolean` — toggle for definition popover
- `definition: string | null` — cached API response

**Overlay DOM structure**:
```text
┌──────────────────────────────────────┐
│  bg-black/70 backdrop (z-index 19)   │
│  ┌──────────────────────────────┐    │
│  │ existing pink border (z-20)  │    │
│  │  [34]  tiles with tabs above │    │
│  └──────────────────────────────┘    │
│  Guess Value: 12        [⏱] [ⓘ]    │
└──────────────────────────────────────┘
   ┌─────────────────────┐  ← positioned below backdrop
   │  Guess History    ✕  │
   │  1. A S T R O ...    │
   │  2. S M P L E ...    │
   └─────────────────────┘
```

**Guess value calculation** (via `useMemo`):
```text
for each cell in activeWord:
  letter = guesses.get(wordId)?.[i] or confirmedLetter
  if letter exists:
    sum += scrabbleValue(letter) × letterMultiplier(row, col)
guessValue = sum × wordMultiplier(startRow, startCol, length, direction)
```

**Premium tab rendering**: In the cell render loop, when `isActive && premiumTileLabel`, conditionally render a tab div instead of the corner triangle. Tab position is determined by `activeWord.direction`.

