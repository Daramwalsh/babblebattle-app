

## Goal
Rebuild `PremiumTilePreview` to exactly match the **white empty-tile-on-premium-square** look from the screenshot (the `showTile && !letter` branch in `WordSearchGrid.tsx`, lines 675–805), not the gradient empty-square branch.

## What's wrong now
`PremiumTilePreview.tsx` currently renders the `!showTile` branch: gradient background, dark 0.4 overlay, faint shape at opacity 0.1. The screenshot shows white tiles with colored borders and stronger shapes — a different rendering branch entirely.

## Target visual (per screenshot)
Each preview tile:
- **White background** (`#FFFFFF`)
- **2px colored border** matching the type:
  - 3W → `#1E5FD9`
  - 3L → `#4A85E8`
  - 2W → `#E04B6F`
  - 2L → `#EC7A92`
- **Drop shadow**: `0 2px 4px rgba(0,0,0,0.3), 0 4px 8px rgba(0,0,0,0.15)`
- **Shape behind label** (higher opacity, no letter present):
  - 3W → solid 8-point star, color `#4B7BD6`, opacity `0.18`
  - 3L → stroked 8-point star, color `#7AA0E5`, opacity `0.28`
  - 2W → solid diamond, color `#E8869A`, opacity `0.25`
  - 2L → stroked diamond, color `#F2A8B6`, opacity `0.35`
  - Star size 85% of tile, rotated 22.5°
  - Diamond size 73%, rotated 45°
- **Label** centered, `text-[8px] font-black`, color matching shape's primary color, opacity `0.5`

## Implementation
**Single file change**: Rewrite `src/components/game/PremiumTilePreview.tsx` to mirror lines 675–805 of `WordSearchGrid.tsx` (the `showTile && !letter` branch), keeping the same `PremiumTileType` API so `WhatsNewOverlay.tsx` needs no changes.

Keep the `STAR_CLIP` polygon and SVG stroke star approach already in the file — just swap the container styling (white bg + colored border + shadow instead of gradient + dark overlay) and bump the shape opacities to the white-tile values.

## Out of scope
- No changes to `WhatsNewOverlay.tsx`
- No changes to `WordSearchGrid.tsx`
- No version bump

