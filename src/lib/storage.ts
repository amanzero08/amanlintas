import type { AppSettings, AvatarTone, Idea } from '../types/idea';
import { sanitizeIdeaParentLinks } from './ideaTree';
import { buildSeedIdeas } from './seedIdeas';

const DB_NAME = 'amanlintas_db';
const DB_VERSION = 1;
const STORE_NAME = 'ideas';
const FALLBACK_KEY = 'amanlintas_ideas_fallback_v1';
const SETTINGS_KEY = 'amanlintas_settings_v1';
const THEME_KEY = 'amanlintas_theme';
const SEED_FLAG_KEY = 'amanlintas_seeded_v1';

export const DEFAULT_SETTINGS: AppSettings = {
  gpsEnabled: false,
  reverseGeocodeEnabled: true,
  theme: 'system',
  avatarTone: 'indigo',
};

let dbPromise: Promise<IDBDatabase> | null = null;

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      dbPromise = null;
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('parentId', 'parentId', { unique: false });
        store.createIndex('capturedAt', 'capturedAt', { unique: false });
      }
    };
    request.onsuccess = () => {
      const db = request.result;
      db.onclose = () => {
        dbPromise = null;
      };
      db.onversionchange = () => {
        db.close();
        dbPromise = null;
      };
      resolve(db);
    };
    request.onerror = () => {
      dbPromise = null;
      reject(request.error ?? new Error('IndexedDB open failed'));
    };
  });

  return dbPromise;
}

function readFallbackIdeas(): Idea[] {
  try {
    const raw = localStorage.getItem(FALLBACK_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeFallbackIdeas(ideas: Idea[]): void {
  try {
    localStorage.setItem(FALLBACK_KEY, JSON.stringify(ideas));
  } catch {
    // Ignore storage quota errors in fallback
  }
}

export async function loadIdeas(): Promise<Idea[]> {
  try {
    const db = await openDatabase();
    return await new Promise<Idea[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as Idea[]) ?? [];
        items.sort((a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime());
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    const items = readFallbackIdeas();
    items.sort((a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime());
    return items;
  }
}

export async function saveIdea(idea: Idea): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(idea);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const current = readFallbackIdeas().filter((item) => item.id !== idea.id);
    writeFallbackIdeas([idea, ...current]);
  }
}

export async function updateIdeaFields(
  id: string,
  patch: Partial<
    Pick<Idea, 'content' | 'placeLabel' | 'lat' | 'lng' | 'accuracyM' | 'aiSummary' | 'updatedAt'>
  >
): Promise<Idea | null> {
  try {
    const db = await openDatabase();
    return await new Promise<Idea | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        const existing = getReq.result as Idea | undefined;
        if (!existing) {
          resolve(null);
          return;
        }
        const updated: Idea = { ...existing, ...patch };
        store.put(updated);
        tx.oncomplete = () => resolve(updated);
      };
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const items = readFallbackIdeas();
    let updatedItem: Idea | null = null;
    const next = items.map((item) => {
      if (item.id === id) {
        updatedItem = { ...item, ...patch };
        return updatedItem;
      }
      return item;
    });
    writeFallbackIdeas(next);
    return updatedItem;
  }
}

function collectDescendantIds(allIdeas: Idea[], rootId: string): Set<string> {
  const toDelete = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const idea of allIdeas) {
      if (idea.parentId && toDelete.has(idea.parentId) && !toDelete.has(idea.id)) {
        toDelete.add(idea.id);
        added = true;
      }
    }
  }
  return toDelete;
}

export async function deleteIdeaCascade(id: string): Promise<string[]> {
  const allIdeas = await loadIdeas();
  const toDelete = collectDescendantIds(allIdeas, id);
  const deletedIds = Array.from(toDelete);

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const delId of deletedIds) {
        store.delete(delId);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const remaining = allIdeas.filter((item) => !toDelete.has(item.id));
    writeFallbackIdeas(remaining);
  }

  return deletedIds;
}

export async function importIdeas(rawItems: unknown[]): Promise<number> {
  const validIdeas: Idea[] = [];
  for (const item of rawItems) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (typeof record.id !== 'string' || typeof record.content !== 'string') continue;
    const content = record.content.trim();
    if (!content) continue;

    const rawSummary = record.aiSummary;
    const aiSummary =
      rawSummary &&
      typeof rawSummary === 'object' &&
      typeof (rawSummary as Record<string, unknown>).ringkasan === 'string' &&
      Array.isArray((rawSummary as Record<string, unknown>).poinKunci) &&
      typeof (rawSummary as Record<string, unknown>).langkahBerikutnya === 'string'
        ? {
            ringkasan: String((rawSummary as Record<string, unknown>).ringkasan),
            poinKunci: ((rawSummary as Record<string, unknown>).poinKunci as unknown[])
              .filter((p): p is string => typeof p === 'string'),
            langkahBerikutnya: String((rawSummary as Record<string, unknown>).langkahBerikutnya),
            generatedAt:
              typeof (rawSummary as Record<string, unknown>).generatedAt === 'string'
                ? String((rawSummary as Record<string, unknown>).generatedAt)
                : new Date().toISOString(),
          }
        : null;

    const rawParentId = typeof record.parentId === 'string' ? record.parentId : null;
    validIdeas.push({
      id: record.id,
      parentId: rawParentId === record.id ? null : rawParentId,
      content,
      source: record.source === 'voice' ? 'voice' : 'text',
      capturedAt:
        typeof record.capturedAt === 'string' && !Number.isNaN(Date.parse(record.capturedAt))
          ? record.capturedAt
          : new Date().toISOString(),
      createdAt:
        typeof record.createdAt === 'string' && !Number.isNaN(Date.parse(record.createdAt))
          ? record.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof record.updatedAt === 'string' && !Number.isNaN(Date.parse(record.updatedAt))
          ? record.updatedAt
          : undefined,
      lat: typeof record.lat === 'number' ? record.lat : null,
      lng: typeof record.lng === 'number' ? record.lng : null,
      accuracyM: typeof record.accuracyM === 'number' ? record.accuracyM : null,
      placeLabel: typeof record.placeLabel === 'string' ? record.placeLabel : null,
      aiSummary,
    });
  }

  if (validIdeas.length === 0) return 0;

  // Cadangan bisa saja tidak lengkap (induk hilang) atau rusak (siklus).
  // Angkat ide yatim menjadi akar agar tidak "hilang" dari daftar Jelajah.
  const { ideas: safeIdeas } = sanitizeIdeaParentLinks(validIdeas);

  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const idea of safeIdeas) {
        store.put(idea);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const importedIds = new Set(safeIdeas.map((idea) => idea.id));
    const current = readFallbackIdeas().filter((item) => !importedIds.has(item.id));
    writeFallbackIdeas([...safeIdeas, ...current]);
  }
  return safeIdeas.length;
}

const VALID_AVATAR_TONES: AvatarTone[] = ['indigo', 'mint', 'slate', 'subtle', 'success'];

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      gpsEnabled:
        typeof parsed.gpsEnabled === 'boolean' ? parsed.gpsEnabled : DEFAULT_SETTINGS.gpsEnabled,
      reverseGeocodeEnabled:
        typeof parsed.reverseGeocodeEnabled === 'boolean' ? parsed.reverseGeocodeEnabled : true,
      theme:
        parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system'
          ? parsed.theme
          : 'system',
      avatarTone:
        parsed.avatarTone && VALID_AVATAR_TONES.includes(parsed.avatarTone)
          ? parsed.avatarTone
          : 'indigo',
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    if (settings.theme === 'system') {
      localStorage.removeItem(THEME_KEY);
    } else {
      localStorage.setItem(THEME_KEY, settings.theme);
    }
  } catch {
    // Ignore storage errors
  }
}

export function applyThemePreference(theme: AppSettings['theme']): void {
  if (typeof document === 'undefined') return;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  document.documentElement.classList.toggle('dark', isDark);

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) {
    const styles = getComputedStyle(document.documentElement);
    const tokenColor = styles.getPropertyValue(isDark ? '--al-bg-canvas' : '--al-indigo').trim();
    if (tokenColor) {
      metaTheme.setAttribute('content', tokenColor);
    }
  }
}

export async function restoreSampleSeedIdeas(): Promise<Idea[]> {
  const seeds = buildSeedIdeas();
  for (const seed of seeds) {
    await saveIdea(seed);
  }
  try {
    localStorage.setItem(SEED_FLAG_KEY, 'true');
  } catch {
    // Ignore storage flag error
  }
  return await loadIdeas();
}

export interface ReplaceLocalIdeasOptions {
  /** Id yang memang harus dihapus (tombstone cloud / antrian hapus lokal). */
  removeIds?: Iterable<string>;
  /**
   * Pertahankan ide lokal yang tidak ada di daftar baru. Dipakai saat sinkronisasi
   * agar ide yang dibuat bersamaan dengan proses merge tidak ikut terhapus.
   */
  preserveUnlisted?: boolean;
}

export async function replaceLocalIdeas(
  ideas: Idea[],
  options?: ReplaceLocalIdeasOptions
): Promise<Idea[]> {
  const preserve = options?.preserveUnlisted ?? false;
  const removeIds = new Set(options?.removeIds ?? []);
  try {
    const db = await openDatabase();
    return await new Promise<Idea[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const writeIds = new Set(ideas.map((idea) => idea.id));
      let preserved: Idea[] = [];

      const writeAll = () => {
        store.clear();
        for (const idea of ideas) {
          store.put(idea);
        }
        for (const extra of preserved) {
          store.put(extra);
        }
      };

      if (preserve) {
        const req = store.getAll();
        req.onsuccess = () => {
          preserved = (req.result as Idea[]).filter(
            (old) => !writeIds.has(old.id) && !removeIds.has(old.id)
          );
          writeAll();
        };
        req.onerror = () => reject(req.error);
      } else {
        writeAll();
      }

      tx.oncomplete = () => resolve(preserved);
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const preserved: Idea[] = preserve
      ? readFallbackIdeas().filter(
          (old) => !ideas.some((idea) => idea.id === old.id) && !removeIds.has(old.id)
        )
      : [];
    writeFallbackIdeas([...ideas, ...preserved]);
    return preserved;
  }
}

export async function clearLocalIdeas(): Promise<void> {
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeFallbackIdeas([]);
  }
  try {
    localStorage.removeItem(SEED_FLAG_KEY);
  } catch {
    // Ignore storage flag error
  }
}

/**
 * Bersihkan seluruh data lokal milik akun (ide, pengaturan, tema). Dipakai
 * saat keluar atau setelah akun dihapus permanen.
 */
export async function clearLocalAppData(): Promise<void> {
  await clearLocalIdeas();
  try {
    localStorage.removeItem(SETTINGS_KEY);
    localStorage.removeItem(THEME_KEY);
  } catch {
    // Ignore storage errors
  }
}

