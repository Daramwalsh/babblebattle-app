
Goal: perform a full end-to-end stabilization of PWA notifications (subscription → DB trigger → Edge function → push delivery → service worker display), based on the current code and live system evidence.

What I found in the current system (root-cause audit):
1) Database triggers are not attached
- Live query to `information_schema.triggers` returns zero rows.
- This means game/friend events never invoke notification trigger functions, so no notification pipeline starts.

2) Edge function auth path is failing when called
- Edge analytics shows at least one `POST /functions/v1/send-turn-notification` with `401`.
- The edge function currently requires exact `Authorization: Bearer <SUPABASE_SERVICE_ROLE_KEY>`.

3) Trigger functions depend on `vault.decrypted_secrets`, but vault currently appears empty from accessible metadata
- Trigger functions fetch `SUPABASE_SERVICE_ROLE_KEY` from `vault.decrypted_secrets`.
- `vault.secrets` currently returns empty in this environment, so DB-side secret retrieval is likely missing.
- If the key is null, trigger calls will produce unauthorized requests.

4) Push delivery implementation in edge function has a likely protocol gap
- `send-turn-notification` builds VAPID JWT manually and posts JSON payload with `Content-Encoding: aes128gcm`, but does not perform payload encryption flow expected by Web Push endpoints.
- Even after trigger/auth fixes, delivery can still fail at push service level.

5) Environment/testing gap
- `vite.config.ts` has `VitePWA.devOptions.enabled = false`; preview/dev testing may not reflect production SW behavior reliably.
- This can make “it still doesn’t fire” confusing even when backend is fixed.

6) Data hygiene gap
- `push_subscriptions` has multiple rows for one user/device history; stale subscriptions are only removed after send attempts.
- Not a primary blocker but adds noise and can mask success/failure rates.

Implementation plan (sequenced):
Phase 1 — Re-enable event pipeline at DB layer
- Create/apply one migration that safely re-attaches all six triggers with `DROP TRIGGER IF EXISTS` + `CREATE TRIGGER`:
  - `on_turn_change` on `games` UPDATE
  - `on_game_outcome` on `games` UPDATE
  - `on_game_accepted` on `game_participants` UPDATE
  - `on_game_invite` on `game_participants` INSERT
  - `on_friend_request` on `friendships` INSERT
  - `on_friend_accepted` on `friendships` UPDATE
- Immediately verify with `information_schema.triggers` that all six exist.

Phase 2 — Fix DB→Edge authentication contract
- Standardize one robust internal webhook auth method and align both sides:
  Option A (recommended): dedicated webhook secret
  - Add a dedicated secret for notification webhooks.
  - Edge function validates `x-notify-secret`.
  - Trigger functions send same header.
  - Avoid coupling DB trigger auth to service-role rotation.
- If you prefer to keep service-role auth, ensure the value is actually available to DB trigger functions (not just edge runtime secrets), then re-test.
- Add explicit fail-safe in trigger functions:
  - If secret is missing, `RAISE LOG` and skip call to avoid silent failures.

Phase 3 — Fix edge push delivery implementation
- Replace current manual Web Push send path with a standards-compliant encrypted Web Push implementation.
- Keep existing payload types (`turn`, `game_invite`, `friend_request`, `game_accepted`, `friend_accepted`, `game_completed`, `game_resigned`) and route URLs.
- Preserve cleanup of expired subscriptions (404/410), but add richer structured logs per subscription attempt.

Phase 4 — Improve observability for fast diagnosis
- Add clear logs in edge function:
  - request accepted/rejected reason
  - event type + target user
  - subscription count found
  - per-endpoint send result status
- Add DB-level tracing in trigger functions (`RAISE LOG`) for:
  - event detected
  - target user
  - whether outbound HTTP request was attempted
- This gives immediate insight whether failure is in triggers, auth, or push delivery.

Phase 5 — Testing matrix (must run end-to-end)
- Use two real users/devices:
  1) friend request sent
  2) friend request accepted
  3) game invite sent
  4) game invite accepted
  5) turn switched after guess/pass
  6) game completed/resigned
- Validate each stage:
  - trigger fired
  - edge request accepted (not 401)
  - subscriptions found
  - push endpoint returned success
  - service worker displayed notification
- Run tests on published HTTPS app (not only preview) to avoid dev SW differences.
- Confirm notification click deep-links to correct game/dashboard route.

Expected outcome after this plan:
- Notifications will start firing reliably because the missing trigger attachments are restored.
- Unauthorized edge calls are eliminated through a consistent DB→Edge auth contract.
- Delivery succeeds across browsers/devices via standards-compliant Web Push encryption.
- Future failures become quickly diagnosable from logs instead of appearing silent.

Technical notes and risk controls:
- Keep `verify_jwt = false` for this internally-called webhook function; rely on explicit webhook-secret validation.
- Do not modify `src/integrations/supabase/types.ts` manually.
- Keep RLS as-is for `push_subscriptions`; service-role edge client bypasses RLS appropriately.
- If you want, I can implement this in two safe increments:
  1) trigger + auth contract + logging
  2) web-push sender replacement + full E2E validation
