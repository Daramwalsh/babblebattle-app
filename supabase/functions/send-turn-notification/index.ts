import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-notify-secret",
};

// ─── Web Push RFC 8291 encryption utilities ───

function base64UrlToUint8Array(b64url: string): Uint8Array {
  const padding = "=".repeat((4 - (b64url.length % 4)) % 4);
  const base64 = (b64url + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function uint8ArrayToBase64Url(arr: Uint8Array): string {
  let binary = "";
  for (const b of arr) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function concatUint8Arrays(...arrays: Uint8Array[]): Uint8Array {
  const total = arrays.reduce((sum, a) => sum + a.length, 0);
  const result = new Uint8Array(total);
  let offset = 0;
  for (const a of arrays) {
    result.set(a, offset);
    offset += a.length;
  }
  return result;
}

async function generateVapidJwt(
  endpoint: string,
  vapidSubject: string,
  vapidPublicKey: string,
  vapidPrivateKey: string
): Promise<string> {
  const audience = new URL(endpoint).origin;
  const expiration = Math.floor(Date.now() / 1000) + 12 * 60 * 60;

  const header = { typ: "JWT", alg: "ES256" };
  const payload = { aud: audience, exp: expiration, sub: vapidSubject };

  const encoder = new TextEncoder();
  const b64url = (buf: Uint8Array) => uint8ArrayToBase64Url(buf);

  const headerB64 = b64url(encoder.encode(JSON.stringify(header)));
  const payloadB64 = b64url(encoder.encode(JSON.stringify(payload)));
  const unsignedToken = `${headerB64}.${payloadB64}`;

  const rawPriv = base64UrlToUint8Array(vapidPrivateKey);
  const rawPub = base64UrlToUint8Array(vapidPublicKey);

  const jwk = {
    kty: "EC",
    crv: "P-256",
    x: b64url(rawPub.slice(1, 33)),
    y: b64url(rawPub.slice(33, 65)),
    d: b64url(rawPriv),
  };

  const key = await crypto.subtle.importKey(
    "jwk",
    jwk,
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"]
  );

  const signature = new Uint8Array(
    await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      encoder.encode(unsignedToken)
    )
  );

  return `${unsignedToken}.${b64url(signature)}`;
}

/** RFC 8291 Web Push payload encryption using aes128gcm */
async function encryptPayload(
  payload: string,
  subscriptionKeys: { p256dh: string; auth: string }
): Promise<{ encrypted: Uint8Array; localPublicKey: Uint8Array; salt: Uint8Array }> {
  const encoder = new TextEncoder();

  // Decode subscriber keys
  const clientPublicKeyBytes = base64UrlToUint8Array(subscriptionKeys.p256dh);
  const clientAuthSecret = base64UrlToUint8Array(subscriptionKeys.auth);

  // Generate ephemeral ECDH key pair
  const localKeyPair = await crypto.subtle.generateKey(
    { name: "ECDH", namedCurve: "P-256" },
    true,
    ["deriveBits"]
  ) as CryptoKeyPair;

  // Export the local public key in uncompressed format
  const localPublicKeyRaw = new Uint8Array(
    await crypto.subtle.exportKey("raw", localKeyPair.publicKey)
  );

  // Import the client's public key
  const clientPublicKey = await crypto.subtle.importKey(
    "raw",
    clientPublicKeyBytes,
    { name: "ECDH", namedCurve: "P-256" },
    false,
    []
  );

  // ECDH shared secret
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: "ECDH", public: clientPublicKey },
      localKeyPair.privateKey,
      256
    )
  );

  // Generate 16-byte salt
  const salt = crypto.getRandomValues(new Uint8Array(16));

  // HKDF to derive IKM from auth secret
  // info = "WebPush: info\0" + client_public_key + server_public_key
  const authInfo = concatUint8Arrays(
    encoder.encode("WebPush: info\0"),
    clientPublicKeyBytes,
    localPublicKeyRaw
  );

  const ikmKey = await crypto.subtle.importKey(
    "raw",
    clientAuthSecret,
    { name: "HKDF" },
    false,
    ["deriveBits"]
  );

  // We need to use shared secret as the actual input, but HKDF wants it differently
  // Actually per RFC 8291: PRK = HMAC-SHA-256(auth_secret, ecdh_secret)
  // Then IKM = HKDF-Expand(PRK, auth_info, 32)
  const prkKey = await crypto.subtle.importKey(
    "raw",
    clientAuthSecret,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const prk = new Uint8Array(
    await crypto.subtle.sign("HMAC", prkKey, sharedSecret)
  );

  // HKDF-Expand for IKM
  const prkKeyForExpand = await crypto.subtle.importKey(
    "raw",
    prk,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const ikmInfoWithCounter = concatUint8Arrays(authInfo, new Uint8Array([1]));
  const ikm = new Uint8Array(
    await crypto.subtle.sign("HMAC", prkKeyForExpand, ikmInfoWithCounter)
  ).slice(0, 32);

  // Now derive CEK and nonce from salt + IKM using HKDF
  const ikmCryptoKey = await crypto.subtle.importKey(
    "raw",
    ikm,
    { name: "HKDF" },
    false,
    ["deriveBits"]
  );

  // CEK: HKDF(salt, ikm, "Content-Encoding: aes128gcm\0", 16)
  const cekBits = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: salt,
        info: encoder.encode("Content-Encoding: aes128gcm\0"),
      },
      ikmCryptoKey,
      128
    )
  );

  // Nonce: HKDF(salt, ikm, "Content-Encoding: nonce\0", 12)
  const ikmCryptoKey2 = await crypto.subtle.importKey(
    "raw",
    ikm,
    { name: "HKDF" },
    false,
    ["deriveBits"]
  );

  const nonce = new Uint8Array(
    await crypto.subtle.deriveBits(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: salt,
        info: encoder.encode("Content-Encoding: nonce\0"),
      },
      ikmCryptoKey2,
      96
    )
  );

  // Encrypt with AES-128-GCM
  const aesKey = await crypto.subtle.importKey(
    "raw",
    cekBits,
    { name: "AES-GCM" },
    false,
    ["encrypt"]
  );

  // Payload padding: add delimiter byte 0x02 (last record)
  const paddedPayload = concatUint8Arrays(
    encoder.encode(payload),
    new Uint8Array([2]) // record delimiter
  );

  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: nonce },
      aesKey,
      paddedPayload
    )
  );

  // Build aes128gcm header: salt(16) + rs(4) + idlen(1) + keyid(65)
  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);

  const header = concatUint8Arrays(
    salt,
    rs,
    new Uint8Array([localPublicKeyRaw.length]),
    localPublicKeyRaw
  );

  const encrypted = concatUint8Arrays(header, ciphertext);

  return { encrypted, localPublicKey: localPublicKeyRaw, salt };
}

async function sendPushNotification(
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  payload: string,
  vapidSubject: string,
  vapidPublicKey: string,
  vapidPrivateKey: string
): Promise<Response> {
  const jwt = await generateVapidJwt(
    subscription.endpoint,
    vapidSubject,
    vapidPublicKey,
    vapidPrivateKey
  );

  const { encrypted } = await encryptPayload(payload, subscription.keys);

  const response = await fetch(subscription.endpoint, {
    method: "POST",
    headers: {
      Authorization: `vapid t=${jwt}, k=${vapidPublicKey}`,
      TTL: "86400",
      "Content-Type": "application/octet-stream",
      "Content-Encoding": "aes128gcm",
      Urgency: "high",
      "Content-Length": encrypted.byteLength.toString(),
    },
    body: encrypted,
  });

  return response;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;

    const body = await req.json();
    const type = body.type || "turn";

    console.log(`[notify] Accepted request: type=${type}`);

    // Auth: poke type uses Bearer token; everything else uses x-notify-secret
    let authenticatedUserId: string | null = null;
    if (type === "poke" || type === "badge_sync" || type === "invite_reminder") {

      const authHeader = req.headers.get("Authorization");
      if (!authHeader?.startsWith("Bearer ")) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: authHeader } },
      });
      const { data: { user }, error: userError } = await userClient.auth.getUser();
      if (userError || !user) {
        return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      authenticatedUserId = user.id;
    } else {
      const notifySecret = Deno.env.get("NOTIFY_SECRET");
      if (notifySecret) {
        const requestSecret = req.headers.get("x-notify-secret");
        if (!requestSecret || requestSecret !== notifySecret) {
          console.error("[notify] Unauthorized: invalid or missing x-notify-secret header");
          return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
        }
      }
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey);

    const vapidPublicKey = Deno.env.get("VAPID_PUBLIC_KEY")!;
    const vapidPrivateKey = Deno.env.get("VAPID_PRIVATE_KEY")!;
    const vapidSubject = Deno.env.get("VAPID_SUBJECT")!;

    console.log(`[notify] VAPID pub=${vapidPublicKey?.slice(0,4)}...${vapidPublicKey?.slice(-4)}, priv=${vapidPrivateKey?.slice(0,4)}...${vapidPrivateKey?.slice(-4)}, sub=${vapidSubject}`);

    let targetUserId: string;
    let notificationPayload: string;

    if (type === "badge_sync") {
      // Silent, data-only push used to refresh the app-icon badge (and dismiss
      // notifications for a game) on native shells after the user has acted.
      targetUserId = authenticatedUserId!;
      const gameId = body.game_id ?? null;
      notificationPayload = JSON.stringify({
        silent: true,
        title: "",
        body: "",
        url: gameId ? `/game/${gameId}` : "/dashboard",
        tag: gameId ? `game-${gameId}` : "babble-general",
        game_id: gameId,
        action: "clear",
      });
    } else if (type === "game_accepted") {

      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      notificationPayload = JSON.stringify({
        title: "Game accepted!",
        body: `${actorName} accepted your game invite`,
        icon: "/pwa-192x192.png",
        url: `/game/${gameId}`,
        tag: `game-${gameId}`,
        game_id: gameId,
      });
    } else if (type === "friend_accepted") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      notificationPayload = JSON.stringify({
        title: "Friend request accepted!",
        body: `${actorName} accepted your friend request`,
        icon: "/pwa-192x192.png",
        url: "/dashboard",
        tag: "friend-accepted",
      });
    } else if (type === "game_invite") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      notificationPayload = JSON.stringify({
        title: "Game invite!",
        body: `${actorName} invited you to a game`,
        icon: "/pwa-192x192.png",
        url: "/dashboard",
        tag: `game-${gameId}`,
        game_id: gameId,
      });
    } else if (type === "friend_request") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      notificationPayload = JSON.stringify({
        title: "Friend request!",
        body: `${actorName} sent you a friend request`,
        icon: "/pwa-192x192.png",
        url: "/dashboard",
        tag: "friend-request",
      });
    } else if (type === "game_completed" || type === "game_resigned") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      const outcome = body.outcome || "ended";
      const winnerName = body.winner_name || actorName;
      const isGroup = Number(body.player_count || 2) > 2;
      let bodyText: string;
      let titleText: string;
      if (isGroup) {
        titleText = outcome === "won" ? "You won! 🏆" : "Game over!";
        if (outcome === "won") {
          bodyText = type === "game_resigned"
            ? "Everyone else resigned — you win!"
            : `You beat ${actorName}! 🎉`;
        } else if (outcome === "lost") {
          bodyText = `${winnerName} won the game`;
        } else {
          bodyText = `It's a draw between ${winnerName}`;
        }
      } else if (type === "game_resigned" && outcome === "won") {
        titleText = "Opponent resigned!";
        bodyText = `${actorName} resigned — you win!`;
      } else if (type === "game_resigned" && outcome === "lost") {
        titleText = "Game over";
        bodyText = `You resigned against ${actorName}`;
      } else if (outcome === "won") {
        titleText = "Game over!";
        bodyText = `You beat ${actorName}! 🎉`;
      } else if (outcome === "lost") {
        titleText = "Game over!";
        bodyText = `${actorName} won the game`;
      } else {
        titleText = "Game over!";
        bodyText = `Your game with ${actorName} ended in a draw`;
      }
      notificationPayload = JSON.stringify({
        title: titleText,
        body: bodyText,
        icon: "/pwa-192x192.png",
        url: `/game/${gameId}`,
        tag: `game-${gameId}`,
        game_id: gameId,
      });
    } else if (type === "poke") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      const pokeMessage = body.poke_message || "Hurry up and take your turn! 😤";
      notificationPayload = JSON.stringify({
        title: `${actorName} poked you! 👉`,
        body: pokeMessage,
        icon: "/pwa-192x192.png",
        url: `/game/${gameId}`,
        tag: `game-${gameId}`,
        game_id: gameId,
      });
    } else if (type === "invite_reminder") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      // Only the game creator may nudge invitees who haven't accepted yet.
      const { data: game } = await supabase
        .from("games")
        .select("id, created_by, status")
        .eq("id", gameId)
        .maybeSingle();
      if (!game || game.created_by !== authenticatedUserId) {
        return new Response(JSON.stringify({ error: "Forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: participant } = await supabase
        .from("game_participants")
        .select("user_id, status")
        .eq("game_id", gameId)
        .eq("user_id", targetUserId)
        .maybeSingle();
      if (!participant || participant.status !== "pending") {
        return new Response(JSON.stringify({ error: "Not pending" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      notificationPayload = JSON.stringify({
        title: "Game invite reminder ⏰",
        body: `${actorName} is waiting for you to accept their game invite`,
        icon: "/pwa-192x192.png",
        url: "/dashboard",
        tag: `game-${gameId}`,
        game_id: gameId,
      });
    } else if (type === "game_expiry_warning") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "your opponent";
      const gameId = body.game_id;
      notificationPayload = JSON.stringify({
        title: "Game expiring soon! ⏰",
        body: `Your game vs ${actorName} will expire in 24h if you don't play!`,
        icon: "/pwa-192x192.png",
        url: `/game/${gameId}`,
        tag: `game-${gameId}`,
        game_id: gameId,
      });
    } else if (type === "chat_message") {
      targetUserId = body.target_user_id;
      const actorName = body.actor_name || "Someone";
      const gameId = body.game_id;
      const messagePreview = body.message_preview || "";
      notificationPayload = JSON.stringify({
        title: `${actorName}`,
        body: messagePreview,
        icon: "/pwa-192x192.png",
        url: `/game/${gameId}?chat=1`,
        tag: `game-${gameId}`,
        game_id: gameId,
      });
    } else {
      // Turn change (original behavior)
      const { game_id, next_player_id, previous_player_id } = body;

      if (!game_id || !next_player_id) {
        console.error("[notify] Missing game_id or next_player_id for turn event");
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
        console.error("[notify] Game not found:", game_id);
        return new Response(
          JSON.stringify({ error: "not_found" }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (game.status !== "active") {
        console.log(`[notify] Skipping: game ${game_id} not active (${game.status})`);
        return new Response(
          JSON.stringify({ skipped: true, reason: "game_not_active" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (game.current_turn_user_id !== next_player_id) {
        console.log(`[notify] Skipping: turn already changed for game ${game_id}`);
        return new Response(
          JSON.stringify({ skipped: true, reason: "turn_already_changed" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (next_player_id === previous_player_id) {
        console.log(`[notify] Skipping: same player for game ${game_id}`);
        return new Response(
          JSON.stringify({ skipped: true, reason: "same_player" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      targetUserId = next_player_id;
      const actorName = body.actor_name || "Someone";
      const lastGuess = body.last_guess ? body.last_guess.toUpperCase() : null;
      const lastGuessCorrect = body.last_guess_correct || false;
      const lastWord = body.last_word ? body.last_word.toUpperCase() : null;
      const lastPoints = body.last_points || 0;

      let turnBody: string;
      if (lastGuessCorrect && lastWord && lastPoints) {
        turnBody = `${actorName} correctly guessed ${lastWord} for ${lastPoints}pts`;
      } else if (lastGuess) {
        turnBody = `${actorName} guessed ${lastGuess}. Your turn now`;
      } else {
        turnBody = `${actorName} passed. Your turn now`;
      }

      notificationPayload = JSON.stringify({
        title: "Your turn!",
        body: turnBody,
        icon: "/pwa-192x192.png",
        url: `/game/${game_id}`,
        tag: `game-${game_id}`,
        game_id: game_id,
      });
    }

    if (!targetUserId) {
      console.error("[notify] No target user determined");
      return new Response(
        JSON.stringify({ error: "No target user" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[notify] Target user: ${targetUserId}, type: ${type}`);

    // Authoritative badge count for the target user (turn games + pending friend
    // requests + pending game invites). Delivered inside every push so the badge
    // updates even when the app is closed or the phone is in Do Not Disturb.
    let badgeCount = 0;
    try {
      const { data: badgeData, error: badgeError } = await supabase.rpc("get_badge_count", {
        p_user_id: targetUserId,
      });
      if (badgeError) {
        console.error("[notify] badge count error:", badgeError.message);
      } else if (typeof badgeData === "number") {
        badgeCount = badgeData;
      }
    } catch (e) {
      console.error("[notify] badge count failed:", e);
    }
    console.log(`[notify] Badge count for ${targetUserId}: ${badgeCount}`);

    // Inject the badge count into the payload delivered to the service worker
    try {
      const withBadge = { ...JSON.parse(notificationPayload), badge: badgeCount };
      notificationPayload = JSON.stringify(withBadge);
    } catch {
      /* payload already validated above */
    }



    // Fetch all push subscriptions for the target user
    const { data: subscriptions, error: subError } = await supabase
      .from("push_subscriptions")
      .select("id, subscription, created_at")
      .eq("user_id", targetUserId)
      .order("created_at", { ascending: false });

    if (subError) {
      console.error("[notify] Error fetching subscriptions:", subError);
      return new Response(
        JSON.stringify({ error: "internal_error" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!subscriptions || subscriptions.length === 0) {
      console.log(`[notify] No subscriptions found for user ${targetUserId}`);
      return new Response(
        JSON.stringify({ sent: 0, reason: "no_subscriptions" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[notify] Found ${subscriptions.length} subscription(s) for user ${targetUserId}`);

    let sent = 0;
    const expiredIds: string[] = [];
    const seenKeys = new Set<string>();
    const duplicateIds: string[] = [];

    // Parse payload once for Expo path (which expects structured fields, not encrypted blob)
    let parsedPayload: { title?: string; body?: string; url?: string; tag?: string; game_id?: string | null; silent?: boolean; action?: string } = {};
    try {
      parsedPayload = JSON.parse(notificationPayload);
    } catch {
      // only used for Expo path
    }

    const getExpoToken = (subData: any): string | undefined => {
      const rawToken =
        (typeof subData?.token === "string" && subData.token) ||
        (typeof subData?.expo_push_token === "string" && subData.expo_push_token) ||
        (typeof subData?.endpoint === "string" && subData.endpoint.startsWith("expo://")
          ? subData.endpoint.replace(/^expo:\/\//, "")
          : undefined);
      return typeof rawToken === "string" ? rawToken.trim() : undefined;
    };

    const getNativePlatform = (subData: any): string | undefined => {
      const platform = typeof subData?.platform === "string" ? subData.platform.toLowerCase() : "";
      if (platform === "android" || platform === "ios") return platform;
      return undefined;
    };

    for (const sub of subscriptions) {
      try {
        const subData = sub.subscription as any;

        // Dedupe: same physical device may be registered multiple times
        // (e.g. web bridge inserted `expo://...` row + native shell inserted
        // `expo_push_token` row for the same ExponentPushToken). Send once.
        const expoTokenKey = getExpoToken(subData);
        const dedupeKey = expoTokenKey
          ? `expo:${expoTokenKey}`
          : typeof subData?.endpoint === "string"
            ? `web:${subData.endpoint}`
            : `id:${sub.id}`;
        const platformKey = expoTokenKey && getNativePlatform(subData)
          ? `expo-platform:${getNativePlatform(subData)}`
          : undefined;

        if (seenKeys.has(dedupeKey) || (platformKey && seenKeys.has(platformKey))) {
          console.log(`[notify] Duplicate native subscription ${sub.id} (${(platformKey || dedupeKey).slice(0, 40)}…) — skipping and cleaning up`);
          duplicateIds.push(sub.id);
          continue;
        }
        seenKeys.add(dedupeKey);
        if (platformKey) seenKeys.add(platformKey);

        // ─── Expo Push API path (native iOS/Android shell) ───
        const isExpo =
          subData?.expo === true ||
          (typeof subData?.endpoint === "string" && subData.endpoint.startsWith("expo://")) ||
          (typeof subData?.token === "string" && subData.token.startsWith("ExponentPushToken")) ||
          (typeof subData?.expo_push_token === "string" && subData.expo_push_token.startsWith("ExponentPushToken"));

        if (isExpo) {
          const token = getExpoToken(subData);

          if (!token || !/^ExponentPushToken\[.+\]$/.test(token)) {
            console.error(`[notify] Invalid Expo token for ${sub.id}, will clean up`);
            expiredIds.push(sub.id);
            continue;
          }

          const platform: string = typeof subData?.platform === "string" ? subData.platform : "unknown";
          const isSilent = parsedPayload.silent === true;
          const collapseId = parsedPayload.tag || "babble-general";

          // Android has no silent-push equivalent: Expo/FCM renders every push
          // it delivers, so a data-only badge sync surfaces as a blank
          // notification. Skip it — the shell updates the badge in-app.
          if (isSilent && platform !== "ios") {
            console.log(`[notify] Skipping silent push for non-iOS subscription ${sub.id}`);
            continue;
          }

          // Android requires a notification channel registered by the native shell
          // with the same channelId for the notification to surface. The Expo shell
          // must register a channel with ID "default".
          const expoMessage: Record<string, unknown> = {

            to: token,
            badge: badgeCount,
            // Collapse/replace: a newer alert for the same game supersedes the old
            // one instead of stacking in the tray.
            collapseKey: collapseId,
            categoryId: collapseId,
            data: {
              url: parsedPayload.url || "/dashboard",
              tag: parsedPayload.tag,
              badge: badgeCount,
              game_id: parsedPayload.game_id,
              action: parsedPayload.action ?? (isSilent ? "clear" : "show"),
              silent: isSilent,
            },
          };

          if (isSilent) {
            // Data-only: wake the shell so it can update the badge / dismiss
            // notifications without showing anything to the user.
            expoMessage.priority = "normal";
            expoMessage._contentAvailable = true;
          } else {
            expoMessage.title = parsedPayload.title || "BabbleBattle";
            expoMessage.body = parsedPayload.body || "";
            expoMessage.sound = "default";
            expoMessage.priority = "high";
            expoMessage.channelId = "default";
            if (platform === "android") {
              // Helps Android render the notification with a stable group/icon color
              expoMessage.icon = "/pwa-192x192.png";
            }
          }


          const expoResp = await fetch("https://exp.host/--/api/v2/push/send", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "application/json",
              "Accept-Encoding": "gzip, deflate",
            },
            body: JSON.stringify(expoMessage),
          });

          if (!expoResp.ok) {
            const txt = await expoResp.text();
            console.error(`[notify] ✗ Expo push HTTP ${expoResp.status} for ${sub.id}: ${txt}`);
            continue;
          }

          const expoJson = await expoResp.json().catch(() => null) as any;
          const ticket = expoJson?.data;
          if (ticket?.status === "ok") {
            console.log(`[notify] ✓ Expo push sent to ${sub.id}`);
            sent++;
          } else if (ticket?.status === "error") {
            const errCode = ticket?.details?.error;
            console.error(`[notify] ✗ Expo error for ${sub.id}: ${ticket.message} (${errCode})`);
            if (errCode === "DeviceNotRegistered") {
              expiredIds.push(sub.id);
            }
          } else {
            console.error(`[notify] ✗ Expo unexpected response for ${sub.id}:`, expoJson);
          }
          continue;
        }

        // ─── Web Push (RFC 8291) path ───
        if (!subData?.endpoint || !subData?.keys?.p256dh || !subData?.keys?.auth) {
          console.error(`[notify] Invalid subscription data for ${sub.id}, skipping`);
          expiredIds.push(sub.id);
          continue;
        }

        const response = await sendPushNotification(
          subData,
          notificationPayload,
          vapidSubject,
          vapidPublicKey,
          vapidPrivateKey
        );

        if (response.status === 201 || response.status === 200) {
          console.log(`[notify] ✓ Push sent to ${sub.id} (${response.status})`);
          sent++;
        } else if (response.status === 403 || response.status === 404 || response.status === 410) {
          const reason = response.status === 403 ? 'stale_vapid_or_expired' : 'expired';
          console.log(`[notify] Subscription ${sub.id} invalid (${response.status} ${reason}), will clean up`);
          expiredIds.push(sub.id);
        } else {
          const respBody = await response.text();
          console.error(`[notify] ✗ Push failed for ${sub.id}: ${response.status} ${respBody}`);
        }
      } catch (err) {
        console.error(`[notify] Error sending to subscription ${sub.id}:`, err);
      }
    }

    // Clean up expired subscriptions and duplicates
    const toDelete = [...new Set([...expiredIds, ...duplicateIds])];
    if (toDelete.length > 0) {
      await supabase.from("push_subscriptions").delete().in("id", toDelete);
      console.log(`[notify] Deleted ${expiredIds.length} expired + ${duplicateIds.length} duplicate subscriptions`);
    }

    console.log(`[notify] Result: ${sent}/${subscriptions.length} sent, ${expiredIds.length} expired, ${duplicateIds.length} dupes`);


    return new Response(
      JSON.stringify({ sent, total: subscriptions.length, expired: expiredIds.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (err) {
    console.error("[notify] Unexpected error:", err);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
