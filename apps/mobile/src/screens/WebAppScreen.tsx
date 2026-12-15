import { useEffect, useMemo, useRef, useState } from "react";
import * as Notifications from "expo-notifications";
import * as SplashScreen from "expo-splash-screen";
import { ActivityIndicator, BackHandler, Linking, Platform, StyleSheet, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView, type WebViewMessageEvent, type WebViewNavigation } from "react-native-webview";
import { clearNativeBadge, syncNativeBadgeForUser } from "../lib/nativeBadge";
import { registerNativePushForUser } from "../lib/nativePush";

const fallbackHtml = `
<!doctype html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #000000;
        color: #f9fafb;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      }
      main {
        max-width: 320px;
        padding: 24px;
        text-align: center;
      }
      code {
        display: block;
        margin-top: 12px;
        padding: 10px;
        border-radius: 8px;
        background: #1f2937;
        color: #93c5fd;
        word-break: break-word;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>BabbleBattle</h1>
      <p>Set EXPO_PUBLIC_WEB_APP_URL in apps/mobile/.env to load the existing web app.</p>
      <code>EXPO_PUBLIC_WEB_APP_URL=https://...</code>
    </main>
  </body>
</html>
`;

export function WebAppScreen() {
  const webAppUrl = process.env.EXPO_PUBLIC_WEB_APP_URL?.trim();
  const [loading, setLoading] = useState(Boolean(webAppUrl));
  const webViewRef = useRef<WebView>(null);
  const pendingBackAtRef = useRef(0);
  const registeredPushUserRef = useRef<string | null>(null);
  const lastBadgeSyncAtRef = useRef(0);
  const lastBadgeReadStateRef = useRef("");
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top + 8, 44);

  const source = useMemo(() => {
    if (webAppUrl) return { uri: withNativeParam(webAppUrl) };
    return { html: fallbackHtml };
  }, [webAppUrl]);

  useEffect(() => {
    const subscription = Notifications.addNotificationReceivedListener(async (notification) => {
      const data = notification.request.content.data ?? {};
      const badge = data.badge;
      const action = data.action;
      const gameId = data.game_id;

      if (typeof badge === "number") {
        await Notifications.setBadgeCountAsync(badge);
      }

      if (action === "clear" && typeof gameId === "string") {
        await dismissPresentedNotifications(gameId);
      }
    });

    return () => {
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    if (Platform.OS !== "android") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!webViewRef.current || !webAppUrl) return false;
      pendingBackAtRef.current = Date.now();
      webViewRef.current.injectJavaScript(androidBackScript);
      return true;
    });
    return () => subscription.remove();
  }, [webAppUrl]);

  const handleNavigation = (event: WebViewNavigation) => {
    const url = event.url;
    if (url.startsWith("mailto:") || url.startsWith("tel:")) {
      Linking.openURL(url);
      return false;
    }
    return true;
  };

  const handleMessage = async (event: WebViewMessageEvent) => {
    try {
      const payload = JSON.parse(event.nativeEvent.data);
      if (payload?.type === "native-back-root") {
        const requestedAt = pendingBackAtRef.current;
        pendingBackAtRef.current = 0;
        if (Platform.OS === "android" && requestedAt > 0 && Date.now() - requestedAt < 2000 && webAppUrl) {
          const page = new URL(event.nativeEvent.url);
          const app = new URL(webAppUrl);
          if (page.origin === app.origin && ["/", "/auth", "/dashboard"].includes(page.pathname)) {
            BackHandler.exitApp();
          }
        }
        return;
      }
      if (payload?.type === "SET_BADGE") {
        await Notifications.setBadgeCountAsync(typeof payload.count === "number" ? payload.count : 0);
      }
      if (payload?.type === "CLEAR_NOTIFICATIONS") {
        await dismissPresentedNotifications(typeof payload.gameId === "string" ? payload.gameId : undefined);
      }
      if (payload?.type === "web-console") {
        console.log(`[WebView:${payload.level}]`, payload.message);
      }
      if (payload?.type === "native-auth-cleared") {
        registeredPushUserRef.current = null;
        lastBadgeSyncAtRef.current = 0;
        lastBadgeReadStateRef.current = "";
        clearNativeBadge();
      }
      if (payload?.type === "native-auth" && typeof payload.userId === "string") {
        const session = {
          accessToken: payload.accessToken,
          refreshToken: payload.refreshToken,
        };

        if (registeredPushUserRef.current !== payload.userId) {
          registeredPushUserRef.current = payload.userId;
          registerNativePushForUser(payload.userId, session).then((result) => {
            console.log(`[Push] Native registration status: ${result.status}`);
            if (result.token) {
              injectExpoPushToken(webViewRef.current, result.token);
            }
          });
        }

        const now = Date.now();
        const readState = JSON.stringify(payload.lastChatReadByGameId ?? {});
        if (now - lastBadgeSyncAtRef.current > 30_000 || readState !== lastBadgeReadStateRef.current) {
          lastBadgeSyncAtRef.current = now;
          lastBadgeReadStateRef.current = readState;
          syncNativeBadgeForUser(payload.userId, session, payload.lastChatReadByGameId).then((count) => {
            console.log(`[Badge] Native badge count: ${count}`);
          });
        }
      }
    } catch {
      console.log("[WebView]", event.nativeEvent.data);
    }
  };

  const finishInitialLoad = () => {
    setLoading(false);
    SplashScreen.hideAsync().catch((error) => {
      console.warn("[Splash] Failed to hide splash screen", error);
    });
  };

  return (
    <SafeAreaView style={styles.screen} edges={["bottom"]}>
      <View style={[styles.webviewFrame, { paddingTop: topInset }]}>
        {loading ? (
          <View style={[styles.loading, { paddingTop: topInset }]}>
            <ActivityIndicator color="#E4004F" />
          </View>
        ) : null}
        <WebView
          ref={webViewRef}
          source={source}
          style={styles.webview}
          originWhitelist={["*"]}
          onLoadEnd={finishInitialLoad}
          onError={(event) => console.warn("[WebView:onError]", event.nativeEvent)}
          onHttpError={(event) => console.warn("[WebView:onHttpError]", event.nativeEvent)}
          onContentProcessDidTerminate={() => {
            console.warn("[WebView] content process terminated; reloading");
            webViewRef.current?.reload();
          }}
          onMessage={handleMessage}
          injectedJavaScriptBeforeContentLoaded={webBridgeScript}
          onShouldStartLoadWithRequest={handleNavigation}
          allowsBackForwardNavigationGestures
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          mediaPlaybackRequiresUserAction={false}
          setSupportMultipleWindows={false}
          keyboardDisplayRequiresUserAction={false}
          hideKeyboardAccessoryView
          contentInsetAdjustmentBehavior="never"
        />
      </View>
    </SafeAreaView>
  );
}

function withNativeParam(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    url.searchParams.set("native", "1");
    return url.toString();
  } catch {
    return rawUrl;
  }
}

function injectExpoPushToken(webView: WebView | null, token: string) {
  webView?.injectJavaScript(`
    (function () {
      var token = ${JSON.stringify(token)};
      window.__babbleExpoPushToken = token;
      if (typeof window.setExpoPushToken === 'function') {
        window.setExpoPushToken(token);
      }
      window.dispatchEvent(new CustomEvent('babble-expo-push-token', {
        detail: { token: token }
      }));
    })();
    true;
  `);
}

async function dismissPresentedNotifications(gameId?: string) {
  const notifications = await Notifications.getPresentedNotificationsAsync();

  await Promise.all(
    notifications.map(async (notification) => {
      const data = notification.request.content.data ?? {};
      if (!gameId || data.game_id === gameId) {
        await Notifications.dismissNotificationAsync(notification.request.identifier);
      }
    }),
  );
}

// The hosted SPA uses local state for chat, so browser history alone cannot close it.
const androidBackScript = `
(function () {
  var chat = Array.from(document.querySelectorAll('h3')).find(function (heading) {
    return heading.textContent.trim() === 'Game Chat' && heading.getClientRects().length > 0;
  });
  if (chat) {
    var close = chat.parentElement && chat.parentElement.querySelector('button');
    if (close) { close.click(); return; }
  }

  // Radix dialogs and menus listen for Escape; dismiss them before routing.
  var overlays = Array.from(document.querySelectorAll(
    '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]'
  ));
  if (overlays.some(function (element) { return element.getClientRects().length > 0; })) {
    document.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'Escape', code: 'Escape', bubbles: true, cancelable: true
    }));
    return;
  }

  var path = window.location.pathname.replace(/\\/$/, '') || '/';
  if (path === '/' || path === '/auth' || path === '/dashboard') {
    window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'native-back-root' }));
    return;
  }

  // React Router tracks same-document history in history.state.idx.
  if (window.history.state && window.history.state.idx > 0) {
    window.history.back();
  } else {
    // Deep links have no in-app history. Keep the native-shell flag on fallback.
    window.location.replace('/dashboard?native=1');
  }
})();
true;
`;

const webBridgeScript = `
(function () {
  if (window.__babbleNativeDiagnosticsInstalled) return;
  window.__babbleNativeDiagnosticsInstalled = true;
  function send(level, args) {
    try {
      window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify({
        type: 'web-console',
        level: level,
        message: Array.prototype.slice.call(args).map(function (item) {
          if (item instanceof Error) return item.stack || item.message;
          if (typeof item === 'object') {
            try { return JSON.stringify(item); } catch (_) { return String(item); }
          }
          return String(item);
        }).join(' ')
      }));
    } catch (_) {}
  }
  ['log', 'warn', 'error'].forEach(function (level) {
    var original = console[level];
    console[level] = function () {
      send(level, arguments);
      if (original) original.apply(console, arguments);
    };
  });
  window.addEventListener('error', function (event) {
    send('error', [event.message + ' at ' + event.filename + ':' + event.lineno + ':' + event.colno]);
  });
  window.addEventListener('unhandledrejection', function (event) {
    send('error', ['Unhandled rejection: ' + (event.reason && (event.reason.stack || event.reason.message) || event.reason)]);
  });
  function postAuthUser() {
    try {
      var lastChatReadByGameId = {};
      for (var j = 0; j < localStorage.length; j++) {
        var readKey = localStorage.key(j);
        if (!readKey || readKey.indexOf('chat-last-read-') !== 0) continue;
        var gameId = readKey.replace('chat-last-read-', '');
        var readAt = localStorage.getItem(readKey);
        if (gameId && readAt) lastChatReadByGameId[gameId] = readAt;
      }

      for (var i = 0; i < localStorage.length; i++) {
        var key = localStorage.key(i);
        if (!key || key.indexOf('auth-token') === -1) continue;
        var value = localStorage.getItem(key);
        if (!value) continue;
        var parsed = JSON.parse(value);
        var session = parsed && (parsed.currentSession || parsed.session || parsed);
        var user = session && session.user || parsed && parsed.user;
        var userId = user && user.id;
        var accessToken = session && session.access_token;
        var refreshToken = session && session.refresh_token;
        if (userId && window.ReactNativeWebView) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'native-auth',
            userId: userId,
            accessToken: accessToken,
            refreshToken: refreshToken,
            lastChatReadByGameId: lastChatReadByGameId
          }));
          return;
        }
      }
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({
          type: 'native-auth-cleared'
        }));
      }
    } catch (error) {
      send('warn', ['native auth bridge failed', error && error.message]);
    }
  }
  window.addEventListener('storage', postAuthUser);
  window.addEventListener('focus', postAuthUser);
  setInterval(postAuthUser, 3000);
  setTimeout(postAuthUser, 500);
})();
true;
`;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#000000",
  },
  webviewFrame: {
    flex: 1,
    backgroundColor: "#000000",
  },
  webview: {
    flex: 1,
    backgroundColor: "#000000",
  },
  loading: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    backgroundColor: "#000000",
    zIndex: 2,
  },
});
