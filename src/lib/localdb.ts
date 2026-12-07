import { Capacitor } from '@capacitor/core';
import type { SQLiteDBConnection } from '@capacitor-community/sqlite';
import type { ChatSummary, Message } from './types';

/**
 * Offline-first local store.
 *
 * On Android/iOS this is a real SQLite database (`@capacitor-community/sqlite`).
 * In the browser (and as a safety net if the native plugin is unavailable) the
 * exact same API is backed by IndexedDB, so the website keeps working too.
 */
const DB_NAME = 'socialgist';
const DB_VERSION = 1;
const WEB_DB = 'socialgist-offline';
const WEB_STORE = 'kv';
const MAX_MESSAGES_PER_CHAT = 600;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS chats (
  owner TEXT NOT NULL,
  id TEXT NOT NULL,
  payload TEXT NOT NULL,
  activity INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (owner, id)
);
CREATE TABLE IF NOT EXISTS messages (
  owner TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (owner, id)
);
CREATE INDEX IF NOT EXISTS idx_messages_chat
  ON messages (owner, chat_id, created_at);
CREATE TABLE IF NOT EXISTS media (
  url TEXT PRIMARY KEY,
  local_path TEXT NOT NULL,
  kind TEXT,
  saved_at INTEGER NOT NULL
);
`;

let nativeDb: SQLiteDBConnection | null = null;
let initPromise: Promise<boolean> | null = null;

const isNative = () => Capacitor.isNativePlatform();

async function initNative(): Promise<boolean> {
  const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
  const connection = new SQLiteConnection(CapacitorSQLite);
  const check = await connection.isConnection(DB_NAME, false);
  const database = check.result
    ? await connection.retrieveConnection(DB_NAME, false)
    : await connection.createConnection(DB_NAME, false, 'no-encryption', DB_VERSION, false);

  if (!database) return false;
  const openState = await database.isDBOpen();
  if (!openState.result) await database.open();
  await database.execute(SCHEMA);
  nativeDb = database;
  return true;
}

export async function initLocalDb(): Promise<boolean> {
  if (!isNative()) return true;
  if (nativeDb) return true;
  if (!initPromise) {
    initPromise = initNative().catch((error) => {
      console.warn('[localdb] native SQLite unavailable, falling back to IndexedDB', error);
      return false;
    });
  }
  return initPromise;
}

async function readyDb(): Promise<SQLiteDBConnection | null> {
  await initLocalDb();
  return nativeDb;
}

// ---------------------------------------------------------------------------
// IndexedDB fallback
// ---------------------------------------------------------------------------
let webDbPromise: Promise<IDBDatabase> | null = null;

function openWebDb(): Promise<IDBDatabase> {
  if (!webDbPromise) {
    webDbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(WEB_DB, 1);
      request.onupgradeneeded = () => {
        const database = request.result;
        if (!database.objectStoreNames.contains(WEB_STORE)) {
          database.createObjectStore(WEB_STORE);
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  return webDbPromise;
}

async function webGet<T>(key: string): Promise<T | null> {
  try {
    const database = await openWebDb();
    return await new Promise<T | null>((resolve, reject) => {
      const tx = database.transaction(WEB_STORE, 'readonly');
      const request = tx.objectStore(WEB_STORE).get(key);
      request.onsuccess = () => resolve((request.result as T | undefined) ?? null);
      request.onerror = () => reject(request.error);
    });
  } catch {
    return null;
  }
}

async function webSet(key: string, value: unknown): Promise<void> {
  try {
    const database = await openWebDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(WEB_STORE, 'readwrite');
      tx.objectStore(WEB_STORE).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* cache is best-effort */
  }
}

async function webDelete(keys: string[]): Promise<void> {
  if (!keys.length) return;
  try {
    const database = await openWebDb();
    await new Promise<void>((resolve, reject) => {
      const tx = database.transaction(WEB_STORE, 'readwrite');
      const store = tx.objectStore(WEB_STORE);
      for (const key of keys) store.delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    /* ignore */
  }
}

async function webKeys(prefix: string): Promise<string[]> {
  try {
    const database = await openWebDb();
    const keys = await new Promise<IDBValidKey[]>((resolve, reject) => {
      const tx = database.transaction(WEB_STORE, 'readonly');
      const request = tx.objectStore(WEB_STORE).getAllKeys();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return keys.map(String).filter((key) => key.startsWith(prefix));
  } catch {
    return [];
  }
}

function parseRow<T>(row: Record<string, unknown> | undefined): T | null {
  if (!row || typeof row.payload !== 'string') return null;
  try {
    return JSON.parse(row.payload) as T;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Chats
// ---------------------------------------------------------------------------
export async function readChats(owner: string): Promise<ChatSummary[] | null> {
  if (!owner) return null;
  const database = await readyDb();
  if (!database) return webGet<ChatSummary[]>(`chats:${owner}`);

  try {
    const result = await database.query(
      'SELECT payload FROM chats WHERE owner = ? ORDER BY activity DESC',
      [owner],
    );
    const rows = (result.values ?? []) as Record<string, unknown>[];
    if (!rows.length) return null;
    const chats = rows
      .map((row) => parseRow<ChatSummary>(row))
      .filter((chat): chat is ChatSummary => Boolean(chat));
    return chats.length ? chats : null;
  } catch {
    return null;
  }
}

export async function writeChats(owner: string, chats: ChatSummary[]): Promise<void> {
  if (!owner) return;
  const database = await readyDb();
  if (!database) {
    await webSet(`chats:${owner}`, chats);
    return;
  }

  try {
    await database.run('DELETE FROM chats WHERE owner = ?', [owner]);
    for (const chat of chats) {
      const activity = new Date(chat.lastMessageAt ?? chat.createdAt).getTime() || 0;
      await database.run(
        'INSERT OR REPLACE INTO chats (owner, id, payload, activity) VALUES (?, ?, ?, ?)',
        [owner, chat.id, JSON.stringify(chat), activity],
      );
    }
  } catch (error) {
    console.warn('[localdb] could not cache chats', error);
  }
}

// ---------------------------------------------------------------------------
// Messages
// ---------------------------------------------------------------------------
export async function readMessages(owner: string, chatId: string): Promise<Message[]> {
  if (!owner || !chatId) return [];
  const database = await readyDb();
  if (!database) return (await webGet<Message[]>(`messages:${owner}:${chatId}`)) ?? [];

  try {
    const result = await database.query(
      'SELECT payload FROM messages WHERE owner = ? AND chat_id = ? ORDER BY created_at ASC',
      [owner, chatId],
    );
    const rows = (result.values ?? []) as Record<string, unknown>[];
    return rows
      .map((row) => parseRow<Message>(row))
      .filter((message): message is Message => Boolean(message));
  } catch {
    return [];
  }
}

export async function writeMessages(
  owner: string,
  chatId: string,
  messages: Message[],
): Promise<void> {
  if (!owner || !chatId || !messages.length) return;
  const database = await readyDb();

  if (!database) {
    const existing = (await webGet<Message[]>(`messages:${owner}:${chatId}`)) ?? [];
    const merged = new Map(existing.map((message) => [message.id, message]));
    for (const message of messages) merged.set(message.id, message);
    const next = [...merged.values()]
      .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
      .slice(-MAX_MESSAGES_PER_CHAT);
    await webSet(`messages:${owner}:${chatId}`, next);
    return;
  }

  try {
    for (const message of messages) {
      await database.run(
        'INSERT OR REPLACE INTO messages (owner, chat_id, id, created_at, payload) VALUES (?, ?, ?, ?, ?)',
        [owner, chatId, message.id, message.createdAt, JSON.stringify(message)],
      );
    }
    await database.run(
      `DELETE FROM messages
        WHERE owner = ? AND chat_id = ? AND id NOT IN (
          SELECT id FROM messages
          WHERE owner = ? AND chat_id = ?
          ORDER BY created_at DESC LIMIT ?
        )`,
      [owner, chatId, owner, chatId, MAX_MESSAGES_PER_CHAT],
    );
  } catch (error) {
    console.warn('[localdb] could not cache messages', error);
  }
}

export async function upsertMessage(owner: string, message: Message): Promise<void> {
  await writeMessages(owner, message.chatId, [message]);
}

// ---------------------------------------------------------------------------
// Media
// ---------------------------------------------------------------------------
export async function readMediaPath(url: string): Promise<string | null> {
  if (!url) return null;
  const database = await readyDb();
  if (!database) return null;
  try {
    const result = await database.query('SELECT local_path FROM media WHERE url = ?', [url]);
    const row = (result.values ?? [])[0] as { local_path?: string } | undefined;
    return row?.local_path ?? null;
  } catch {
    return null;
  }
}

export async function writeMediaPath(
  url: string,
  localPath: string,
  kind: string,
): Promise<void> {
  const database = await readyDb();
  if (!database) return;
  try {
    await database.run(
      'INSERT OR REPLACE INTO media (url, local_path, kind, saved_at) VALUES (?, ?, ?, ?)',
      [url, localPath, kind, Date.now()],
    );
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Housekeeping
// ---------------------------------------------------------------------------
export async function clearOwner(owner: string): Promise<void> {
  if (!owner) return;
  const database = await readyDb();
  if (!database) {
    const keys = await webKeys('');
    await webDelete(keys.filter((key) => key.includes(`:${owner}`)));
    return;
  }
  try {
    await database.run('DELETE FROM messages WHERE owner = ?', [owner]);
    await database.run('DELETE FROM chats WHERE owner = ?', [owner]);
  } catch {
    /* ignore */
  }
}
