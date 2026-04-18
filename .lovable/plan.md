
Goal: stop treating the star like a full-bleed tile background and instead size it like the diamond: a centered premium-shape box inside the tile’s inner area, with equal spacing from all four border edges.

What’s wrong now:
- The diamond is constrained by its own wrapper (`70.71%` square rotated 45deg), so its visible bounds sit evenly inside the tile.
- The star is rendered edge-to-edge (`inset: 0` / full SVG or full clip-path), so its outer points touch or visually enter the bevel/border area.
- That makes the star look mis-sized even when the polygon itself is mathematically centered.

Implementation plan:
1. Update `src/components/game/WordSearchGrid.tsx` so the star uses the same sizing strategy as the diamond:
   - Create one shared centered wrapper size for premium shapes inside guessed tiles.
   - Keep the existing 8-point star geometry unchanged.
   - Render both 3W and 3L stars inside that wrapper instead of full-tile.

2. Make the star box explicitly match the tile’s usable inner area:
   - Use a centered square wrapper with fixed percentage sizing relative to the tile content box.
   - Apply the same wrapper to both solid and outline stars so they occupy identical bounds.
   - If needed, slightly tune the percentage so the star feels visually equivalent to the diamond while still staying equidistant from each edge.

3. Preserve the transparent center for 3L:
   - Keep 3L as an outline-only star with transparent middle.
   - Ensure the stroke stays inside the wrapper so it does not bleed into the tile border.

4. Keep all other tile behavior unchanged:
   - No shape redesign.
   - No border changes.
   - No label positioning changes beyond maintaining proper z-index over the resized star.

Technical details:
- Remove the star’s current full-bleed placement (`inset: 0` as the sizing strategy).
- Introduce a shared premium-shape sizing constant/helper for guessed tiles.
- For 3W: render the original octagram clip-path inside the centered wrapper.
- For 3L: render the original octagram as an outline inside the same wrapper, with transparent fill.
- This makes spacing deterministic from the wrapper box, instead of depending on the star polygon’s irregular concave edges.

Expected result:
- The star keeps its current shape.
- It no longer reaches into the tile border.
- It sits centered with equal top/right/bottom/left spacing.
- 3L and 3W match each other in overall bounds, just as 2L and 2W already do.

Validation after implementation:
- Compare 3L star vs 2L diamond on the same board scale.
- Confirm equal inset from each tile edge on mobile.
- Confirm 3L center remains transparent and 3W remains solid.
- Confirm no overlap with border bevel or bottom-right multiplier label.
