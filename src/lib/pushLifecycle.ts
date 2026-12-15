/**
 * Client-side helpers for managing push notification lifecycle.
 *
 * These are used to clear stale notifications when the user has already
 * seen or acted on an event (e.g. opened a game, submitted a guess).
 */
import { clearNativeNotifications, setNativeBadgeCount, isNativeApp } from '@/lib/nativeBridge';
import { supabase } from '@/integrations/supabase/client';


export const GAME_NOTIFICATION_TAG_PREFIX = 'game-';
export const GENERAL_NOTIFICATION_TAG = 'babble-general';
export const LEGACY_NOTIFICATION_TAG = 'babble-notification';

function gameTag(gameId: string): string {
  return `${GAME_NOTIFICATION_TAG_PREFIX}${gameId}`;
}

/** Ask the service worker to close all notifications for a specific game. */
export async function clearGameNotifications(gameId: string): Promise<void> {
  if (isNativeApp()) {
    await clearNativeNotifications(gameId);
    return;
  }

  const registration = await navigator.serviceWorker?.ready;
  if (!registration) return;

  try {
    // Close everything tagged for this game plus anything whose payload points
    // at this game (covers legacy/generic tags from older releases).
    const all = await registration.getNotifications();
    const tag = gameTag(gameId);
    all.forEach((n) => {
      const data: any = n.data ?? {};
      const url = data.url ?? data.gameUrl;
      const matches =
        n.tag === tag ||
        data.gameId === gameId ||
        data.game_id === gameId ||
        (typeof url === 'string' && url.includes(`/game/${gameId}`));
      if (matches) n.close();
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
  if (isNativeApp()) {
    await setNativeBadgeCount(count);
    return;
  }

  const registration = await navigator.serviceWorker?.ready;
  if (!registration?.active) return;
  registration.active.postMessage({ type: 'SET_BADGE', count });
}

/**
 * Synchronise the authoritative badge count across native devices
 * without displaying a visible notification.
 */
export async function syncNativeBadge(gameId?: string): Promise<void> {
  if (!isNativeApp()) return;
  try {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session?.access_token) return;
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/send-turn-notification`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ type: 'badge_sync', game_id: gameId ?? null }),
    });

    if (!response.ok) {
      throw new Error(`Badge sync failed: ${response.status}`);
    }
  } catch (e) {
    console.warn('[Push] badge sync failed', e);
  }
}

