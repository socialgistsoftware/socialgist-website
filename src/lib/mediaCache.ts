import { Capacitor } from '@capacitor/core';
import { readMediaPath, writeMediaPath } from './localdb';

export type MediaKind = 'image' | 'video' | 'audio' | 'file';

const inFlight = new Map<string, Promise<string>>();

function hash(value: string): string {
  let h = 5381;
  for (let i = 0; i < value.length; i += 1) {
    h = (h * 33) ^ value.charCodeAt(i);
  }
  return (h >>> 0).toString(36);
}

function extensionFor(url: string, kind: MediaKind): string {
  try {
    const path = new URL(url).pathname;
    const ext = path.split('.').pop()?.toLowerCase() ?? '';
    if (/^[a-z0-9]{2,5}$/.test(ext)) return ext;
  } catch {
    /* relative or malformed URL */
  }
  if (kind === 'image') return 'jpg';
  if (kind === 'video') return 'mp4';
  if (kind === 'audio') return 'm4a';
  return 'bin';
}

/**
 * Returns a locally playable URL for a remote media file.
 *
 * On Android/iOS the file is downloaded once into the app cache and the
 * mapping is remembered in SQLite, so photos, voice notes and videos open
 * instantly and work offline. On the web the remote URL is returned.
 */
export async function resolveMedia(url: string, kind: MediaKind = 'image'): Promise<string> {
  if (!url || !Capacitor.isNativePlatform()) return url;
  if (url.startsWith('file:') || url.startsWith('capacitor:')) return url;

  const saved = await readMediaPath(url);
  if (saved) return Capacitor.convertFileSrc(saved);

  const pending = inFlight.get(url);
  if (pending) return pending;

  const task = (async () => {
    try {
      const { Filesystem, Directory } = await import('@capacitor/filesystem');
      const path = `socialgist-${hash(url)}.${extensionFor(url, kind)}`;
      const result = await Filesystem.downloadFile({
        url,
        path,
        directory: Directory.Cache,
      });
      const localPath = result.path ?? path;
      await writeMediaPath(url, localPath, kind);
      return Capacitor.convertFileSrc(localPath);
    } catch {
      return url;
    } finally {
      inFlight.delete(url);
    }
  })();

  inFlight.set(url, task);
  return task;
}
