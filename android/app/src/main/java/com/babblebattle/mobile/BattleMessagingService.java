package com.babblebattle.mobile;

import android.app.NotificationManager;
import android.service.notification.StatusBarNotification;
import com.capacitorjs.plugins.pushnotifications.MessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

public class BattleMessagingService extends MessagingService {
    @Override public void onMessageReceived(RemoteMessage message) {
        Map<String, String> data = message.getData();

        if ("clear".equals(data.get("action"))) {
            String gameId = data.get("game_id");

            if (gameId != null && !gameId.isEmpty()) {
                NotificationManager manager =
                    getSystemService(NotificationManager.class);

                if (manager != null) {
                    for (StatusBarNotification notification :
                         manager.getActiveNotifications()) {
                        if (("game-" + gameId).equals(notification.getTag())) {
                            manager.cancel(
                                notification.getTag(),
                                notification.getId()
                            );
                        }
                    }
                }
            }
        }

        // Preserve Capacitor foreground notification events.
        super.onMessageReceived(message);
    }
}
