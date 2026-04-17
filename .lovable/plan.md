
## Replace premium tile tab/backdrop with thicker inward border on guessed tiles

### Goal
Remove the floating premium "tabs" (3W/2W/3L/2L pills above/beside active word tiles) and the dark backdrop strip behind them. Replace with a stronger, thicker colored border drawn *inward* on any tile that (a) sits on a premium square AND (b) currently has a guessed letter showing.

### Visual change (in `src/components/game/WordSearchGrid.tsx`)

**Remove**
- The `backdropStyle` state, all logic that computes it (lines ~352–469), and the `<div style={backdropStyle}>` render.
- The `tabSizePx` state and the floating tab `<div style={tabStyle}>` block (lines ~795–823) that shows the 3W/2W/3L/2L pill above/beside active tiles.
- The `edgeLayout` / `vertTabsLeft` / `horizReversed` calculations only used by the tabs (keep `activeWordBounds` as it's still needed for the selection overlay).
- Remove `tabSizePx` & `zoomTick` re-measure logic that exists only to support tab-driven zoom shifts (keep zoom re-measure on `isZoomed` for the selection overlay).
- The unused `showActivePremiumTab`, `premiumTileLabel`, and tab-related branches.

**Keep**
- The faint premium background fill on empty tiles (3W/2W/3L/2L colored cells with their small label).
- The active-word selection pink border overlay (`overlayStyle`).
- The premium border-color hint (`premiumBorderClass`) on the tile's existing 2px border — this is replaced by the new thicker treatment.

**Add: new "thick inward premium border" on guessed tiles**
- Condition: `showTile && isOnPremium && !!letter` (covers active-typed, previous-guess at 30% opacity, and solved cells on premium squares).
- Implementation: on the white tile `<div>` (the one at line ~774), instead of the existing 2px `premiumBorderClass`, apply:
  - `border-[4px]` (thicker — was 2px) using the premium color (rose-400 / rose-300 / cyan-400 / cyan-300).
  - `box-sizing: border-box` so the border grows *inward* and does not enlarge the tile.
  - Keep the soft 3D shadow underneath; drop the white/gray bevel borders on premium-bordered tiles to avoid color clash.
- The border color stays mapped to the existing palette per [Premium Squares mem](mem://style/game-board-premium-squares): Rose for word multipliers, Cyan for letter multipliers; deeper shade (400) for triple, lighter (300) for double.
- Empty premium cells (no letter): unchanged — keep current faint label.

### Why this works
- One visual cue, attached directly to the tile that earns the bonus.
- No off-tile elements → no edge-aware positioning, no backdrop, no zoom re-measure churn.
- Border grows inward so neighboring tile spacing is unaffected.

### Out of scope
- No keyboard, scoring, or feedback-engine changes.
- No changes to the empty-cell premium label rendering.
- Selection (pink) overlay unchanged.
- WhatsNewOverlay copy: leave as-is for now (we can refresh in a follow-up if the user wants).

### Files to modify
- `src/components/game/WordSearchGrid.tsx` — remove tab/backdrop machinery, thicken premium border with `border-box`.

### Memory updates after implementation
- Update `mem://style/game-board-premium-squares` to record the new "thicker inward border on guessed premium tiles" treatment.
- Update `mem://features/game/whats-new-overlay` if its referenced "Premium tile tabs" feature is removed.
