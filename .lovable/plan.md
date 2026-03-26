

# Fix Game Expiry: Extend Timeout + Add Push Warning

## Problem

The game between CelestialLamb and BruvLuv was actively played (guesses every few hours on Mar 23-24) but expired because the 48-hour inactivity window is too short for a casual turn-based game. Two slow turns in a row triggers expiry.

Current state:
- **48-hour** inactivity timeout (`expire_stale_games` runs every 15 min)
- Dashboard shows a red warning banner only in the **last 2 hours** (46-48h) — but only if you happen to open the dashboard
- **No push notification** warning before expiry

## Plan

### 1. Extend timeout from 48h to 72h

Update `expire_stale_games()` to use `72 hours` instead of `48 hours`. This gives casual players 3 days between turns instead of 2.

### 2. Add expiry warning push notification

Create a new database function `warn_expiring_games()` that:
- Finds active games where `updated_at` is between 48h and 49h ago (fires once per game)
- Sends a push notification to the current turn player: *"Your game vs [opponent] will expire in 24h if you don't play!"*
- Uses a `last_expiry_warning_at` column on the `games` table to prevent duplicate warnings

### 3. Schedule the warning cron job

Add a cron job running every 15 minutes to call `warn_expiring_games()`.

### 4. Update dashboard warning banner

Change the dashboard `GamesList.tsx` to warn in the last **24 hours** (48-72h) instead of the last 2 hours (46-48h).

## Technical Details

| Change | Location |
|---|---|
| Add `last_expiry_warning_at` column to `games` | Migration |
| Update `expire_stale_games()` to 72h | Migration |
| Create `warn_expiring_games()` function | Migration |
| Schedule warning cron job | SQL insert |
| Update dashboard warning threshold | `src/components/dashboard/GamesList.tsx` |
| Update Edge Function to handle `game_expiry_warning` type | `supabase/functions/send-turn-notification/index.ts` |

