import { Capacitor, registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export const native = Capacitor.isNativePlatform();
export const platform = Capacitor.getPlatform();
export const publicOrigin = native ? "https://battle.babblegram.app" : window.location.origin;

export const mobile = registerPlugin<{
  installation(): Promise<{ deviceId: string; development: boolean }>;
  badge(options: { count: number }): Promise<void>;
  addListener(event: "link", cb: (link: { url: string }) => void): Promise<PluginListenerHandle>;
}>("BattleMobile");
