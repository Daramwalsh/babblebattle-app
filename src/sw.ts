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

self.addEventListener("push", (event) => {
  console.log("[SW] Push event received");

  let data = {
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

  const options: any = {
    body: data.body,
    icon: data.icon || "/pwa-192x192.png",
    badge: "/pwa-192x192.png",
    data: { url: data.url || "/dashboard" },
    vibrate: [200, 100, 200],
    tag: data.tag || "babble-notification",
    renotify: true,
    requireInteraction: true,
  };

  // Also notify any open client tabs so they can refresh game state immediately
  event.waitUntil(
    Promise.all([
      self.registration.showNotification(data.title, options),
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(clients => {
        for (const client of clients) {
          client.postMessage({ type: 'PUSH_RECEIVED', url: data.url, tag: data.tag });
        }
      }),
    ])
  );
});

self.addEventListener("notificationclick", (event) => {
  console.log("[SW] Notification clicked");
  event.notification.close();

  const url = event.notification.data?.url || "/dashboard";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        for (const client of clientList) {
          if (client.url.includes(self.location.origin)) {
            client.navigate(url);
            return client.focus();
          }
        }
        return self.clients.openWindow(url);
      })
  );
});
