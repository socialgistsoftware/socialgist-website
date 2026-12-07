import { Capacitor } from '@capacitor/core';
import { api } from './api';

export type PushPlatform = 'android' | 'ios' | 'web';

export interface PushMessage {
  title?: string;
  body?: string;
  data: Record<string, string>;
}

type PushListener = (message: PushMessage) => void;

const listeners = new Set<PushListener>();
const TOKEN_KEY = 'socialgist:pushToken';

/** Subscribe to foreground pushes (in-app banner / toast). */
export function onPushMessage(listener: PushListener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function emit(message: PushMessage): void {
  for (const listener of listeners) listener(message);
}

function storeToken(token: string): void {
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    /* storage disabled */
  }
}

function readToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

async function saveToken(token: string, platform: PushPlatform): Promise<void> {
  storeToken(token);
  await api.post('/devices', { token, platform }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Web (Firebase JS SDK + service worker)
// ---------------------------------------------------------------------------
const webConfig = {
  apiKey: (import.meta.env.VITE_FIREBASE_API_KEY as string | undefined) ?? '',
  authDomain: (import.meta.env.VITE_FIREBASE_AUTH_DOMAIN as string | undefined) ?? '',
  projectId: (import.meta.env.VITE_FIREBASE_PROJECT_ID as string | undefined) ?? '',
  storageBucket: (import.meta.env.VITE_FIREBASE_STORAGE_BUCKET as string | undefined) ?? '',
  messagingSenderId: (import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID as string | undefined) ?? '',
  appId: (import.meta.env.VITE_FIREBASE_APP_ID as string | undefined) ?? '',
};

const vapidKey = (import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined) ?? '';

export const webPushConfigured = Boolean(
  webConfig.apiKey &&
    webConfig.projectId &&
    webConfig.messagingSenderId &&
    webConfig.appId &&
    vapidKey,
);

let webReady = false;

async function enableWeb(): Promise<PushPlatform | null> {
  if (webReady) return 'web';
  if (!webPushConfigured) return null;
  if (!('serviceWorker' in navigator) || !('Notification' in window)) return null;

  try {
    const { initializeApp, getApps } = await import('firebase/app');
    const { getMessaging, getToken, isSupported, onMessage } = await import('firebase/messaging');

    if (!(await isSupported())) return null;

    const app = getApps()[0] ?? initializeApp(webConfig);
    const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return null;

    const messaging = getMessaging(app);
    const token = await getToken(messaging, { vapidKey, serviceWorkerRegistration: registration });
    if (!token) return null;

    onMessage(messaging, (payload) => {
      emit({
        title: payload.notification?.title,
        body: payload.notification?.body,
        data: (payload.data ?? {}) as Record<string, string>,
      });
    });

    await saveToken(token, 'web');
    webReady = true;
    return 'web';
  } catch (error) {
    console.warn('[push] web registration failed', error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Native (Capacitor Push Notifications -> FCM / APNs)
// ---------------------------------------------------------------------------
let nativeReady = false;

async function enableNative(): Promise<PushPlatform | null> {
  if (nativeReady) return Capacitor.getPlatform() as PushPlatform;
  const platform = Capacitor.getPlatform() as 'android' | 'ios';

  try {
    const { PushNotifications } = await import('@capacitor/push-notifications');

    let permission = await PushNotifications.checkPermissions();
    if (permission.receive === 'prompt' || permission.receive === 'prompt-with-rationale') {
      permission = await PushNotifications.requestPermissions();
    }
    if (permission.receive !== 'granted') return null;

    await PushNotifications.addListener('pushNotificationReceived', (notification) => {
      emit({
        title: notification.title ?? undefined,
        body: notification.body ?? undefined,
        data: (notification.data ?? {}) as Record<string, string>,
      });
    });

    await PushNotifications.addListener('pushNotificationActionPerformed', (action) => {
      window.dispatchEvent(
        new CustomEvent('socialgist:push-open', {
          detail: { chatId: action.notification.data?.chatId },
        }),
      );
    });

    const token = await new Promise<string | null>((resolve) => {
      let settled = false;
      const finish = (value: string | null) => {
        if (settled) return;
        settled = true;
        resolve(value);
      };
      void PushNotifications.addListener('registration', (result) => finish(result.value));
      void PushNotifications.addListener('registrationError', (error) => {
        console.warn('[push] native registration failed', error);
        finish(null);
      });
      void PushNotifications.register();
      window.setTimeout(() => finish(null), 15_000);
    });

    if (!token) return null;

    await saveToken(token, platform);
    nativeReady = true;
    return platform;
  } catch (error) {
    console.warn('[push] native setup failed', error);
    return null;
  }
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------
export function pushSupported(): boolean {
  if (Capacitor.isNativePlatform()) return true;
  return webPushConfigured;
}

/** Requests permission, obtains an FCM token and registers it with the API. */
export async function enablePush(): Promise<PushPlatform | null> {
  if (Capacitor.isNativePlatform()) return enableNative();
  return enableWeb();
}

/** Unregisters the current device (call on logout). */
export async function disablePush(): Promise<void> {
  const token = readToken();
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage disabled */
  }
  webReady = false;
  nativeReady = false;
  if (!token) return;
  await api.delete(`/devices/${encodeURIComponent(token)}`).catch(() => undefined);
}
