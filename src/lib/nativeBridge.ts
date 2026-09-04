/**
 * Bridge between the web app and a native shell (Expo / React Native WebView).
 *
 * Detection:
 *   - `window.ReactNativeWebView` is injected by react-native-webview.
 *   - We also accept a UA marker `BabbleBattleNative` set via `customUserAgent`
 *     on the native WebView config, which lets the server side detect natives too.
 *
 * Push token flow (Expo iOS/Android):
 *   1. Native shell requests notification permission and obtains an Expo push token.
 *   2. Native shell delivers it to the web layer in either of two ways:
 *        a) window.__EXPO_PUSH_TOKEN__ = "ExponentPushToken[...]" (set before load)
 *        b) window.ReactNativeWebView.postMessage(JSON.stringify({
 *             type: "EXPO_PUSH_TOKEN", token: "ExponentPushToken[...]", platform: "android"
 *           })) — we mirror that into a "message" window event the web listens for.
 *   3. The web layer stores it as a push_subscriptions row with a synthetic
 *      `subscription` payload so the existing notification pipeline can route to
 *      Expo Push later.
 */

export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false;
  if ((window as any).ReactNativeWebView) return true;
  if (/BabbleBattleNative/i.test(navigator.userAgent || "")) return true;
  return false;
}

export function isNativeIOS(): boolean {
  if (!isNativeApp()) return false;
  return /iPhone|iPad|iPod|iOS/i.test(navigator.userAgent || "");
}

export function isNativeAndroid(): boolean {
  if (!isNativeApp()) return false;
  return /Android/i.test(navigator.userAgent || "");
}

export type NativePushPlatform = "ios" | "android" | "unknown";

type TokenListener = (token: string, platform: NativePushPlatform) => void;
const listeners = new Set<TokenListener>();
let cachedToken: { token: string; platform: NativePushPlatform } | null = null;

function normalizePlatform(platform?: unknown): NativePushPlatform {
  if (typeof platform !== "string") return detectNativePlatform();
  if (/android/i.test(platform)) return "android";
  if (/ios|iphone|ipad|ipod/i.test(platform)) return "ios";
  return "unknown";
}

export function detectNativePlatform(): NativePushPlatform {
  if (isNativeAndroid()) return "android";
  if (isNativeIOS()) return "ios";
  return "unknown";
}

function deliver(token: string, platform: NativePushPlatform = detectNativePlatform()) {
  if (!token) return;
  if (cachedToken?.token === token && cachedToken.platform === platform) return;
  cachedToken = { token, platform };
  for (const l of listeners) {
    try { l(token, platform); } catch (e) { console.warn("[Native] token listener error", e); }
  }
}

function maybeDeliverTokenPayload(payload: unknown) {
  if (typeof payload === "string" && payload.length > 0) {
    deliver(payload);
    return;
  }
  if (!payload || typeof payload !== "object") return;

  const value = payload as { token?: unknown; platform?: unknown; data?: { token?: unknown; platform?: unknown } };
  const token = typeof value.token === "string" ? value.token :
    typeof value.data?.token === "string" ? value.data.token : null;
  if (!token) return;

  deliver(token, normalizePlatform(value.platform ?? value.data?.platform));
}

if (typeof window !== "undefined") {
  // (a) Token set before the app booted
  const preset = (window as any).__EXPO_PUSH_TOKEN__;
  queueMicrotask(() => maybeDeliverTokenPayload(preset));

  // (b) Messages posted from the native shell
  const handleMessage = (ev: MessageEvent) => {
    try {
      const raw = typeof ev.data === "string" ? ev.data : null;
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.type === "EXPO_PUSH_TOKEN" && typeof parsed.token === "string") {
        deliver(parsed.token, normalizePlatform(parsed.platform));
      } else if (parsed?.type === "EXPO_PUSH_TOKEN") {
        maybeDeliverTokenPayload(parsed);
      } else if (typeof parsed?.type === "string") {
        // Re-broadcast every other native message so app code can react to it
        // (e.g. PUSH_RECEIVED / NOTIFICATION_CLICKED while a game is open).
        window.dispatchEvent(new CustomEvent("babble:native-message", { detail: parsed }));
      }
    } catch {
      /* ignore non-JSON messages */
    }
  };
  window.addEventListener("message", handleMessage);
  // RN WebView on Android dispatches on `document`
  document.addEventListener("message", handleMessage as EventListener);

  // Allow native to push a notification event at any time via a global function
  (window as any).babbleNativeEvent = (payload: unknown) => {
    const detail = typeof payload === "string" ? { type: payload } : payload;
    window.dispatchEvent(new CustomEvent("babble:native-message", { detail }));
  };


  // Allow native to push the token at any time via a global function
  (window as any).setExpoPushToken = (tokenOrPayload: unknown, platform?: unknown) => {
    if (typeof tokenOrPayload === "string") {
      deliver(tokenOrPayload, normalizePlatform(platform));
      return;
    }
    maybeDeliverTokenPayload(tokenOrPayload);
  };
}

export function onExpoPushToken(listener: TokenListener): () => void {
  listeners.add(listener);
  if (cachedToken) {
    try { listener(cachedToken.token, cachedToken.platform); } catch { /* noop */ }
  }
  return () => listeners.delete(listener);
}

/** Ask the native shell to request permission and send back a token. */
export function requestNativePushToken(reason = "sync"): boolean {
  if (!isNativeApp()) return false;
  try {
    (window as any).ReactNativeWebView?.postMessage(
      JSON.stringify({
        type: "REQUEST_EXPO_PUSH_TOKEN",
        platform: detectNativePlatform(),
        reason,
      })
    );
    return true;
  } catch (e) {
    console.warn("[Native] failed to request push token", e);
    return false;
  }
}

/** Post an arbitrary message to the native shell (no-op on web). */
function postToNative(payload: Record<string, unknown>): boolean {
  if (!isNativeApp()) return false;
  try {
    (window as any).ReactNativeWebView?.postMessage(JSON.stringify(payload));
    return true;
  } catch (e) {
    console.warn("[Native] postMessage failed", e);
    return false;
  }
}

/** Ask the native shell to dismiss notifications (optionally only for one game). */
export function clearNativeNotifications(gameId?: string): boolean {
  return postToNative({ type: "CLEAR_NOTIFICATIONS", gameId: gameId ?? null });
}

/** Ask the native shell to set the app icon badge count. */
export function setNativeBadgeCount(count: number): boolean {
  return postToNative({ type: "SET_BADGE", count });
}

/** Subscribe to arbitrary messages posted by the native shell. */
export function onNativeMessage(cb: (msg: { type: string; [k: string]: unknown }) => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handler = (e: Event) => {
    const detail = (e as CustomEvent).detail;
    if (detail && typeof detail.type === "string") cb(detail);
  };
  window.addEventListener("babble:native-message", handler);
  return () => window.removeEventListener("babble:native-message", handler);
}
