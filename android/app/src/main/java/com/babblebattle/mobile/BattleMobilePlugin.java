package com.babblebattle.mobile;

import android.content.Intent;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;
import java.util.UUID;

@CapacitorPlugin(name = "BattleMobile")
public class BattleMobilePlugin extends Plugin {
    @Override protected void handleOnNewIntent(Intent intent) {
        if (Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData() != null) {
            JSObject link = new JSObject();
            link.put("url", intent.getDataString());
            notifyListeners("link", link, true);
        }
    }

    @PluginMethod public void badge(PluginCall call) {
        // Android has no universal numeric launcher badge API.
        // Notification counts are supplied through FCM.
        call.resolve();
    }

    @PluginMethod public synchronized void installation(PluginCall call) {
        // Store the installation UUID outside Android's backup/restore set.
        File file = new File(getContext().getNoBackupFilesDir(), "babblebattle_installation_uuid.txt");
        UUID id;
        try {
            if (file.exists()) {
                try (BufferedReader input = new BufferedReader(new FileReader(file))) {
                    id = UUID.fromString(input.readLine());
                }
            } else {
                id = UUID.randomUUID();
                try (FileWriter output = new FileWriter(file)) {
                    output.write(id.toString());
                }
            }
            JSObject result = new JSObject();
            result.put("deviceId", id.toString());
            result.put("development", false);
            call.resolve(result);
        } catch (IOException | IllegalArgumentException | NullPointerException error) {
            call.reject("Cannot access notification installation", error);
        }
    }
}
