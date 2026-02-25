

## Fix: Push Subscription Enrollment Failing Silently

### Problem
The VAPID keys match between client (.env) and server (Supabase secrets), so the 403 errors were caused by **old subscriptions created before a key change**. Those old records were correctly cleaned up by the Edge Function. However, **new subscriptions are never being re-created** -- the `push_subscriptions` table is completely empty.

The client-side `ensureSubscription` flow is failing silently somewhere in the browser, most likely at:
1. `navigator.serviceWorker.ready` timing out (10s may not be enough on slow connections)
2. `pushManager.subscribe()` failing silently
3. The Supabase INSERT succeeding but being rolled back by some constraint

### Plan

#### 1. Add diagnostic logging to the Edge Function
Add a log line at the top of the function that prints the first and last 4 characters of `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` so we can confirm they're loaded correctly without exposing the full values.

**File**: `supabase/functions/send-turn-notification/index.ts`
- After reading the env vars (around line 309-311), add:
```
console.log(`[notify] VAPID pub=${vapidPublicKey.slice(0,4)}...${vapidPublicKey.slice(-4)}, priv=${vapidPrivateKey.slice(0,4)}...${vapidPrivateKey.slice(-4)}, sub=${vapidSubject}`);
```

#### 2. Make `usePushNotifications` more robust with visible diagnostics
**File**: `src/hooks/usePushNotifications.ts`
- Add detailed `console.log` at every step of `ensureSubscription` so failures are visible in browser DevTools
- Increase the SW ready timeout from 10s to 20s
- Add a fallback: if `navigator.serviceWorker.ready` times out, attempt explicit registration of the SW file
- Log the exact error when `pushManager.subscribe()` fails

#### 3. Add explicit SW registration fallback in `PushNotificationSync`
**File**: `src/components/PushNotificationSync.tsx`
- Before relying on `navigator.serviceWorker.ready`, check if a controller exists; if not, explicitly call `navigator.serviceWorker.register('/sw.js')` first
- This handles the case where the PWA's auto-registration hasn't completed yet

#### 4. Add a visible toast on subscription failure
**File**: `src/hooks/usePushNotifications.ts`
- When `ensureSubscription` fails (returns null after permission is granted), surface the error so users know something went wrong instead of silently failing

### Technical Details

The root cause is likely that `vite-plugin-pwa` with `injectManifest` strategy builds the service worker as a hashed file (e.g., `sw.js`), and `navigator.serviceWorker.ready` waits for a **controlling** service worker. On first visit or after a cache clear, the SW may not yet be controlling the page, causing the 10-second timeout to fire before the SW activates.

The fix ensures:
- The SW is explicitly registered if not already controlling
- Timeouts are more generous  
- Failures produce visible feedback
- Edge Function logs confirm key alignment on every invocation
