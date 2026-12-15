package com.babblebattle.mobile;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import androidx.core.splashscreen.SplashScreen;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override public void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        registerPlugin(BattleMobilePlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                if (bridge == null) return;
                bridge.getWebView().evaluateJavascript(
                    "window.battleBack && window.battleBack()",
                    result -> { if ("true".equals(result)) moveTaskToBack(true); }
                );
            }
        });
    }
}
