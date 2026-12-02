# Mobile Test Plan

## Automated Checks

Run from the repository root:

```bash
npm install
npm run test:engine
npm run test:mobile
npm --prefix apps/mobile run typecheck
npm --prefix apps/mobile run doctor
```

## iOS Simulator Smoke Test

```bash
cd apps/mobile
cp .env.example .env
npx expo start --ios
```

Verify:

- App opens on the loading screen, then routes to auth or dashboard.
- Email/password sign-in persists after app restart.
- Dashboard lists games for the signed-in user.
- Solo game creation routes to `/game/[gameId]`.
- Board loads, selecting cells highlights the active word, and the native keyboard edits the guess.
- Submitting a valid guess calls `submit_game_guess`, refreshes the board, and shows latest guess feedback.
- Chat messages send and appear after realtime refresh.
- Profile save updates `profiles`.

## Device Test

Use a development build for push notifications:

```bash
cd apps/mobile
npx eas build --profile development --platform ios
```

Verify:

- Push permission prompt appears from dashboard.
- A row is inserted into `push_subscriptions` with `subscription.expo_push_token`.
- `send-turn-notification` can send to both web-push subscriptions and Expo push tokens.
- Deep links open the app:

```bash
xcrun simctl openurl booted "babblebattle://?invite=test-token"
```

## Known Manual Checks

- Multiplayer game creation inserts one accepted participant and one pending participant.
- Accepted friend list matches the web dashboard.
- Realtime refresh updates the board when another client solves or guesses.
- App resumes from background and refreshes the active game.
