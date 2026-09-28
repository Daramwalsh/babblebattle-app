# Project Architecture Decisions

- Theme banner images use a private `theme-banners` Supabase Storage bucket and short-lived signed URLs, because workspace policy blocks public buckets while authenticated players still need reliable image access.
- Themed game-board banners are separate 1300×100 PNGs stored in the same private bucket and shown in place of the board's text theme strip, so dashboard artwork and in-game artwork remain independent.
- Dashboard game cards use an 80/20 player-and-status grid inside one whole-card scaler, so finished, active, and pending details retain their proportions on narrow screens.