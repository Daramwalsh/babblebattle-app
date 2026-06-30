/**
 * Bridge between the web app and a native shell (Expo / React Native WebView).
 *
 * Detection:
 *   - `window.ReactNativeWebView` is injected by react-native-webview.
 *   - We also accept a UA marker `BabbleBattleNative` set via `customUserAgent`
 *     on the native WebView config, which lets the server side detect natives too.
 *
 * Push token flow (Expo iOS):
 *   1. Native shell requests notification permission and obtains an Expo push token.
 *   2. Native shell delivers it to the web layer in either of two ways:
 *        a) window.__EXPO_PUSH_TOKEN__ = "ExponentPushToken[...]" (set before load)
 *        b) window.ReactNativeWebView.postMessage(JSON.stringify({
 *             type: "EXPO_PUSH_TOKEN", token: "ExponentPushToken[...]"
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

type TokenListener = (token: string) => void;
const listeners = new Set<TokenListener>();
let cachedToken: string | null = null;

function deliver(token: string) {
  if (!token || cachedToken === token) return;
  cachedToken = token;
  for (const l of listeners) {
    try { l(token); } catch (e) { console.warn("[Native] token listener error", e); }
  }
}

if (typeof window !== "undefined") {
  // (a) Token set before the app booted
  const preset = (window as any).__EXPO_PUSH_TOKEN__;
  if (typeof preset === "string" && preset.length > 0) {
    queueMicrotask(() => deliver(preset));
  }

  // (b) Messages posted from the native shell
  const handleMessage = (ev: MessageEvent) => {
    try {
      const raw = typeof ev.data === "string" ? ev.data : null;
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed?.type === "EXPO_PUSH_TOKEN" && typeof parsed.token === "string") {
        deliver(parsed.token);
      }
    } catch {
      /* ignore non-JSON messages */
    }
  };
  window.addEventListener("message", handleMessage);
  // RN WebView on Android dispatches on `document`
  document.addEventListener("message", handleMessage as EventListener);

  // Allow native to push the token at any time via a global function
  (window as any).setExpoPushToken = (token: string) => deliver(token);
}

export function onExpoPushToken(listener: TokenListener): () => void {
  listeners.add(listener);
  if (cachedToken) {
    try { listener(cachedToken); } catch { /* noop */ }
  }
  return () => listeners.delete(listener);
}

/** Ask the native shell to request permission and send back a token. */
export function requestNativePushToken() {
  if (!isNativeApp()) return;
  try {
    (window as any).ReactNativeWebView?.postMessage(
      JSON.stringify({ type: "REQUEST_EXPO_PUSH_TOKEN" })
    );
  } catch (e) {
    console.warn("[Native] failed to request push token", e);
  }
}
