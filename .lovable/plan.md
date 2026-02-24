
Objective: eliminate “users not subscribed” conditions permanently (not just patch one failure), and make notification enrollment/recovery self-healing with clear UX.

What I verified from current logs + code:
1) Edge logs now consistently show “No subscriptions found” for both active users.
2) Database check confirms `push_subscriptions` is currently empty.
3) Client hook has a key gap:
   - `validateAndHeal()` returns `null` when no browser subscription exists.
   - On mount with permission already granted, it only sets `isSubscribed` to false and does not create a new subscription.
4) Dashboard UI has a second gap:
   - notification banner only appears when `permission === "default"`.
   - if permission is already granted but subscription row is missing, user gets no visible “re-subscribe/repair” action.
5) Enrollment logic only runs in Dashboard; if users never return there after cleanup, they can remain unsubscribed.
6) 403 cleanup in edge function is working (good), but after cleanup there is no guaranteed client-side re-provisioning path.

Implementation plan (comprehensive hardening):

Phase 1 — Subscription lifecycle hardening in client hook (highest impact)
Files: `src/hooks/usePushNotifications.ts`
- Replace current mount behavior with a single `ensureSubscription()` flow:
  - Read live permission (`Notification.permission`) each run.
  - If granted:
    - if existing subscription exists: validate VAPID key and sync to DB.
    - if no subscription exists: attempt to create one and sync to DB.
  - If denied/default: update state accordingly without false “subscribed”.
- Keep current VAPID mismatch healing logic, but extend it to no-subscription cases.
- Add explicit error/status states (e.g. `unsupported`, `needs_install`, `permission_denied`, `subscribed`, `sync_failed`) so UI can respond properly.
- Add guard timeout around `navigator.serviceWorker.ready` and fallback registration check to avoid silent hangs.

Phase 2 — UX recovery path so users can always repair subscription
Files: `src/pages/Dashboard.tsx` (and optionally `src/pages/Profile.tsx`)
- Change banner condition from `permission === "default"` to “not subscribed + supported” with contextual copy:
  - default → “Enable notifications”
  - granted + not subscribed → “Repair notifications”
  - denied → show guidance (“Enable notifications in browser/device settings”)
- Surface action feedback (success/error toast) so failures aren’t silent.
- Add persistent “Re-sync notifications” action in profile/settings for manual recovery at any time.

Phase 3 — Ensure re-subscription is not tied to one screen
Files: `src/App.tsx` (or a top-level authenticated shell/hook)
- Move/duplicate lightweight subscription sync trigger at authenticated app level, not just Dashboard.
- This guarantees DB re-population even if users stay in game/friends views and never open Dashboard after a cleanup.

Phase 4 — Data integrity + dedupe safeguards (optional but recommended)
Scope: Supabase migration + hook insert behavior
- Add unique index on `(user_id, subscription->>'endpoint')` to prevent duplicate endpoint rows.
- Update client sync to upsert-friendly behavior (or insert-then-ignore unique conflicts) for idempotent re-sync.
- Keep current server cleanup on 403/404/410.

Phase 5 — Observability to avoid future blind spots
Files: `usePushNotifications.ts`, `send-turn-notification/index.ts`
- Add structured client logs around each decision path:
  - permission state, existing subscription found?, healed?, created?, DB sync success?
- Add edge logs for “subscriptions fetched count per user” (already partly present) and include reason codes for all failures.
- Add one small diagnostic helper query checklist for fast incident triage.

Phase 6 — Realtime follow-through (because this was part of the original incident)
Files: `src/components/dashboard/GamesList.tsx`, `src/components/dashboard/GameInvites.tsx`
- Re-verify channel filters/reconnect behavior after latest changes.
- Specifically validate that no new “invalid column for filter id” errors are emitted and dashboard updates without manual refresh.

Verification plan (must pass before closing):
1) Two-account E2E on published domain:
   - both accounts reach “subscribed=true” and DB rows exist.
2) Simulate stale cleanup path:
   - force one invalid subscription removal, then confirm client auto-recreates row without manual refresh.
3) Turn + invite flow:
   - dashboard updates in real time without refresh.
   - push arrives on target device.
4) Permission matrix:
   - default, granted-with-missing-row, denied, unsupported/non-standalone iOS all show correct UX and next action.
5) Log validation:
   - no repeated “No subscriptions found” for active users after enrollment.
   - no realtime filter errors.

Technical notes and trade-offs:
- Keeping 403 cleanup is correct; the missing piece is guaranteed client re-provisioning.
- Public VAPID key remains needed in client (`VITE_VAPID_PUBLIC_KEY`) and in edge secrets (`VAPID_PUBLIC_KEY`) for signing; both must stay aligned.
- This plan intentionally prioritizes reliability and recovery UX over minimal code diff to prevent recurring incidents.
