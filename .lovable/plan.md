

## Fix Push Notification Delivery: BadVapidPublicKey

### Current Status
The notification pipeline is actually **mostly working**:
- Triggers ARE firing (confirmed by `net._http_response` showing the edge function was called and returned 200)
- The edge function correctly finds subscriptions (6 found for the target user)
- But **every push delivery fails** with `403 {"reason":"BadVapidPublicKey"}`

### Root Cause
The `VAPID_PUBLIC_KEY` secret stored in Supabase Edge Function secrets likely doesn't match the `VITE_VAPID_PUBLIC_KEY` used on the client side when creating push subscriptions, OR the `VAPID_PRIVATE_KEY` doesn't correspond to the public key.

The client subscribes using:
```
BMH9PeaQaRyKaI1WYL6Hg0MTOo5cwcJiXPZSNaSKdAKS_rrtq9wqmPcXl2E9S4GY52lxFYu5-QaGYbRA866121k
```

The edge function reads `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` from Supabase secrets and uses them to sign the VAPID JWT and set the `k=` parameter. If these don't match, push services reject with `BadVapidPublicKey`.

### Also: Triggers Keep Disappearing
Despite migrations creating triggers, `information_schema.triggers` shows zero rows. The triggers may be getting dropped by subsequent migrations or the migration tool. The trigger creation needs to be re-applied.

### Plan

**Step 1 -- Verify and fix VAPID keys**
- The `VAPID_PUBLIC_KEY` Supabase secret must exactly match the value in `.env` (`VITE_VAPID_PUBLIC_KEY`): `BMH9PeaQaRyKaI1WYL6Hg0MTOo5cwcJiXPZSNaSKdAKS_rrtq9wqmPcXl2E9S4GY52lxFYu5-QaGYbRA866121k`
- The `VAPID_PRIVATE_KEY` must be the corresponding P-256 private key for that public key
- I'll update both secrets to ensure they match. You'll need to provide or confirm the correct VAPID private key that corresponds to the public key above.

**Step 2 -- Re-attach triggers via migration**
- Create a new migration that re-creates all 6 triggers (same SQL as before)
- This ensures they exist even if a previous migration was rolled back or not applied

**Step 3 -- Test end-to-end**
- Call the edge function with a test payload to verify push delivery succeeds (no more 403)
- Check edge function logs for success messages

### Technical Details

Files to modify:
- `supabase/functions/send-turn-notification/index.ts` -- No code changes needed, the implementation is correct
- New migration SQL -- Re-attach all 6 triggers
- Supabase secrets -- Update `VAPID_PUBLIC_KEY` and potentially `VAPID_PRIVATE_KEY`

The key question: **Do you know if you generated the VAPID key pair together, or were they set up separately?** If the private key doesn't match the public key, we'll need to generate a fresh pair and have all existing push subscriptions re-subscribe.

