# Refine Selected Word Overlay — Glassmorphism Tray + Bottom Utility Bar

## Summary

Restyle the selected word overlay to use a glassmorphism pill-shaped tray with backdrop blur, refine the bottom utility bar layout, move multiplier labels to colored pills inside tiles, and ensure proper padding/centering.

## Changes — `src/components/game/WordSearchGrid.tsx`

### 1. Glassmorphism Tray (backdrop div, ~line 245-255)

- Change `backgroundColor: 'rgba(0,0,0,0.70)'` → `rgba(0,0,0,0.70)` with `backdropFilter: 'blur(16px)'`
- Change `borderRadius: '0.5rem'` → `'1rem'` (pill shape)
- Increase `pad` from 12 → 14 for more breathing room so pink border doesn't touch edges

### 2. Bottom Utility Bar (~lines 638-678)

- Left side: "Guess Value: [X]" in muted grey (`text-white/50`) small sans-serif (`text-[12px]`)
- Right side: Two circular dark buttons (`bg-gray-800/90`) with History clock and Info icons
- Increase bar height from 36 → 32 (tighter), buttons stay at 26px

### 3. Multiplier Labels as Colored Pills Inside Tiles (~lines 571-604)

- For **both** active and inactive tiles: replace the corner triangle and the floating tab with a tiny colored pill centered at the **bottom** of the tile
- Pill styling: solid background (rose for word multipliers, cyan for 3L, orange for 2L), white bold text, `rounded-full`, ~14×10px, positioned `absolute bottom-0 left-1/2 -translate-x-1/2`
- Remove the corner triangle div and the active-only floating tab div entirely
- Semi-transparent on solved/feedback tiles (`opacity: 0.5`)



### 6. Points Badge

- Stays on the pink border overlay at top-left — no change needed

## Technical Details


| Area                         | Current                      | New                             |
| ---------------------------- | ---------------------------- | ------------------------------- |
| Backdrop filter              | none                         | `blur(16px)`                    |
| Backdrop border-radius       | `0.5rem`                     | `1rem`                          |
| Backdrop padding             | 12px                         | 14px                            |
| Premium indicator (inactive) | Corner triangle bottom-right | Colored pill bottom-center      |
| Premium indicator (active)   | Floating tab above/left      | Same colored pill bottom-center |
| &nbsp;                       | &nbsp;                       | &nbsp;                          |
| Utility bar buttons          | `bg-muted/80`                | `bg-gray-800/90`                |


Single file change. No backend or state changes needed.