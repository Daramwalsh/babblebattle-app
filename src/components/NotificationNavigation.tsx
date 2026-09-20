import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { onNativeMessage } from "@/lib/nativeBridge";

type NotificationMessage = {
  type?: unknown;
  url?: unknown;
  gameId?: unknown;
  game_id?: unknown;
  data?: {
    url?: unknown;
    gameId?: unknown;
    game_id?: unknown;
  };
};

function destinationFor(message: NotificationMessage): string | null {
  const nested = message.data;
  const url = typeof message.url === "string"
    ? message.url
    : typeof nested?.url === "string"
      ? nested.url
      : null;
  if (url?.startsWith("/")) return url;

  const gameId = message.gameId ?? message.game_id ?? nested?.gameId ?? nested?.game_id;
  return typeof gameId === "string" && gameId ? `/game/${gameId}` : null;
}

const NotificationNavigation = () => {
  const navigate = useNavigate();

  useEffect(() => {
    const openDestination = (message: NotificationMessage) => {
      if (message.type !== "NOTIFICATION_CLICKED") return;
      const destination = destinationFor(message);
      if (destination) navigate(destination);
    };

    const onServiceWorkerMessage = (event: MessageEvent) => openDestination(event.data ?? {});
    navigator.serviceWorker?.addEventListener("message", onServiceWorkerMessage);
    const offNative = onNativeMessage(openDestination);

    return () => {
      navigator.serviceWorker?.removeEventListener("message", onServiceWorkerMessage);
      offNative();
    };
  }, [navigate]);

  return null;
};

export default NotificationNavigation;