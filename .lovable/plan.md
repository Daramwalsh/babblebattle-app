# Notification Management: What's Missing

## Already solid

- Web Push (RFC 8291) + Expo push for iOS/Android, deduped per device.
- Server-authoritative badge count delivered in every push payload.
- Dead-subscription cleanup (403/404/410 and Expo `DeviceNotRegistered`).
- Turn, chat, invite, friend, game-outcome and expiry-warning triggers.

## The gaps

1. **No settings UI at all.** The `notification_preferences` table exists (turn notifications, turn reminders, reminder delay) but nothing in the app reads or writes it, and the send function never checks it. Every user gets every notification with no way to opt out.
2. **No per-type control.** Chat messages, pokes, friend requests, game invites and turn alerts all fire unconditionally. Chat in particular is the usual first thing people want to silence.
3. **No quiet hours.** Nothing suppresses or downgrades pushes overnight; combined with `Urgency: high`, a night-time turn wakes the phone.
4. **No per-game mute.** No way to silence one noisy match while keeping the rest.
5. **Turn reminders are not implemented.** The preference columns exist, but there is no job that re-pings a player who has not moved after N minutes — only the 48h expiry warning.
6. **No device management.** Users can't see or revoke the devices registered to their account (`push_subscriptions` has `device_label` but it's never surfaced).
7. **No in-app notification history.** Missed pushes are gone; there is no list of recent events to catch up on.
8. **No permission-state recovery UX.** If a user denies or later revokes notification permission, nothing explains it or prompts a re-enable path.

## Suggested build order

**Phase 1 – Preferences that actually apply**
- Settings screen (in Profile / game menu) with switches for: turn alerts, chat messages, friend & game invites, pokes, game results.
- Extend `notification_preferences` with the per-type columns plus `quiet_hours_start` / `quiet_hours_end` / `timezone`.
- Enforce in `send-turn-notification`: load the target user's prefs before sending, skip when the type is off or the local time is inside quiet hours (badge count still updates).

**Phase 2 – Per-game mute**
- `muted` boolean on `game_participants`; toggle in the game hamburger menu; checked in the turn/chat/poke branches.

**Phase 3 – Turn reminders**
- Scheduled job that finds games where the current player has been idle past their `reminder_delay_minutes` and sends one reminder per turn (tracked with a `last_reminder_at` column on `games`).

**Phase 4 – Device list**
- Section in settings listing `push_subscriptions` rows by `device_label` + created date, with a revoke button.

## Technical notes

- Preference checks belong in the edge function (single choke point), not the DB triggers, so all notification types are covered by one code path.
- Quiet hours need a stored IANA timezone per user; compute the local hour in the edge function rather than relying on the client.
- Badge count must continue to be sent and applied even when a notification is suppressed, otherwise counts drift.
- Adding columns to `notification_preferences` requires a migration with defaults so existing rows stay valid; new tables would need explicit GRANTs.
