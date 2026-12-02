# iOS Port Checklist

## Complete

- WebView shell mode that reuses the existing React web app directly for highest visual/behavior parity.
- Expo Router app scaffold.
- Supabase React Native client with AsyncStorage session persistence.
- Shared `@babblebattle/game-engine` package wired into Metro.
- Native auth screen.
- Native dashboard route.
- Solo game creation.
- Native board route at `/game/[gameId]`.
- Board generation/reconstruction through the shared engine.
- Guess submission through `submit_game_guess`.
- Supabase Realtime refresh for `game_guesses`, `game_words`, and `games`.
- iOS foreground refresh through React Native `AppState`.
- EAS build config.
- Native friend list on new-game screen.
- Friend request by username.
- Native invite link creation/copy/share.
- Multiplayer game creation with pending opponent.
- Native profile editing route.
- Native chat panel and realtime message refresh.
- Emoji reaction insert support.
- Expo push notification registration scaffold.
- Haptic feedback for board selection and guess submission.
- Saved guess hydration and board feedback rendering.
- Native invite deep-link claim on startup.
- Expo push token support in `send-turn-notification`.
- Mobile unit test config and CI workflow.

## Next

- Port full optimistic update flow from web `Game.tsx`.
- Port last-guess banners, gazumped overlay, score animations, and game-over overlay.
- Wire backend push sender to Expo push tokens, or add a compatibility layer that sends to both web-push subscriptions and Expo push tokens.
- Add avatar upload.
- Move dictionary files into bundled native assets or a cached download path.
- Add native integration tests once the JS toolchain is available.
