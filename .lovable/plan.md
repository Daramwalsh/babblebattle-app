

# Fix Push Notifications After VAPID Key Regeneration

## Problem
Push notifications fail with `403 BadJwtToken` because the VAPID keys were regenerated but two things are out of sync:
- The client-side public key (`VITE_VAPID_PUBLIC_KEY` in `.env`) may still reference the old key
- Existing push subscriptions in the database were created with the old key and are now invalid

## Steps

### 1. Update the client-side VAPID public key
Update `VITE_VAPID_PUBLIC_KEY` in the `.env` file to match the new `VAPID_PUBLIC_KEY` Supabase secret. The user will need to provide the new public key value (since secrets are write-only, the actual value cannot be read back).

### 2. Clear stale push subscriptions (database migration)
Run a migration to delete all rows from `push_subscriptions`:
```sql
DELETE FROM push_subscriptions;
```
This is safe — users will simply be prompted to re-subscribe on their next visit.

### 3. Redeploy the edge function
The `send-turn-notification` edge function already reads `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` from `Deno.env` at runtime, so no code changes are needed. However, redeploying ensures it picks up any environment changes.

## Technical Notes
- No code changes to the edge function are required — the signing logic is correct
- The client-side hook (`usePushNotifications.ts`) will use the updated `VITE_VAPID_PUBLIC_KEY` to create new subscriptions
- Users will see the notification opt-in prompt again after clearing subscriptions, which is expected

