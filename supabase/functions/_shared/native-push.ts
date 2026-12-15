type NativeSubscription = {
  provider: "apns" | "fcm";
  device_token: string;
  environment: "sandbox" | "production";
};

type PushResult = {
  ok: boolean;
  expired: boolean;
  status: number;
  reason?: string;
};

const encoder = new TextEncoder();

function secret(name: string): string {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing secret: ${name}`);
  return value;
}

function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function pemBytes(pem: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(
    atob(pem.replace(/-----[^-]+-----/g, "").replace(/\s/g, "")),
    c => c.charCodeAt(0)
  );
}

async function signJWT(
  header: Record<string, unknown>,
  claims: Record<string, unknown>,
  pem: string,
  algorithm: "ES256" | "RS256"
): Promise<string> {
  const ec = algorithm === "ES256";

  const key = await crypto.subtle.importKey(
    "pkcs8",
    pemBytes(pem),
    ec
      ? { name: "ECDSA", namedCurve: "P-256" }
      : { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"]
  );

  const input =
    base64url(encoder.encode(JSON.stringify(header))) + "." +
    base64url(encoder.encode(JSON.stringify(claims)));

  const signature = await crypto.subtle.sign(
    ec
      ? { name: "ECDSA", hash: "SHA-256" }
      : { name: "RSASSA-PKCS1-v1_5" },
    key,
    encoder.encode(input)
  );

  return input + "." + base64url(new Uint8Array(signature));
}

let apnsCache: { token: string; until: number } | undefined;

async function apnsToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  if (apnsCache && apnsCache.until > now) {
    return apnsCache.token;
  }

  const token = await signJWT(
    { alg: "ES256", kid: secret("APNS_KEY_ID") },
    { iss: secret("APNS_TEAM_ID"), iat: now },
    atob(secret("APNS_PRIVATE_KEY_BASE64")),
    "ES256"
  );

  apnsCache = { token, until: now + 2700 };

  return token;
}

let fcmCache: { token: string; until: number } | undefined;

async function fcmToken(): Promise<string> {
  const now = Math.floor(Date.now() / 1000);

  if (fcmCache && fcmCache.until > now) {
    return fcmCache.token;
  }

  const account = JSON.parse(
    atob(secret("FCM_SERVICE_ACCOUNT_BASE64"))
  );

  const assertion = await signJWT(
    { alg: "RS256", typ: "JWT" },
    {
      iss: account.client_email,
      scope: "https://www.googleapis.com/auth/firebase.messaging",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    },
    account.private_key,
    "RS256"
  );

  const response = await fetch(
    "https://oauth2.googleapis.com/token",
    {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion,
      }),
      signal: AbortSignal.timeout(15000),
    }
  );

  const result = await response.json();

  if (!response.ok || !result.access_token) {
    throw new Error(`FCM authentication failed: ${response.status}`);
  }

  fcmCache = {
    token: result.access_token,
    until: now + Number(result.expires_in || 3600) - 120,
  };

  return fcmCache.token;
}

export async function sendNativePush(
  subscription: NativeSubscription,
  payload: string,
  badgeCount: number
): Promise<PushResult> {
  const data = JSON.parse(payload);

  const title = String(data.title || "BabbleBattle");
  const body = String(data.body || "");
  const url = String(data.url || "/dashboard");
  const gameId = data.game_id ||
    url.match(/^\/game\/([\w-]+)(?:[?#]|$)/)?.[1];
  const silent = data.silent === true;

  const customData: Record<string, string> = {
    url,
    badge: String(Math.max(0, Math.floor(badgeCount || 0))),
    silent: String(silent),
    ...(gameId ? { game_id: gameId } : {}),
    action: String(data.action || (silent ? "clear" : "show")),
    ...(data.tag ? { tag: String(data.tag) } : {}),
  };

  const badge = Math.max(0, Math.floor(badgeCount || 0));

  if (subscription.provider === "apns") {
    const host = subscription.environment === "sandbox"
      ? "api.sandbox.push.apple.com"
      : "api.push.apple.com";

    const response = await fetch(
      `https://${host}/3/device/${encodeURIComponent(subscription.device_token)}`,
      {
        method: "POST",
        headers: {
          authorization: `bearer ${await apnsToken()}`,
          "apns-topic": secret("APNS_BUNDLE_ID"),
          "apns-push-type": "alert",
          "apns-priority": silent ? "5" : "10",
          ...(!silent && data.tag &&
            encoder.encode(String(data.tag)).length <= 64
            ? { "apns-collapse-id": String(data.tag) }
            : {}),
          "content-type": "application/json",
        },
        body: JSON.stringify({
          aps: silent
            ? { badge, "content-available": 1 }
            : {
                alert: { title, body },
                sound: "default",
                badge,
              },
          ...customData,
        }),
        signal: AbortSignal.timeout(15000),
      }
    );

    const result = response.ok
      ? {}
      : await response.json().catch(() => ({}));

    if (result.reason === "ExpiredProviderToken") {
      apnsCache = undefined;
    }

    return {
      ok: response.ok,
      expired: response.status === 410 &&
        result.reason === "Unregistered",
      status: response.status,
      reason: result.reason,
    };
  }

  if (subscription.provider !== "fcm") {
    throw new Error("Unsupported native push provider");
  }

  const project = secret("FCM_PROJECT_ID");

  const response = await fetch(
    `https://fcm.googleapis.com/v1/projects/${project}/messages:send`,
    {
      method: "POST",
      headers: {
        authorization: `Bearer ${await fcmToken()}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        message: {
          token: subscription.device_token,
          ...(silent ? {} : { notification: { title, body } }),
          data: customData,
          android: {
            priority: silent ? "NORMAL" : "HIGH",
            ...(silent ? {} : { notification: {
              channel_id: "default",
              sound: "default",
              icon: "ic_notification",
              notification_count: badge,
              ...(data.tag ? { tag: String(data.tag) } : {}),
            }}),
          },
        },
      }),
      signal: AbortSignal.timeout(15000),
    }
  );

  const result = await response.json().catch(() => ({}));

  const reason = result.error?.details?.find(
    (detail: { errorCode?: string }) => detail.errorCode
  )?.errorCode ?? result.error?.status;

  if (response.status === 401) {
    fcmCache = undefined;
  }

  return {
    ok: response.ok,
    expired: reason === "UNREGISTERED",
    status: response.status,
    reason,
  };
}
