/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from "workbox-precaching";
import { clientsClaim } from "workbox-core";

declare const self: ServiceWorkerGlobalScope;

// Activate new SW immediately without waiting for tabs to close
self.skipWaiting();
clientsClaim();

// Clean up old precache entries
cleanupOutdatedCaches();

// Workbox will inject the precache manifest here
precacheAndRoute(self.__WB_MANIFEST);

// ─── Push Notification Handlers (migrated from public/sw.js) ───

function applyBadge(count: unknown) {
  if (typeof count !== "number" || !Number.isFinite(count)) return Promise.resolve();
  const nav = self.navigator as any;
  try {
    if (count > 0 && typeof nav.setAppBadge === "function") {
      return nav.setAppBadge(count).catch(() => {});
    }
    if (count <= 0 && typeof nav.clearAppBadge === "function") {
      return nav.clearAppBadge().catch(() => {});
    }
  } catch {
    /* badging unsupported */
  }
  return Promise.resolve();
}

self.addEventListener("push", (event) => {
  console.log("[SW] Push event received");

  let data: any = {
    title: "Your turn!",
    body: "It's your move in BabbleBattle",
    icon: "/pwa-192x192.png",
    url: "/dashboard",
    tag: "babble-notification",
  };

  if (event.data) {
    try {
      data = { ...data, ...event.data.json() };
    } catch (e) {
      console.error("[SW] Failed to parse push data:", e);
    }
  }

  // Extract a game id from the payload if present so the notification can be
  // cleared as a group later.
  const gameId = data.game_id || data.gameId;
  const isSilent = data.silent === true || data.action === "clear";

  const options: any = {
    body: data.body,
    icon: data.icon || "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    data: { url: data.url || "/dashboard", badge: data.badge, gameId, tag: data.tag },
    vibrate: [200, 100, 200],
    tag: data.tag || "babble-notification",
    renotify: true,
    requireInteraction: true,
  };

  // Silent/data-only push: just refresh the badge and dismiss stale alerts.
  const closeStale = async () => {
    if (!gameId) return;
    const existing = await self.registration.getNotifications();
    existing.forEach((n) => {
      const d: any = n.data ?? {};
      if (n.tag === `game-${gameId}` || d.gameId === gameId) n.close();
    });
  };

  // Also notify any open client tabs so they can refresh game state immediately
  event.waitUntil(
    Promise.all([
      isSilent ? closeStale() : self.registration.showNotification(data.title, options),
      applyBadge(data.badge),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
        for (const client of clients) {
          client.postMessage({ type: 'PUSH_RECEIVED', url: data.url, tag: data.tag, badge: data.badge, gameId, silent: isSilent });
        }
      }),
    ])
  );

});

self.addEventListener("notificationclick", (event) => {
  console.log("[SW] Notification clicked");
  event.notification.close();

  const url = event.notification.data?.url || "/dashboard";
  const badge = event.notification.data?.badge;
  const gameId = event.notification.data?.gameId;

  event.waitUntil(
    Promise.all([
      applyBadge(badge),
      self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          client.postMessage({ type: 'NOTIFICATION_CLICKED', url, gameId, badge });
          if (client.url.includes(self.location.origin)) {
            client.navigate(url);
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      }),
    ])
  );
});

// Allow the app to ask the SW to update the badge or clear notifications
self.addEventListener("message", (event: any) => {
  if (event.data?.type === "SET_BADGE") {
    event.waitUntil?.(applyBadge(event.data.count));
    return;
  }

  if (event.data?.type === "CLEAR_NOTIFICATIONS" && event.data?.gameId) {
    event.waitUntil?.(
      self.registration.getNotifications({ tag: `game-${event.data.gameId}` }).then((notifications) => {
        notifications.forEach((n) => n.close());
      })
    );
    return;
  }
});

