# Accurate App Badges (PWA, iOS, Android)

## What's wrong today

Badge counts are only ever written by the running web app (`AppBadgeSync`), which needs a foreground tab to update. Nothing in the push pipeline touches the badge:

- The service worker `push` handler shows the notification but never calls `setAppBadge`, so a PWA badge stays stale until the app is opened.
- The Expo push message sent by `send-turn-notification` has no `badge` field, so iOS (and Android launchers that support badges) never get a count from the notification itself.
- `AppBadgeSync` clears the badge whenever the component unmounts or the user is briefly unresolved, which can zero a valid count.
- Because nothing runs while the phone is in Do Not Disturb, notifications land silently and the badge stays at its old value until the app is next opened and the 30s poll or visibility handler runs.

Net effect: the badge is only right while the app is open, which is exactly when it matters least.

## The fix

Make the badge count authoritative on the server and delivered with every push, so it updates without the app running — DND or not.

1. **Server-side count**: add a database function that returns the badge total for a user (games where it's their turn + pending friend requests + pending game invites), and call it in `send-turn-notification` right before sending, for the target user.
2. **Include the count in every push payload**: add `badge: <count>` to the web push JSON and to the Expo message (`badge` is respected by Expo for iOS and by Android launchers that support it).
3. **Service worker sets the badge**: in `src/sw.ts`, on `push`, call `navigator.setAppBadge(count)` (or `clearAppBadge()` when 0) alongside showing the notification. This runs even in DND, since the push still arrives.
4. **Clear on read**: when the app opens a game / dashboard and the count drops, `AppBadgeSync` re-syncs as it does now — plus set the badge on `notificationclick` in the SW so tapping a notification immediately reflects the new state.
5. **Harden `AppBadgeSync`**: stop clearing the badge on unmount, only clear on explicit sign-out; re-sync on `visibilitychange`, `focus`, `pageshow`, and on `PUSH_RECEIVED` messages from the SW instead of relying on a 30s poll.
6. **Native shell note**: for the Expo app, the badge is set by the incoming push payload. If the native shell also clears badges on app open, it should call `Notifications.setBadgeCountAsync(0)` only after the web layer reports its fresh count — otherwise it will fight the server value.

## Technical notes

- New Postgres function `public.get_badge_count(p_user_id uuid)` returning `int`, `security definer`, `search_path = public`, executed with the service role from the edge function.
- `send-turn-notification/index.ts`: compute the count once after `targetUserId` is resolved, inject into `notificationPayload` and into `expoMessage.badge`.
- `src/sw.ts`: guard with `"setAppBadge" in navigator`; ignore failures.
- `src/components/AppBadgeSync.tsx`: keep the realtime subscriptions, remove the unmount `setBadge(0)`, add SW message listener.
- Web-push PWA path and existing notification content are otherwise unchanged.

## Limitations to expect

- Android PWA/Chrome does not support `setAppBadge` on the home-screen icon in most launchers; the count will show on desktop Chrome and installed iOS/Android web apps where supported. In the Expo Android shell the badge depends on the launcher supporting numeric badges.
- iOS PWA badges require the app to be installed to the home screen and notification permission granted.
