## Goal
Make Expo push notifications work for the Android native shell the same way they already work for iOS, without changing any existing PWA web-push behaviour.

## Current state
- `src/lib/nativeBridge.ts` detects the native shell via `window.ReactNativeWebView` + `BabbleBattleNative` UA, exposes `isNativeIOS()`, and listens for `EXPO_PUSH_TOKEN` messages from the native layer. The detection logic is platform-agnostic, so Android tokens already flow through.
- `src/components/NativePushBridge.tsx` stores the token in `push_subscriptions` with `subscription = { endpoint: "expo://<token>", expo: true, token, platform: ios|android }`. It labels Android rows as "Android Native".
- `supabase/functions/send-turn-notification/index.ts` already detects Expo subscriptions and routes to `https://exp.host/--/api/v2/push/send` with `channelId: "default"`, `priority: "high"`, `sound: "default"`. Same payload for iOS and Android.
- PWA web-push (RFC 8291) path is completely separate and untouched.

## What's actually missing for Android
The pipeline runs for Android, but Expo on Android needs a few extras to deliver reliably and look right:

1. **No `isNativeAndroid()` helper** — bridge can only positively identify iOS. Logging/labelling for Android relies on a negative check.
2. **Notification channel** — payload hard-codes `channelId: "default"`. Android only honours this if the native shell created a channel with that exact ID. We should send a channel ID we know the shell registers (`default`) and document the requirement; if the shell uses a different channel we should be able to pass it from the client.
3. **Android-only Expo fields missing** — `priority` should be `"high"` (✓ already), but Android also benefits from `channelId`, `icon`, and a fallback when `sound` isn't configured. iOS-only `_displayInForeground`/`badge` aren't needed for Android.
4. **Platform tagging on the row** — `platform` is stored in `subscription` JSON but never used server-side. Useful for future per-platform tuning and for debugging.

## Plan

### 1. `src/lib/nativeBridge.ts`
- Add `isNativeAndroid()` (mirrors `isNativeIOS`, matches `/Android/i`).
- No behavioural change to token delivery.

### 2. `src/components/NativePushBridge.tsx`
- Use the new helper so the device label is explicit ("Android Native" / "iOS Native" / "Native").
- Continue inserting the same `subscription` JSON shape (already includes `platform`).
- No change to dedupe / insert logic.

### 3. `supabase/functions/send-turn-notification/index.ts`
Only inside the existing Expo branch (Web Push path stays byte-for-byte the same):
- Read `subData.platform` (`"ios"` | `"android"` | undefined).
- Build the Expo message with platform-aware fields:
  - Both: `to`, `title`, `body`, `sound: "default"`, `priority: "high"`, `data: { url, tag }`.
  - Android only: `channelId: "default"`, `_displayInForeground: true` is iOS-only so skipped.
  - iOS only (preserve current behaviour): keep `channelId: "default"` too (harmless on iOS, and existing iOS installs already receive it).
- Keep all existing error handling, `DeviceNotRegistered` cleanup, and logging exactly as-is.

### 4. PWA path
No changes. Web-push detection (`!isExpo`) continues to route through RFC 8291 unchanged.

## Out of scope
- The actual Expo/React Native shell code (notification channel registration, permission prompts) lives outside this repo. We will document in code comments that the Android shell must register a notification channel with ID `default` for the payload above to surface correctly.
- No DB migration needed — `push_subscriptions.subscription` is already JSONB and already stores `platform`.

## Files touched
- `src/lib/nativeBridge.ts` (add helper)
- `src/components/NativePushBridge.tsx` (use helper for label)
- `supabase/functions/send-turn-notification/index.ts` (platform-aware Expo payload, Expo branch only)