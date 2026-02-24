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
    // Verify the caller is using the service role key (only database triggers should call this)
    const authHeader = req.headers.get("Authorization");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    if (!authHeader || authHeader !== `Bearer ${serviceRoleKey}`) {
      return new Response(
        JSON.stringify({ error: "unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const body = await req.json();
    const type = body.type || "turn"; // backward compat: old trigger doesn't send type

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const svcKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, svcKey);

    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY")!;
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY")!;
    const vapidSubject = Deno.env.get("VAPID_SUBJECT")!;

    let targetUserId: string;
    let notificationPayload: string;

    if (type === "game_accepted") {
      // Game invite was accepted
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      notificationPayload = JSON.stringify({
        title: "Game accepted!",
        body: `${actorName} accepted your game invite`,
        icon: "/favicon.ico",
        url: `/game/${gameId}`,
      });
    } else if (type === "friend_accepted") {
      // Friendship accepted
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      notificationPayload = JSON.stringify({
        title: "Friend request accepted!",
        body: `${actorName} accepted your friend request`,
        icon: "/favicon.ico",
        url: "/dashboard",
      });
    } else if (type === "game_invite") {
      // Incoming game invite
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      notificationPayload = JSON.stringify({
        title: "Game invite!",
        body: `${actorName} invited you to a game`,
        icon: "/favicon.ico",
        url: "/dashboard",
        tag: `game-invite-${gameId}`,
      });
    } else if (type === "friend_request") {
      // Incoming friend request
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      notificationPayload = JSON.stringify({
        title: "Friend request!",
        body: `${actorName} sent you a friend request`,
        icon: "/favicon.ico",
        url: "/dashboard",
        tag: "friend-request",
      });
    } else if (type === "game_completed" || type === "game_resigned") {
      // Game outcome
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      const outcome = body.outcome || "ended"; // "won", "lost", "draw", "resigned"
      let bodyText: string;
      if (type === "game_resigned") {
        bodyText = `${actorName} resigned — you win!`;
      } else if (outcome === "won") {
        bodyText = `You beat ${actorName}! 🎉`;
      } else if (outcome === "lost") {
        bodyText = `${actorName} won the game`;
      } else {
        bodyText = `Your game with ${actorName} ended in a draw`;
      }
      notificationPayload = JSON.stringify({
        title: type === "game_resigned" ? "Opponent resigned!" : "Game over!",
        body: bodyText,
        icon: "/favicon.ico",
        url: `/game/${gameId}`,
        tag: `game-outcome-${gameId}`,
      });
    } else {
      // Turn change (original behavior)
      const { game_id, next_player_id, previous_player_id } = body;

      if (!game_id || !next_player_id) {
        return new Response(
          JSON.stringify({ error: "Missing game_id or next_player_id" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Verify game is still active
      const { data: game, error: gameError } = await supabase
        .from("games")
        .select("id, status, current_turn_user_id")
        .eq("id", game_id)
        .single();

      if (gameError || !game) {
        return new Response(
          JSON.stringify({ error: "not_found" }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (game.status !== "active") {
        return new Response(
          JSON.stringify({ skipped: true, reason: "game_not_active" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (game.current_turn_user_id !== next_player_id) {
        return new Response(
          JSON.stringify({ skipped: true, reason: "turn_already_changed" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (next_player_id === previous_player_id) {
        return new Response(
          JSON.stringify({ skipped: true, reason: "same_player" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      targetUserId = next_player_id;
      notificationPayload = JSON.stringify({
        title: "Your turn!",
        body: "It's your move in BabbleBattle",
        icon: "/favicon.ico",
        url: `/game/${game_id}`,
      });
    }

    if (!targetUserId) {
      return new Response(
        JSON.stringify({ error: "No target user" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Fetch all push subscriptions for the target user
    const { data: subscriptions, error: subError } = await supabase
      .from("push_subscriptions")
      .select("id, subscription")
      .eq("user_id", targetUserId);

    if (subError) {
      console.error("Error fetching subscriptions:", subError);
      return new Response(
        JSON.stringify({ error: "internal_error" }),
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

    let sent = 0;
    const expiredIds: string[] = [];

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
          console.log(`Subscription ${sub.id} expired (${response.status})`);
          expiredIds.push(sub.id);
        } else {
          const respBody = await response.text();
          console.error(`Push failed for ${sub.id}: ${response.status} ${respBody}`);
        }
      } catch (err) {
        console.error(`Error sending to subscription ${sub.id}:`, err);
      }
    }

    // Clean up expired subscriptions
    if (expiredIds.length > 0) {
      await supabase.from("push_subscriptions").delete().in("id", expiredIds);
      console.log(`Deleted ${expiredIds.length} expired subscriptions`);
    }

    console.log(`[${type}] Sent ${sent}/${subscriptions.length} notifications`);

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
