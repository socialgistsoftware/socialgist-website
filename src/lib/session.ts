import { Capacitor } from '@capacitor/core';
import type { Session } from './types';

/**
 * Session storage.
 *
 * The session is kept in memory for synchronous reads, mirrored into
 * localStorage (works in the WebView for the current launch) and persisted
 * natively with Capacitor Preferences so the user stays signed in across app
 * restarts — WhatsApp-style.
 */
const STORAGE_KEY = 'socialgist.session';

type Listener = (session: Session | null) => void;

let current: Session | null = readLocal();
let hydrated = false;
const listeners = new Set<Listener>();

function parse(raw: string | null | undefined): Session | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Session;
    if (!parsed?.accessToken || !parsed?.refreshToken) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readLocal(): Session | null {
  try {
    return parse(localStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

function writeLocal(session: Session | null): void {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // storage can be unavailable in private mode
  }
}

async function persistNative(session: Session | null): Promise<void> {
  try {
    const { Preferences } = await import('@capacitor/preferences');
    if (session) {
      await Preferences.set({ key: STORAGE_KEY, value: JSON.stringify(session) });
    } else {
      await Preferences.remove({ key: STORAGE_KEY });
    }
  } catch {
    // localStorage is the fallback when Preferences is unavailable
  }
}

function emit(): void {
  for (const listener of listeners) listener(current);
}

export function getSession(): Session | null {
  return current;
}

/**
 * Loads the persisted session before React mounts. Native Preferences wins
 * over localStorage; if only localStorage has a session we push it to native
 * storage so the next cold start is instant.
 */
export async function hydrateSession(): Promise<void> {
  if (hydrated) return;
  hydrated = true;

  if (!Capacitor.isNativePlatform()) return;

  try {
    const { Preferences } = await import('@capacitor/preferences');
    const { value } = await Preferences.get({ key: STORAGE_KEY });
    const stored = parse(value);
    if (stored) {
      if (!current) {
        current = stored;
        writeLocal(stored);
        emit();
      }
    } else if (current) {
      await persistNative(current);
    }
  } catch {
    // keep whatever localStorage provided
  }
}

export function setSession(session: Session): void {
  current = session;
  writeLocal(session);
  void persistNative(session);
  emit();
}

export function updateTokens(accessToken: string, refreshToken: string): void {
  if (!current) return;
  setSession({ ...current, accessToken, refreshToken });
}

export function updateUser(user: Session['user']): void {
  if (!current) return;
  setSession({ ...current, user });
}

export function clearSession(): void {
  current = null;
  writeLocal(null);
  void persistNative(null);
  emit();
}

export function subscribeSession(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
