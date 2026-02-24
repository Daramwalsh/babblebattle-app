-- Add unique index to prevent duplicate push subscriptions per user+endpoint
CREATE UNIQUE INDEX IF NOT EXISTS idx_push_subscriptions_user_endpoint 
ON public.push_subscriptions (user_id, (subscription->>'endpoint'));