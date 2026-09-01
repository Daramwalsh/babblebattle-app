# Notification behaviour: what actually happens today

## Confirmed setup

Your active push devices are split between two worlds:

- 6 rows are browser/PWA web-push endpoints (Apple Web Push / FCM web endpoints).
- 3 rows are Expo native tokens: `d4b146b5…` (Android), `e21008ad…` (iOS + Android).

You are testing on the native Expo shell, and that is where the lifecycle logic does not run.

## Current behaviour, path by path

### Sending (works)
`send-turn-notification` builds one payload per event, adds a `game-{gameId}` tag, `game_id`, and an authoritative `badge` count from `get_badge_count`, dedupes devices by Expo token, then sends via Web Push (RFC 8291) or the Expo Push API with `channelId: "default"`. Recent logs show `Result: 1/1 sent` / `2/2 sent`, 0 expired, 0 dupes — delivery itself is healthy.

### Clearing on PWA (works)
`clearGameNotifications()` calls `registration.getNotifications()` and closes anything tagged `game-{id}` or whose data points at that game. `Game.tsx` runs it on entry, visibility change, focus, pageshow, incoming push, and after a guess, then fires `babble:refresh-badge`, which `AppBadgeSync` answers with a `get_badge_count` RPC + `setAppBadge`.

### Clearing on native (does NOT work)
For a native device the only thing the web layer can do is `window.ReactNativeWebView.postMessage({ type: 'CLEAR_NOTIFICATIONS', gameId })` and `{ type: 'SET_BADGE', count }` (see `src/lib/nativeBridge.ts`). Nothing in this repo receives those messages — they must be handled inside the Expo app. If the shell has no `onMessage` handler calling `Notifications.dismissNotificationAsync` / `setBadgeCountAsync`, then:

- The notification tray keeps every old "your turn" alert, even after you open the game and play.
- Each turn stacks a new notification instead of replacing the previous one (Expo Android has no `tag` equivalent in the current payload, so nothing collapses).
- The icon badge only ever changes when a *new push arrives* (the OS applies the `badge` field). Reading a game never lowers it, because the app-side `setAppBadge` call is a PWA API that does nothing inside the WebView.

That single missing bridge explains all three symptoms: stale alerts, stacking alerts, and a badge that only moves on incoming pushes.

### Secondary issue seen in logs
Some pushes carry `Badge count … : 0` while others carry `1` for the same user seconds apart. Worth confirming `get_badge_count` counts the same set of items the dashboard shows (turn games + pending invites + pending friend requests) and is not racing the turn write.

## What can be fixed inside this project

1. **Collapse/replace native notifications per game.** Add Android `collapseKey`/`categoryId` style grouping and a stable `identifier` in the Expo payload so a new turn alert for a game replaces the old one instead of stacking.
2. **Server-side dismissal signal.** Include `game_id` and an explicit `action: "clear"` capability so the shell (once it listens) can dismiss by game.
3. **Push a zero/updated badge after the user acts.** When `submit_game_guess` hands the turn over, send a silent (data-only, no title/body) Expo push to the *player who just moved* carrying their new badge count. This makes the badge drop on the device even though the web layer can't set it — no extra visible notification.
4. **Audit `get_badge_count`** against the dashboard's own definition and make the turn-notification flow read it after the turn write commits.

## What must be done in the Expo shell (outside this repo)

- Add a WebView `onMessage` handler for `CLEAR_NOTIFICATIONS` (call `Notifications.dismissNotificationAsync` / `dismissAllAsync` filtered by `data.game_id`) and `SET_BADGE` (`Notifications.setBadgeCountAsync`).
- Handle received data-only pushes in the background to update the badge.

I can implement items 1–4 now, and give you the exact snippet to paste into the Expo shell for the two message handlers.

## Suggested next step

Confirm you want me to proceed with the server/client changes (1–4) plus the Expo shell snippet, or whether you'd rather I only investigate the badge-count discrepancy first.
