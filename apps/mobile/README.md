# BabbleBattle Mobile

Expo React Native port of the BabbleBattle web app.

## Recommended First iOS Mode

The default mobile entry point now loads the existing BabbleBattle web app in a native `WebView`.
This reuses the current React game UI and behavior directly, which is the closest path to visual and gameplay parity.

## Setup

1. Install dependencies from the repository root:

   ```bash
   npm install
   ```

2. Copy the environment file:

   ```bash
   cp apps/mobile/.env.example apps/mobile/.env
   ```

3. Fill in:

   ```text
   EXPO_PUBLIC_SUPABASE_URL
   EXPO_PUBLIC_SUPABASE_ANON_KEY
   EXPO_PUBLIC_WEB_APP_URL
   ```

4. Run the iOS app:

   ```bash
   cd apps/mobile
   npx expo start --ios
   ```

## Current Native Scope

- WebView shell that reuses the existing React web app for exact first-pass parity.
- Email/password auth through Supabase.
- Dashboard list of games for the signed-in user.
- Solo game creation.
- Multiplayer game creation with accepted friends.
- Friend requests and native invite links.
- Native game board route at `/game/[gameId]`.
- Board generation/reconstruction through `@babblebattle/game-engine`.
- Guess submission through the existing `submit_game_guess` RPC.
- Saved guess feedback rendering.
- Native chat and emoji reactions.
- Expo push registration.
- Profile editing.

## Validation

See `TESTING.md` for automated checks, simulator smoke tests, and physical-device push notification checks.

## Remaining Port Work

- Multiplayer friend invite UI.
- Full realtime event parity from `useGameRealtime`.
- Last-guess banners, gazumped overlay, score animations, and game-over overlay.
- Avatar upload.
- Production visual polish and device testing.
