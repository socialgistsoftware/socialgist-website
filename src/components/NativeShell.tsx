import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';

/**
 * Native-only polish: paint the status bar to match the violet toolbar and
 * hide the Capacitor splash once React is on screen.
 */
export function NativeShell() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    void (async () => {
      try {
        const { StatusBar, Style } = await import('@capacitor/status-bar');
        await StatusBar.setStyle({ style: Style.Light });
        if (Capacitor.getPlatform() === 'android') {
          await StatusBar.setBackgroundColor({ color: '#6D28D9' });
          await StatusBar.setOverlaysWebView({ overlay: false });
        }
      } catch {
        /* plugin not available on this platform */
      }

      try {
        const { SplashScreen } = await import('@capacitor/splash-screen');
        await SplashScreen.hide();
      } catch {
        /* splash plugin not installed */
      }
    })();
  }, []);

  return null;
}
