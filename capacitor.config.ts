import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.socialgist.app',
  appName: 'SocialGist',
  webDir: 'dist',
  backgroundColor: '#FFF6FA',
  server: {
    androidScheme: 'https',
  },
};

export default config;
