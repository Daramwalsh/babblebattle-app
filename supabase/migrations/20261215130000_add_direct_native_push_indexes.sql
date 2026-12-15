-- Direct native notification subscriptions.
-- Preserve existing browser subscriptions.

CREATE UNIQUE INDEX IF NOT EXISTS idx_push_native_device
ON public.push_subscriptions (
    (subscription->>'provider'),
    (subscription->>'environment'),
    (subscription->>'device_token')
)
WHERE subscription->>'provider' IN ('apns', 'fcm')
AND subscription ? 'device_token';

CREATE UNIQUE INDEX IF NOT EXISTS idx_push_native_installation
ON public.push_subscriptions (
    (subscription->>'provider'),
    (subscription->>'installation_id')
)
WHERE subscription->>'provider' IN ('apns', 'fcm')
AND subscription ? 'installation_id';


-- Native device registration must go through the authenticated RPC.

CREATE POLICY native_push_requires_rpc
ON public.push_subscriptions
AS RESTRICTIVE
FOR INSERT
TO authenticated, anon
WITH CHECK (
    COALESCE(subscription->>'provider', '')
    NOT IN ('apns', 'fcm')
);

CREATE OR REPLACE FUNCTION public.register_native_push(
    p_provider text,
    p_device_token text,
    p_installation_id uuid,
    p_environment text,
    p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id uuid := auth.uid();
BEGIN
    IF v_user_id IS NULL OR v_user_id IS DISTINCT FROM p_user_id THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    IF p_provider IS NULL
       OR p_provider NOT IN ('apns', 'fcm') THEN
        RAISE EXCEPTION 'Invalid push provider';
    END IF;

    IF p_environment IS NULL
       OR p_environment NOT IN ('sandbox', 'production') THEN
        RAISE EXCEPTION 'Invalid environment';
    END IF;

    IF p_provider = 'fcm'
       AND p_environment <> 'production' THEN
        RAISE EXCEPTION 'Invalid FCM environment';
    END IF;

    IF p_device_token IS NULL
       OR length(p_device_token) < 16
       OR length(p_device_token) > 4096
       OR p_installation_id IS NULL THEN
        RAISE EXCEPTION 'Invalid device registration';
    END IF;

    IF p_provider = 'apns'
       AND p_device_token !~ '^[0-9a-f]+$' THEN
        RAISE EXCEPTION 'Invalid APNs token';
    END IF;

    -- Serialize native registrations to avoid competing ownership changes.
    PERFORM pg_catalog.pg_advisory_xact_lock(86241215);

    -- A different account must present the matching device token
    -- before taking ownership of an existing installation.
    IF EXISTS (
        SELECT 1
        FROM public.push_subscriptions
        WHERE subscription->>'provider' = p_provider
          AND subscription->>'installation_id' =
              p_installation_id::text
          AND user_id <> v_user_id
          AND (
              subscription->>'device_token'
                  IS DISTINCT FROM p_device_token
              OR subscription->>'environment'
                  IS DISTINCT FROM p_environment
          )
    ) THEN
        RAISE EXCEPTION 'Installation ownership conflict';
    END IF;

    DELETE FROM public.push_subscriptions
    WHERE subscription->>'provider' = p_provider
      AND (
        subscription->>'installation_id' = p_installation_id::text
        OR (
          subscription->>'device_token' = p_device_token
          AND subscription->>'environment' = p_environment
        )
      );

    INSERT INTO public.push_subscriptions (
        user_id,
        subscription,
        device_label
    )
    VALUES (
        v_user_id,
        jsonb_build_object(
            'provider', p_provider,
            'device_token', p_device_token,
            'installation_id', p_installation_id::text,
            'environment', p_environment,
            'platform', CASE
                WHEN p_provider = 'apns' THEN 'ios'
                ELSE 'android'
            END
        ),
        CASE
            WHEN p_provider = 'apns' THEN 'ios native'
            ELSE 'android native'
        END
    );
END;
$$;

REVOKE ALL ON FUNCTION public.register_native_push(
    text, text, uuid, text, uuid
) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.register_native_push(
    text, text, uuid, text, uuid
) TO authenticated;


CREATE OR REPLACE FUNCTION public.unregister_native_push(
    p_installation_id uuid,
    p_user_id uuid
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
        RAISE EXCEPTION 'Authentication required';
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(86241215);

    DELETE FROM public.push_subscriptions
    WHERE user_id = auth.uid()
      AND subscription->>'provider' IN ('apns', 'fcm')
      AND subscription->>'installation_id' =
          p_installation_id::text;
END;
$$;

REVOKE ALL ON FUNCTION public.unregister_native_push(uuid, uuid)
FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.unregister_native_push(uuid, uuid)
TO authenticated;
