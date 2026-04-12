

## Fix: GazumpedOverlay hidden behind other elements

### Root Cause
The `GazumpedOverlay` is rendered inside the game board container (line 857 of Game.tsx), which has an explicit `style={{ zIndex: 1 }}`. This creates a **stacking context** that traps the overlay's `z-50` — it can never appear above siblings outside that container, regardless of how high its z-index is.

### Fix
Move the `GazumpedOverlay` component **outside** the game board container div, placing it as a sibling at the top level of the game layout (alongside `EmojiRain`, `MultiplierFlash`, etc.). Also change it from `absolute inset-0` to `fixed inset-0` so it covers the full screen, matching how `GameChat` and `DictionarySearch` work.

### Changes

**src/pages/Game.tsx**
- Move the `<GazumpedOverlay ... />` block (lines 927-941) out of the game board `<div>` (which closes at line 942) and place it after line 944 (next to EmojiRain/MultiplierFlash)

**src/components/game/GazumpedOverlay.tsx**
- Change the overlay container from `absolute inset-0 z-50` to `fixed inset-0 z-50` so it renders above everything as a full-screen overlay

