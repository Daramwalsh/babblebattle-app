import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.babblebattle.mobile',
  appName: 'BabbleBattle',
  webDir: 'dist-mobile',
  backgroundColor: '#171A26',
  loggingBehavior: 'none',
  ios: { contentInset: 'always' },
  plugins: {
    SystemBars: { insetsHandling: 'native', style: 'DARK' },
    PushNotifications: { presentationOptions: ['badge', 'sound', 'banner', 'list'] },
  },
};

export default config;
