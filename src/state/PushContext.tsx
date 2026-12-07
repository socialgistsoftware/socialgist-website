import { useEffect, type ReactNode } from 'react';
import { useToast } from '../components/Toast';
import { disablePush, enablePush, onPushMessage } from '../lib/push';
import { useAuth } from './AuthContext';

/**
 * Registers the device for Firebase push notifications once a session exists,
 * unregisters it on logout, and surfaces foreground messages as toasts.
 */
export function PushProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const { toast } = useToast();
  const userId = session?.user.id;

  useEffect(() => {
    if (!userId) {
      void disablePush();
      return;
    }
    let active = true;
    void enablePush().then((platform) => {
      if (active && platform) console.info(`[push] registered on ${platform}`);
    });
    return () => {
      active = false;
    };
  }, [userId]);

  useEffect(
    () =>
      onPushMessage((message) => {
        const text = [message.title, message.body].filter(Boolean).join(': ');
        if (text) toast(text, 'info');
      }),
    [toast],
  );

  return <>{children}</>;
}
