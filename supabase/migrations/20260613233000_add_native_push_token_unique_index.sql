CREATE UNIQUE INDEX IF NOT EXISTS idx_push_subscriptions_user_expo_push_token
ON public.push_subscriptions (user_id, (subscription->>'expo_push_token'))
WHERE subscription ? 'expo_push_token';
