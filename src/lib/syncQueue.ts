/**
 * Antrian sinkronisasi lokal yang tahan reload.
 *
 * `dirty`  = ide yang perlu di-upsert ke cloud (create/update).
 * `deleted` = ide yang perlu di-soft-delete di cloud (tombstone).
 *
 * Antrian ini kecil (hanya daftar id) sehingga aman disimpan di localStorage.
 * Perubahan sebenarnya selalu ada di IndexedDB, jadi flush cukup membaca ide
 * terbaru dari penyimpanan lokal saat koneksi tersedia.
 */

const DIRTY_KEY = 'amanlintas_sync_dirty_v1';
const DELETED_KEY = 'amanlintas_sync_deleted_v1';

function readIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string' && item.length > 0);
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: Iterable<string>): void {
  try {
    const unique = Array.from(new Set(Array.from(ids).filter(Boolean)));
    if (unique.length > 0) {
      localStorage.setItem(key, JSON.stringify(unique));
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // Abaikan kegagalan storage; data utama tetap tersimpan di IndexedDB.
  }
}

export function getDirtyIdeaIds(): string[] {
  return readIds(DIRTY_KEY);
}

export function getPendingDeleteIds(): string[] {
  return readIds(DELETED_KEY);
}

export function getPendingSyncCount(): number {
  return getDirtyIdeaIds().length + getPendingDeleteIds().length;
}

export function markIdeasDirty(ids: string[]): void {
  if (ids.length === 0) return;
  const dirty = new Set(getDirtyIdeaIds());
  const deleted = new Set(getPendingDeleteIds());
  for (const id of ids) {
    if (!id || deleted.has(id)) continue;
    dirty.add(id);
  }
  writeIds(DIRTY_KEY, dirty);
}

export function markIdeasDeleted(ids: string[]): void {
  if (ids.length === 0) return;
  const deleted = new Set(getPendingDeleteIds());
  const dirty = new Set(getDirtyIdeaIds());
  for (const id of ids) {
    if (!id) continue;
    deleted.add(id);
    dirty.delete(id);
  }
  writeIds(DELETED_KEY, deleted);
  writeIds(DIRTY_KEY, dirty);
}

export function clearDirtyIdeas(ids: string[]): void {
  if (ids.length === 0) return;
  const remove = new Set(ids);
  const next = getDirtyIdeaIds().filter((id) => !remove.has(id));
  writeIds(DIRTY_KEY, next);
}

export function clearPendingDeletes(ids: string[]): void {
  if (ids.length === 0) return;
  const remove = new Set(ids);
  const next = getPendingDeleteIds().filter((id) => !remove.has(id));
  writeIds(DELETED_KEY, next);
}

export function clearSyncQueue(): void {
  try {
    localStorage.removeItem(DIRTY_KEY);
    localStorage.removeItem(DELETED_KEY);
  } catch {
    // Abaikan.
  }
}
