/**
 * Client-side helpers for managing push notification lifecycle.
 *
 * These are used to clear stale notifications when the user has already
 * seen or acted on an event (e.g. opened a game, submitted a guess).
 */

export const GAME_NOTIFICATION_TAG_PREFIX = 'game-';
export const GENERAL_NOTIFICATION_TAG = 'babble-general';
export const LEGACY_NOTIFICATION_TAG = 'babble-notification';

function gameTag(gameId: string): string {
  return `${GAME_NOTIFICATION_TAG_PREFIX}${gameId}`;
}

/** Ask the service worker to close all notifications for a specific game. */
export async function clearGameNotifications(gameId: string): Promise<void> {
  const registration = await navigator.serviceWorker?.ready;
  if (!registration) return;

  // Close everything tagged for this game. The edge function uses a single
  // consistent tag `game-{gameId}` for all game-related notifications.
  const tagged = await registration.getNotifications({ tag: gameTag(gameId) });
  tagged.forEach((n) => n.close());

  // Backwards compatibility: older notifications may still carry the legacy
  // generic tag. Filter by URL to avoid closing unrelated alerts.
  try {
    const legacy = await registration.getNotifications({ tag: LEGACY_NOTIFICATION_TAG });
    legacy.forEach((n) => {
      const url = n.data?.url ?? n.data?.gameUrl;
      if (typeof url === 'string' && url.includes(`/game/${gameId}`)) {
        n.close();
      }
    });
  } catch {
    /* getNotifications may be unsupported in some browsers */
  }
}

/** Trigger an immediate badge refresh across the app. */
export function requestBadgeRefresh(): void {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent('babble:refresh-badge'));
}

/** Ask the service worker to apply a specific badge count immediately. */
export async function applyBadgeCount(count: number): Promise<void> {
  const registration = await navigator.serviceWorker?.ready;
  if (!registration?.active) return;
  registration.active.postMessage({ type: 'SET_BADGE', count });
}
