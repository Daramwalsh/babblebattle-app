import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { supabase } from "./supabase";

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
    shouldShowBanner: true,
    shouldShowList: true,
  }),
});

export type NativePushSession = {
  accessToken: string;
  refreshToken: string;
};

export type NativePushRegistrationResult = {
  status: "registered" | "unsupported" | "denied" | "failed";
  token?: string;
};

export async function registerNativePushForUser(
  userId: string,
  session?: NativePushSession,
): Promise<NativePushRegistrationResult> {
  if (!Device.isDevice) {
    console.log("[Push] Native push requires a physical device.");
    return { status: "unsupported" };
  }

  if (session?.accessToken && session.refreshToken) {
    const { error } = await supabase.auth.setSession({
      access_token: session.accessToken,
      refresh_token: session.refreshToken,
    });

    if (error) {
      console.warn("[Push] Failed to sync Supabase session", error.message);
      return { status: "failed" };
    }
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#E4004F",
      sound: "default",
    });

    await Notifications.setNotificationChannelAsync("turns", {
      name: "Turns",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#E4004F",
      sound: "default",
    });
  }

  const existing = await Notifications.getPermissionsAsync();
  console.log("[Push] Existing permission status", existing.status);
  let finalStatus = existing.status;
  if (existing.status !== "granted") {
    const requested = await Notifications.requestPermissionsAsync({
      ios: {
        allowAlert: true,
        allowBadge: true,
        allowSound: true,
      },
    });
    finalStatus = requested.status;
  }

  if (finalStatus !== "granted") {
    console.warn("[Push] Notification permission not granted", finalStatus);
    return { status: "denied" };
  }

  const projectId =
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId;

  if (!projectId) {
    console.warn("[Push] Missing EAS project id");
    return { status: "failed" };
  }

  const token = await Notifications.getExpoPushTokenAsync(
    { projectId },
  );
  console.log("[Push] Expo push token created", token.data.slice(0, 18));

  await supabase
    .from("push_subscriptions")
    .delete()
    .eq("user_id", userId)
    .eq("subscription->>expo_push_token", token.data);

  const { error } = await supabase.from("push_subscriptions").insert({
    user_id: userId,
    subscription: {
      expo_push_token: token.data,
      platform: Platform.OS,
    },
    device_label: `${Platform.OS} native`,
  } as any);

  if (error && error.code !== "23505") {
    console.warn("[Push] Failed to store Expo push token", error.code, error.message);
    return { status: "failed", token: token.data };
  }

  return { status: "registered", token: token.data };
}
