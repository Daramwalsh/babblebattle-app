import { useCallback, useEffect, useState } from "react";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "../lib/supabase";

export type PushStatus =
  | "loading"
  | "unsupported"
  | "permission_default"
  | "permission_denied"
  | "subscribed"
  | "not_subscribed";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export function usePushNotifications(userId: string | null) {
  const [status, setStatus] = useState<PushStatus>("loading");

  const register = useCallback(async () => {
    if (!Device.isDevice) {
      setStatus("unsupported");
      return false;
    }
    if (!userId) {
      setStatus("loading");
      return false;
    }

    const existing = await Notifications.getPermissionsAsync();
    let finalStatus = existing.status;
    if (existing.status !== "granted") {
      const requested = await Notifications.requestPermissionsAsync();
      finalStatus = requested.status;
    }

    if (finalStatus !== "granted") {
      setStatus(finalStatus === "denied" ? "permission_denied" : "permission_default");
      return false;
    }

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("turns", {
        name: "Turns",
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }

    const token = await Notifications.getExpoPushTokenAsync();
    const { error } = await supabase.from("push_subscriptions").insert({
      user_id: userId,
      subscription: {
        expo_push_token: token.data,
        platform: Platform.OS,
      },
      device_label: Platform.OS,
    } as any);

    if (error && error.code !== "23505") {
      setStatus("not_subscribed");
      return false;
    }

    setStatus("subscribed");
    return true;
  }, [userId]);

  useEffect(() => {
    if (!Device.isDevice) {
      setStatus("unsupported");
      return;
    }
    Notifications.getPermissionsAsync().then((permissions) => {
      if (permissions.status === "granted") setStatus("subscribed");
      else if (permissions.status === "denied") setStatus("permission_denied");
      else setStatus("permission_default");
    });
  }, []);

  return {
    status,
    isSupported: Device.isDevice,
    isSubscribed: status === "subscribed",
    subscribe: register,
  };
}
