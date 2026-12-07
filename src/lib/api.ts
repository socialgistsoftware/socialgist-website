import type { AuthResult, MediaDescriptor, Session, TokenPair, User } from './types';
import { clearSession, getSession, setSession } from './session';

// The deployed API. Keeping it as the fallback means web builds and the native
// shell connect to the real backend even when VITE_API_URL is not injected.
export const DEFAULT_API_URL = 'https://socialgist-monolith.onrender.com/api/v1';

export const API_URL =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') ?? DEFAULT_API_URL;

export const SOCKET_URL =
  (import.meta.env.VITE_SOCKET_URL as string | undefined)?.replace(/\/$/, '') ||
  API_URL.replace(/\/api\/v1$/, '') ||
  window.location.origin;

interface Envelope<T> {
  data: T;
  error: { code: string; message: string; details?: unknown } | null;
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

type Options = Omit<RequestInit, 'body'> & { body?: unknown; auth?: boolean };

export type RefreshResult = 'ok' | 'expired' | 'offline' | 'none';

let refreshInFlight: Promise<RefreshResult> | null = null;

/**
 * Rotates the refresh token. Crucially, a network failure never signs the user
 * out — only an explicit rejection from the server does. That is what lets the
 * app open offline with cached chats instead of bouncing to the login screen.
 */
export async function refreshSession(): Promise<RefreshResult> {
  const session = getSession();
  if (!session) return 'none';

  if (!refreshInFlight) {
    refreshInFlight = (async (): Promise<RefreshResult> => {
      try {
        const response = await fetch(`${API_URL}/auth/refresh`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ refreshToken: session.refreshToken }),
        });

        // Server/network trouble: keep the session and retry later.
        if (response.status >= 500 || response.status === 429) return 'offline';

        const payload = (await response.json().catch(() => null)) as Envelope<{
          user: User;
          tokens: TokenPair;
        }> | null;

        if (!response.ok || payload?.error || !payload?.data) {
          clearSession();
          return 'expired';
        }

        setSession({
          user: payload.data.user,
          accessToken: payload.data.tokens.accessToken,
          refreshToken: payload.data.tokens.refreshToken,
        });
        return 'ok';
      } catch {
        return 'offline';
      } finally {
        refreshInFlight = null;
      }
    })();
  }
  return refreshInFlight;
}

async function rawRequest<T>(path: string, options: Options = {}, retried = false): Promise<T> {
  const session = getSession();
  const headers = new Headers(options.headers);
  if (options.body !== undefined && !(options.body instanceof FormData)) {
    headers.set('content-type', 'application/json');
  }
  if (options.auth !== false && session) {
    headers.set('authorization', `Bearer ${session.accessToken}`);
  }

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers,
      body:
        options.body === undefined
          ? undefined
          : options.body instanceof FormData
            ? options.body
            : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Cannot reach SocialGist. Check your connection.');
  }

  if (response.status === 401 && !retried && options.auth !== false && getSession()) {
    const refreshed = await refreshSession();
    if (refreshed === 'ok') return rawRequest<T>(path, options, true);
  }

  const text = await response.text();
  let payload: Envelope<T> | null = null;
  if (text) {
    try {
      payload = JSON.parse(text) as Envelope<T>;
    } catch {
      payload = null;
    }
  }

  if (!response.ok || payload?.error) {
    const fallback =
      response.status === 401
        ? 'Session expired. Please sign in again.'
        : `Request failed (${response.status})`;
    throw new ApiError(
      response.status,
      payload?.error?.code ?? 'REQUEST_FAILED',
      payload?.error?.message ?? fallback,
    );
  }
  return (payload?.data ?? (null as T)) as T;
}

export const api = {
  get: <T>(path: string) => rawRequest<T>(path, { method: 'GET' }),
  post: <T>(path: string, body?: unknown) => rawRequest<T>(path, { method: 'POST', body }),
  patch: <T>(path: string, body?: unknown) => rawRequest<T>(path, { method: 'PATCH', body }),
  delete: <T>(path: string) => rawRequest<T>(path, { method: 'DELETE' }),
  upload: <T>(path: string, form: FormData) =>
    rawRequest<T>(path, { method: 'POST', body: form }),
  raw: rawRequest,
};

// ---------------------------------------------------------------------------
// Auth helpers
// ---------------------------------------------------------------------------
export async function loginRequest(identifier: string, password: string): Promise<Session> {
  const result = await rawRequest<AuthResult>('/auth/login', {
    method: 'POST',
    auth: false,
    body: { identifier, password },
  });
  return {
    user: result.user,
    accessToken: result.tokens.accessToken,
    refreshToken: result.tokens.refreshToken,
  };
}

export async function signupRequest(input: {
  name: string;
  username?: string;
  email?: string;
  phone?: string;
  password: string;
}): Promise<Session> {
  const result = await rawRequest<AuthResult>('/auth/signup', {
    method: 'POST',
    auth: false,
    body: input,
  });
  return {
    user: result.user,
    accessToken: result.tokens.accessToken,
    refreshToken: result.tokens.refreshToken,
  };
}

export async function logoutRequest(allDevices = false): Promise<void> {
  const session = getSession();
  if (!session) return;
  await rawRequest('/auth/logout', {
    method: 'POST',
    body: { refreshToken: session.refreshToken, allDevices },
  }).catch(() => undefined);
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------
export async function uploadMedia(
  file: File,
  purpose: 'chat' | 'status' | 'profile' | 'group',
  chatId?: string,
): Promise<MediaDescriptor> {
  const form = new FormData();
  form.set('file', file);
  form.set('purpose', purpose);
  if (chatId) form.set('chatId', chatId);
  return api.upload<MediaDescriptor>('/media/upload', form);
}
