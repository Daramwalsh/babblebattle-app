# Project Architecture Decisions

- Theme banner images use a private `theme-banners` Supabase Storage bucket and short-lived signed URLs, because workspace policy blocks public buckets while authenticated players still need reliable image access.
- Themed game-board banners are separate 1300×100 PNGs stored in the same private bucket and shown in place of the board's text theme strip, so dashboard artwork and in-game artwork remain independent.
- Dashboard game cards use an 85/15 grid for active games and 80/20 for pending/finished games inside a whole-card scaler; the right-side content scales within its column, so details and consistent padding stay inside narrow panels.
- Render the game-over overlay in a document-body portal, because the board's stacking context otherwise places it behind player cards.
- Keep colour-feedback teaching in the shared HowToPlayContent with local illustrative state only, so the rules page and in-game guide stay identical without touching live game logic.
