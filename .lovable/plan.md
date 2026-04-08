

# Fix: Black Backdrop Blocking Tiles + Match Mockup Sizing

## Problem
The `bg-black/70` backdrop at z-index 19 covers the tile area, making typed letters invisible. The tiles render at a lower z-index so the backdrop hides them. Also, the backdrop and controls are too small compared to the mockups.

## Solution

### 1. Make tiles visible above the backdrop
- Keep the backdrop at z-index 19, but ensure the **active word tiles** render above it
- Add `z-[21]` (or `style={{ zIndex: 21 }}`) to tile buttons that are part of the active word (`isActive` is true)
- This way: backdrop (19) → border overlay (20) → active tiles (21) — tiles are visible on top of the black box

### 2. Enlarge the backdrop to match mockups
- Increase padding from 8px to ~12px around the tiles
- Increase the bottom bar height from 28px to ~36px for the Guess Value / buttons row
- Make history and info buttons slightly larger (26px instead of 22px)
- Increase font sizes: "Guess Value" text from 11px to 13px, button icons from h-3 to h-3.5

### 3. Match mockup layout details
- In the mockups, the **points badge** (red circle with "34") is positioned at the **top-left** of the backdrop, slightly overlapping — keep current position but ensure it's sized at ~26px diameter
- The "Guess Value: 12" text sits left-aligned in the bottom bar
- History (clock) and Info (i) buttons are right-aligned in the bottom bar, matching current layout but larger

## Technical Details

**File**: `src/components/game/WordSearchGrid.tsx`

**Change 1** — Active tile z-index (in the tile button render, ~line 462):
Add `zIndex: 21` to the tile button's style when `isActive` is true, so tiles render above the backdrop.

**Change 2** — Backdrop sizing (~line 244-255):
- `pad` from 8 → 12
- Bottom bar from 28 → 36

**Change 3** — Bottom bar controls (~line 637):
- Container height from 26 → 36
- Button size from 22px → 26px
- Icon size from h-3 → h-3.5
- Text from text-[11px] → text-[13px]

**Change 4** — Points badge (~line 692-703):
- Size from 22px → 26px, offset from -11 → -13

