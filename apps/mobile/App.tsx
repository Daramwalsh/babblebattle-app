import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { WebAppScreen } from "./src/screens/WebAppScreen";

SplashScreen.setOptions({
  duration: 0,
  fade: false,
});

void SplashScreen.preventAutoHideAsync();

export default function App() {
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <WebAppScreen />
    </SafeAreaProvider>
  );
}
