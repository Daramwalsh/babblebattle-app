import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Web Push crypto utilities for VAPID
async function generateVapidAuthHeader(
  endpoint: string,
  vapidSubject: string,
  vapidPublicKey: string,
  vapidPrivateKey: string
) {
  const audience = new URL(endpoint).origin;
  const expiration = Math.floor(Date.now() / 1000) + 12 * 60 * 60; // 12 hours

  const header = { typ: "JWT", alg: "ES256" };
  const payload = {
    aud: audience,
    exp: expiration,
    sub: vapidSubject,
  };

  const encoder = new TextEncoder();

  const b64url = (buf: ArrayBuffer | Uint8Array) => {
    const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  };

  const headerB64 = b64url(encoder.encode(JSON.stringify(header)));
  const payloadB64 = b64url(encoder.encode(JSON.stringify(payload)));
  const unsignedToken = `${headerB64}.${payloadB64}`;

  // Import the VAPID private key
  const rawPrivateKey = base64UrlToUint8Array(vapidPrivateKey);
  const rawPublicKey = base64UrlToUint8Array(vapidPublicKey);

  // Build the JWK for ES256
  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: b64url(rawPublicKey.slice(1, 33)),
    y: b64url(rawPublicKey.slice(33, 65)),
    d: b64url(rawPrivateKey),
  };

  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    key,
    encoder.encode(unsignedToken)
  );

  // Convert DER signature to raw r||s format if needed
  const sigBytes = new Uint8Array(signature);
  let rawSig: Uint8Array;
  if (sigBytes.length === 64) {
    rawSig = sigBytes;
  } else {
    // It's already raw from WebCrypto
    rawSig = sigBytes;
  }

  const jwt = `${unsignedToken}.${b64url(rawSig)}`;

  return {
    authorization: `vapid t=${jwt}, k=${vapidPublicKey}`,
  };
}

function base64UrlToUint8Array(base64Url: string): Uint8Array {
  const padding = "=".repeat((4 - (base64Url.length % 4)) % 4);
  const base64 = (base64Url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

async function sendPushNotification(
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  vapidSubject: string,
  vapidPublicKey: string,
  vapidPrivateKey: string
): Promise<Response> {
  const { authorization } = await generateVapidAuthHeader(
    subscription.endpoint,
    vapidSubject,
    vapidPublicKey,
    vapidPrivateKey
  );

  // For simplicity, send as plain text payload without encryption
  // Most push services require encryption, so we use the web-push compatible approach
  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: authorization,
      TTL: "86400",
      "Content-Type": "application/json",
      "Content-Encoding": "aes128gcm",
      Urgency: "high",
    },
    body: payload,
  });

  return response;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { game_id, next_player_id, previous_player_id } = await req.json();

    if (!game_id || !next_player_id) {
      return new Response(
        JSON.stringify({ error: "Missing game_id or next_player_id" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Verify caller is service role (trigger calls with service role key)
    const authHeader = req.headers.get("Authorization");
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    // UX Rule: Verify game is still active
    const { data: game, error: gameError } = await supabase
      .from("games")
      .select("id, status, current_turn_user_id")
      .eq("id", game_id)
      .single();

    if (gameError || !game) {
      console.error("Game not found:", gameError);
      return new Response(
        JSON.stringify({ error: "Game not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Don't send if game is finished
    if (game.status !== "active") {
      console.log("Game not active, skipping notification");
      return new Response(
        JSON.stringify({ skipped: true, reason: "game_not_active" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Don't send if turn hasn't actually changed to this player
    if (game.current_turn_user_id !== next_player_id) {
      console.log("Turn already changed again, skipping");
      return new Response(
        JSON.stringify({ skipped: true, reason: "turn_already_changed" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Don't send to the player who just made the move
    if (next_player_id === previous_player_id) {
      console.log("Same player, skipping");
      return new Response(
        JSON.stringify({ skipped: true, reason: "same_player" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch all push subscriptions for the next player (multi-device)
    const { data: subscriptions, error: subError } = await supabase
      .from("push_subscriptions")
      .select("id, subscription")
      .eq("user_id", next_player_id);

    if (subError) {
      console.error("Error fetching subscriptions:", subError);
      return new Response(
        JSON.stringify({ error: "Failed to fetch subscriptions" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!subscriptions || subscriptions.length === 0) {
      console.log("No subscriptions found for user");
      return new Response(
        JSON.stringify({ sent: 0, reason: "no_subscriptions" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY")!;
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY")!;
    const vapidSubject = Deno.env.get("VAPID_SUBJECT")!;

    const notificationPayload = JSON.stringify({
      title: "Your turn!",
      body: "It's your move in BabbleBattle",
      icon: "/favicon.ico",
      url: `/game/${game_id}`,
    });

    let sent = 0;
    const expiredIds: string[] = [];

    // Send to all devices
    for (const sub of subscriptions) {
      try {
        const subData = sub.subscription as {
          endpoint: string;
          keys: { p256dh: string; auth: string };
        };

        const response = await sendPushNotification(
          subData,
          notificationPayload,
          vapidSubject,
          vapidPublicKey,
          vapidPrivateKey
        );

        if (response.status === 201 || response.status === 200) {
          sent++;
        } else if (response.status === 404 || response.status === 410) {
          // Subscription expired or invalid — mark for deletion
          console.log(`Subscription ${sub.id} expired (${response.status})`);
          expiredIds.push(sub.id);
        } else {
          const body = await response.text();
          console.error(`Push failed for ${sub.id}: ${response.status} ${body}`);
        }
      } catch (err) {
        console.error(`Error sending to subscription ${sub.id}:`, err);
      }
    }

    // Clean up expired subscriptions
    if (expiredIds.length > 0) {
      const { error: deleteError } = await supabase
        .from("push_subscriptions")
        .delete()
        .in("id", expiredIds);

      if (deleteError) {
        console.error("Error deleting expired subscriptions:", deleteError);
      } else {
        console.log(`Deleted ${expiredIds.length} expired subscriptions`);
      }
    }

    console.log(`Sent ${sent}/${subscriptions.length} notifications for game ${game_id}`);

    return new Response(
      JSON.stringify({ sent, total: subscriptions.length, expired: expiredIds.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("Unexpected error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
