
-- Create a secure RPC for looking up a user by username (for friend requests)
-- This only returns the user's id, not full profile data
CREATE OR REPLACE FUNCTION public.lookup_user_by_username(p_username text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_user_id uuid;
BEGIN
  IF p_username IS NULL OR length(p_username) < 1 OR length(p_username) > 50 THEN
    RETURN NULL;
  END IF;
  
  SELECT id INTO v_user_id FROM profiles WHERE lower(username) = lower(p_username);
  RETURN v_user_id;
END;
$$;
