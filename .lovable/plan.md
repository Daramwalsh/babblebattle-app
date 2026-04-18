

## Goal
Make the empty (unguessed) premium tile shapes visually identical in **shape rendering style** to the guessed-tile shapes — same size, position, stroke vs. fill behavior, and translateY nudge — only differing in color tint and overall opacity.

## What's wrong now
In `WordSearchGrid.tsx` (lines 586–649), the empty-tile premium rendering diverges from the guessed-tile rendering (lines 672–743):

| Tile type | Guessed (correct) | Unguessed (current, wrong) |
|---|---|---|
| 2L | Stroked diamond (2.5px border, transparent fill), 73% box | Transparent fill **with no border at all**, 73% box, opacity 0.1 |
| 2W | Solid rose diamond, 73% box | Same (solid fill) — OK structurally |
| 3L | SVG **outline** star (stroke=2, no fill), 85% wrapper, +0.02em nudge | **Solid filled** clipPath star, low opacity — wrong style |
| 3W | Solid clipPath star w/ -1px expansion, 85% wrapper, +0.02em nudge | Solid clipPath star — OK structurally |

So 2L and 3L empty tiles don't actually show as outline shapes — they show as faint blobs / faint solid stars.

## Fix
Refactor the empty-tile premium block (lines 586–649) so it renders the **exact same shape primitive** as the guessed-tile block:

1. **2L empty**: render a stroked diamond (2.5px solid border, transparent fill, borderRadius 3px, 73% box, rotated 45°) — same as the guessed 2L.
2. **2W empty**: render a solid filled diamond (73% box, rotated 45°) — already matches.
3. **3L empty**: render the SVG outline 8-point star (polygon, fill=none, stroke=2, vectorEffect non-scaling) inside the same 85% wrapper with `translateY(0.02em)` — same as guessed 3L.
4. **3W empty**: render the solid clipPath 8-point star with the `-1px` bleed expansion inside the 85% wrapper with `translateY(0.02em)` — same as guessed 3W.

Use the same color values already in scope (`#FDCECB` rose for 2x, `#60A5FA` for 3W, `#93C5FD` for 3L). Keep the empty-state tint/opacity (`opacity: 0.1` on the wrapper, or matched per-shape) so the shape stays subtle while structurally identical to the guessed version.

## Technical detail
Replace the inline diamond `<div>` (lines 601–619) with the same diamond markup used at lines 724–742 (minus the validated color overrides). Replace the triple star `<div>` (lines 620–640) with the same conditional `isSolid` / outline-SVG branching used at lines 695–722. Keep the surrounding wrapper (`absolute inset-0 rounded flex items-center justify-center` with the `fillBg` background tint and the centered premium label span) unchanged.

## Result
Empty premium tiles will show the same diamond outlines and star outlines as guessed tiles — just at the lighter, faded "empty" tint — so 2L matches 2L, 3L matches 3L exactly in size, position, and stroke detail.

