# Scale dashboard panel columns proportionally

## Changes
- Keep the player box at 80% of the available game-panel width.
- Give the right-side status, time, and tags an explicit 20% column instead of sizing them from their content.
- Allow completed-game status text and tags to scale with that column without clipping or pushing beyond the panel.
- Preserve the existing appearance and behavior of active and pending panels.

## Verification
- Check narrow mobile and wider desktop panel layouts.
- Confirm active, pending, and completed panels remain within their cards and the preview builds cleanly.

## Technical details
- Replace content-driven flex sizing with a stable 80/20 grid inside the existing whole-panel scaler.
- Keep labels horizontal where space allows and scale the complete panel as one unit on narrow screens.
