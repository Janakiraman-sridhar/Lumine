import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.lumine.reader',
  appName: 'Lumine',
  webDir: 'dist',
  server: {
    // Allow live reload in development when using cap run ios
    androidScheme: 'https',
  },
  ios: {
    scheme: 'Lumine',
    contentInset: 'automatic',
  },
};

export default config;
