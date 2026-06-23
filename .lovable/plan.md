## Problem

The floating Guess History panel overlaps the selected word when the word sits at the bottom/right of the board (e.g. the vertical word "TATAR" in the second‑to‑last column).

Root cause in `src/components/game/WordSearchGrid.tsx` (the history panel block ~L870‑L946):

1. The position math uses `panelW = 140`, but the panel has only `minWidth: panelW` (no `maxWidth`). With 5 letter‑tiles (20px each) + index column + avatar + padding, the rendered panel is closer to ~170‑190px, so it ends up wider than the gap the math reserved.
2. When the preferred side (e.g. left of a vertical word at the right edge) doesn't fit a 140px panel, the code "flips" to the opposite side — but on a near‑edge word the opposite side doesn't really have room either, and `Math.max(0, Math.min(...))` then clamps the panel into a position that visually overlaps the word.
3. The definition panel already pins `minWidth`/`maxWidth` to the same value, which is why it doesn't show this bug — the history panel should mirror that.

## Fix (UI only, in `src/components/game/WordSearchGrid.tsx`)

In the history panel `(() => { ... })()` block:

1. Bump the width estimate to reflect the real rendered width:
   - `const panelW = 180;` (covers up to 5‑letter guesses + index + avatar).
   - Apply both `minWidth: panelW` and `maxWidth: panelW` to `panelStyle` so the rendered panel can never exceed the reserved space.
2. Use the actual word‑overlay rect (`selLeft`, `selRight`, `selTop`, `selBottom`) as hard collision boundaries:
   - Vertical word: compute `roomLeft = selLeft - gap` and `roomRight = gridW - selRight - gap`. Choose the side with more room when neither side fits `panelW`. After placing, clamp so the panel's right edge ≤ `selLeft - gap` (left side) or panel's left edge ≥ `selRight + gap` (right side). Never let clamping push the panel back into the word.
   - Horizontal word: same idea using `selTop`/`selBottom` against `panelMaxH`.
3. Keep the existing "prefer left when in last column / prefer below when in last row" preference, but only after the collision‑safe clamp above — so preference never wins over not‑overlapping.

No business logic, RPC, or styling theme changes — only the positioning math and the added `maxWidth` on the history panel's style.

## Out of scope

- Definition panel (already uses fixed width and isn't reported as broken).
- Reflowing tile sizes inside the history panel.