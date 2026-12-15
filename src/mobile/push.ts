import { PushNotifications as push } from "@capacitor/push-notifications";
import { supabase } from "@/integrations/supabase/client";
import { mobile, native, platform } from "./platform";
import { notificationData } from "./navigation";

let owner: string | null = null;
let pending = Promise.resolve();
let registered = false;
let retry: ReturnType<typeof setTimeout>;
let failures = 0;

async function save(uid: string, value: string) {
  const installation = await mobile.installation();

  if (owner !== uid) return;

  if (platform !== "ios" && platform !== "android") {
    throw new Error("Unsupported push platform");
  }

  const provider = platform === "ios" ? "apns" : "fcm";

  const token = provider === "apns"
    ? value.trim().toLowerCase()
    : value.trim();

  if (!token) {
    throw new Error("Missing native push token");
  }

  const environment =
    provider === "apns" && installation.development
      ? "sandbox"
      : "production";

  const { error } = await supabase.rpc(
    "register_native_push",
    {
      p_provider: provider,
      p_device_token: token,
      p_installation_id: installation.deviceId,
      p_environment: environment,
      p_user_id: uid,
    }
  );

  if (error) throw error;
}

async function forget(uid: string) {
  const installation = await mobile.installation();

  const { error } = await supabase.rpc(
    "unregister_native_push",
    {
      p_installation_id: installation.deviceId,
      p_user_id: uid,
    }
  );

  if (error) throw error;
}

function failed(uid: string) {
  if (owner !== uid) return;

  registered = false;
  clearTimeout(retry);

  console.warn(
    "Mobile notification registration failed. Will retry."
  );

  retry = setTimeout(
    () => void register(uid),
    Math.min(300000, 5000 * 2 ** failures++)
  );
}

async function register(uid: string) {
  if (owner !== uid) return;

  clearTimeout(retry);

  try {
    let { receive } = await push.checkPermissions();

    if (receive === "prompt") {
      ({ receive } = await push.requestPermissions());
    }

    if (receive !== "granted" || owner !== uid) return;

    retry = setTimeout(() => failed(uid), 30000);

    await push.register();
  } catch {
    failed(uid);
  }
}

export function setPushUser(uid: string | null) {
  if (owner === uid) return;

  owner = uid;
  clearTimeout(retry);

  failures = 0;
  registered = false;

  if (uid) {
    retry = setTimeout(() => void register(uid), 0);
  }
}

export async function signOut() {
  const uid = owner;

  if (native && uid) {
    setPushUser(null);

    await pending;

    try {
      await forget(uid);
    } catch (error) {
      setPushUser(uid);
      throw error;
    }

    await push.removeAllDeliveredNotifications()
      .catch(() => undefined);
  }

  const { error } = await supabase.auth.signOut();

  if (error && uid) {
    setPushUser(uid);
  }

  if (error) throw error;
}

export async function clearGame(gameId: string) {
  const { notifications } =
    await push.getDeliveredNotifications();

  const matches = notifications.filter(
    n => notificationData(n.data).gameId === gameId
  );

  if (matches.length) {
    await push.removeDeliveredNotifications({
      notifications: matches,
    });
  }
}

export async function listenForPush(
  open: (path: string) => void
) {
  const handles = await Promise.all([
    push.addListener("registration", ({ value }) => {
      const uid = owner;

      if (!uid) return;

      pending = pending.then(async () => {
        if (owner !== uid) return;

        await save(uid, value);

        if (owner !== uid) return;

        clearTimeout(retry);

        registered = true;
        failures = 0;
      }).catch(() => failed(uid));

      return pending;
    }),

    push.addListener("registrationError", () => {
      if (owner) failed(owner);
    }),

    push.addListener(
      "pushNotificationActionPerformed",
      ({ actionId, notification }) => {
        if (actionId === "tap") {
          const { route, gameId } =
            notificationData(notification.data);

          open(route ?? "/dashboard");

          window.dispatchEvent(
            new CustomEvent("babble:native-message", {
              detail: {
                ...notification.data,
                type: "NOTIFICATION_CLICKED",
                url: route,
                gameId,
                game_id: gameId,
                data: notification.data,
              },
            })
          );
        }
      }
    ),

    push.addListener(
      "pushNotificationReceived",
      notification => {
        const { route, clear, gameId } =
          notificationData(notification.data);

        if (clear && gameId) {
          void clearGame(gameId).catch(() => undefined);
        }

        window.dispatchEvent(
          new CustomEvent("babble:native-message", {
            detail: {
              ...notification.data,
              type: "PUSH_RECEIVED",
              url: route,
              gameId,
              game_id: gameId,
              data: notification.data,
            },
          })
        );

        window.dispatchEvent(
          new MessageEvent("battle-push", {
            data: {
              type: "PUSH_RECEIVED",
              url: route,
            },
          })
        );
      }
    ),
  ]);

  if (platform === "android") {
    await Promise.all(
      ["default", "turns"].map(id =>
        push.createChannel({
          id,
          name: id === "default" ? "Default" : "Turns",
          importance: 4,
          vibration: true,
          lights: true,
          lightColor: "#E4004F",
        }).catch(() => undefined)
      )
    );
  }

  const resume = () => {
    if (
      owner &&
      !registered &&
      document.visibilityState === "visible"
    ) {
      void register(owner);
    }
  };

  window.addEventListener("online", resume);
  document.addEventListener("visibilitychange", resume);

  return () => {
    setPushUser(null);
    window.removeEventListener("online", resume);
    document.removeEventListener("visibilitychange", resume);
    handles.forEach(h => void h.remove());
  };
}
