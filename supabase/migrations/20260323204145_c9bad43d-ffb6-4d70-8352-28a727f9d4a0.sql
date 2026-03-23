-- Delete the duplicate friendship (keep the older one)
DELETE FROM public.friendships WHERE id = '4624e574-03b5-447d-aa18-d21b3dd6b18a';

-- Now create the unique index to prevent future duplicates
CREATE UNIQUE INDEX idx_unique_friendship_pair
ON public.friendships (LEAST(user_id, friend_id), GREATEST(user_id, friend_id));