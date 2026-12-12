import type { AppSettings, AvatarTone, Idea, IdeaSummary } from '../types/idea';
import { loadIdeas } from './storage';
import { supabase } from './supabase';
import {
  clearDirtyIdeas,
  clearPendingDeletes,
  getDirtyIdeaIds,
  getPendingDeleteIds,
  getPendingSyncCount,
  markIdeasDirty,
} from './syncQueue';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface IdeaRow {
  id: string;
  user_id: string;
  parent_id: string | null;
  content: string;
  source: 'text' | 'voice';
  captured_at: string;
  created_at: string;
  updated_at?: string;
  lat: number | null;
  lng: number | null;
  accuracy_m: number | null;
  place_label: string | null;
  ai_summary: IdeaSummary | null;
  deleted_at?: string | null;
}

interface UserSettingsRow {
  user_id: string;
  gps_enabled: boolean;
  reverse_geocode_enabled: boolean;
  theme: AppSettings['theme'];
  avatar_tone?: AvatarTone | null;
}

function rowToIdea(row: IdeaRow): Idea {
  return {
    id: row.id,
    parentId: row.parent_id,
    content: row.content,
    source: row.source === 'voice' ? 'voice' : 'text',
    capturedAt: row.captured_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lat: row.lat,
    lng: row.lng,
    accuracyM: row.accuracy_m,
    placeLabel: row.place_label,
    aiSummary: row.ai_summary ?? null,
  };
}

function ideaToRow(userId: string, idea: Idea): IdeaRow {
  return {
    id: idea.id,
    user_id: userId,
    parent_id: idea.parentId,
    content: idea.content,
    source: idea.source,
    captured_at: idea.capturedAt,
    created_at: idea.createdAt,
    updated_at: idea.updatedAt ?? idea.capturedAt,
    lat: idea.lat,
    lng: idea.lng,
    accuracy_m: idea.accuracyM,
    place_label: idea.placeLabel,
    ai_summary: idea.aiSummary ?? null,
  };
}

/**
 * Remaps any legacy non-UUID IDs (e.g. old seed-* strings) to valid UUIDs
 * while preserving parent-child relationships.
 */
export function normalizeIdeaUuids(ideas: Idea[]): { normalized: Idea[]; changed: boolean } {
  const idMap = new Map<string, string>();
  let changed = false;

  for (const idea of ideas) {
    if (!UUID_REGEX.test(idea.id)) {
      idMap.set(idea.id, crypto.randomUUID());
      changed = true;
    }
  }

  if (!changed) {
    return { normalized: ideas, changed: false };
  }

  const normalized = ideas.map((idea) => ({
    ...idea,
    id: idMap.get(idea.id) ?? idea.id,
    parentId: idea.parentId ? (idMap.get(idea.parentId) ?? idea.parentId) : null,
  }));

  return { normalized, changed: true };
}

function groupByDepth(ideas: Idea[]): Idea[][] {
  const byId = new Map(ideas.map((item) => [item.id, item]));
  const depthCache = new Map<string, number>();

  const getDepth = (id: string, trail = new Set<string>()): number => {
    if (depthCache.has(id)) return depthCache.get(id)!;
    const item = byId.get(id);
    if (!item || !item.parentId || !byId.has(item.parentId) || trail.has(id)) {
      depthCache.set(id, 0);
      return 0;
    }
    trail.add(id);
    const d = getDepth(item.parentId, trail) + 1;
    depthCache.set(id, d);
    return d;
  };

  const buckets = new Map<number, Idea[]>();
  for (const idea of ideas) {
    const d = getDepth(idea.id);
    const list = buckets.get(d) ?? [];
    list.push(idea);
    buckets.set(d, list);
  }

  return Array.from(buckets.keys())
    .sort((a, b) => a - b)
    .map((d) => buckets.get(d)!);
}

export interface CloudIdeaSnapshot {
  ideas: Idea[];
  /** id ide -> waktu soft-delete (tombstone) di cloud. */
  deletedAtById: Record<string, string>;
}

export async function fetchCloudIdeaSnapshot(userId: string): Promise<CloudIdeaSnapshot | null> {
  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) return null;
  const { data, error } = await supabase
    .from('ideas')
    .select('*')
    .eq('user_id', userId)
    .order('captured_at', { ascending: false });

  if (error || !data) {
    return null;
  }

  const ideas: Idea[] = [];
  const deletedAtById: Record<string, string> = {};
  for (const row of data as IdeaRow[]) {
    if (row.deleted_at) {
      deletedAtById[row.id] = row.deleted_at;
    } else {
      ideas.push(rowToIdea(row));
    }
  }
  return { ideas, deletedAtById };
}

export async function fetchCloudIdeas(userId: string): Promise<Idea[] | null> {
  const snapshot = await fetchCloudIdeaSnapshot(userId);
  return snapshot ? snapshot.ideas : null;
}

export async function upsertCloudIdeas(userId: string, ideas: Idea[]): Promise<boolean> {
  if (!supabase || ideas.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return false;
  }
  const { normalized } = normalizeIdeaUuids(ideas);
  const depthBuckets = groupByDepth(normalized);

  for (const bucket of depthBuckets) {
    const rows = bucket.map((idea) => ideaToRow(userId, idea));
    const { error } = await supabase.from('ideas').upsert(rows, { onConflict: 'id' });
    if (error) {
      return false;
    }
  }
  return true;
}

export async function updateCloudIdeaFields(
  userId: string,
  id: string,
  patch: Partial<
    Pick<Idea, 'content' | 'placeLabel' | 'lat' | 'lng' | 'accuracyM' | 'aiSummary' | 'updatedAt'>
  >
): Promise<boolean> {
  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) return false;

  const updatePayload: Record<string, unknown> = {};
  if (patch.updatedAt !== undefined) updatePayload.updated_at = patch.updatedAt;
  if (patch.content !== undefined) updatePayload.content = patch.content;
  if (patch.placeLabel !== undefined) updatePayload.place_label = patch.placeLabel;
  if (patch.lat !== undefined) updatePayload.lat = patch.lat;
  if (patch.lng !== undefined) updatePayload.lng = patch.lng;
  if (patch.accuracyM !== undefined) updatePayload.accuracy_m = patch.accuracyM;
  if (patch.aiSummary !== undefined) updatePayload.ai_summary = patch.aiSummary;

  if (Object.keys(updatePayload).length === 0) return true;

  const { error } = await supabase
    .from('ideas')
    .update(updatePayload)
    .eq('id', id)
    .eq('user_id', userId);

  return !error;
}

/**
 * Soft-delete: baris tetap ada sebagai tombstone agar perangkat lain tidak
 * meng-upload ulang ide yang sudah dihapus.
 */
export async function softDeleteCloudIdeas(userId: string, ids: string[]): Promise<boolean> {
  if (!supabase || ids.length === 0 || (typeof navigator !== 'undefined' && !navigator.onLine)) {
    return false;
  }
  const now = new Date().toISOString();
  const { error } = await supabase
    .from('ideas')
    .update({ deleted_at: now, updated_at: now })
    .eq('user_id', userId)
    .in('id', ids);

  return !error;
}

let flushInFlight: Promise<number> | null = null;

/**
 * Kirim antrian tertunda ke cloud. Aman dipanggil berkali-kali; hanya satu
 * proses yang berjalan pada satu waktu. Mengembalikan sisa item tertunda.
 */
export async function flushPendingSync(userId: string): Promise<number> {
  if (flushInFlight) return flushInFlight;

  const run = async (): Promise<number> => {
    if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) {
      return getPendingSyncCount();
    }

    // Ulangi beberapa kali jika ada perubahan baru yang masuk saat proses
    // berjalan. Berhenti jika tidak ada kemajuan (mis. server menolak) agar
    // tidak menjadi loop tanpa akhir.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const before = getPendingSyncCount();
      if (before === 0) break;

      const pendingDeletes = getPendingDeleteIds();
      if (pendingDeletes.length > 0) {
        const ok = await softDeleteCloudIdeas(userId, pendingDeletes);
        if (ok) clearPendingDeletes(pendingDeletes);
      }

      const dirtyIds = getDirtyIdeaIds();
      if (dirtyIds.length > 0) {
        const localIdeas = await loadIdeas();
        const localById = new Map(localIdeas.map((idea) => [idea.id, idea]));
        const items: Idea[] = [];
        const missing: string[] = [];

        for (const id of dirtyIds) {
          const idea = localById.get(id);
          if (idea) {
            items.push(idea);
          } else {
            missing.push(id);
          }
        }

        if (missing.length > 0) {
          clearDirtyIdeas(missing);
        }

        if (items.length > 0) {
          const ok = await upsertCloudIdeas(userId, items);
          if (ok) {
            clearDirtyIdeas(items.map((idea) => idea.id));
          } else {
            // Tetap antri agar dicoba lagi saat koneksi berikutnya.
            markIdeasDirty(items.map((idea) => idea.id));
          }
        }
      }

      if (getPendingSyncCount() >= before) break;
    }

    return getPendingSyncCount();
  };

  flushInFlight = run().finally(() => {
    flushInFlight = null;
  });
  return flushInFlight;
}

const VALID_AVATAR_TONES: AvatarTone[] = ['indigo', 'mint', 'slate', 'subtle', 'success'];

export async function fetchCloudSettings(userId: string): Promise<AppSettings | null> {
  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) return null;
  const { data, error } = await supabase
    .from('user_settings')
    .select('user_id, gps_enabled, reverse_geocode_enabled, theme, avatar_tone')
    .eq('user_id', userId)
    .maybeSingle();

  if (error) {
    // Fallback if avatar_tone column has not been added yet
    const { data: legacyData, error: legacyErr } = await supabase
      .from('user_settings')
      .select('user_id, gps_enabled, reverse_geocode_enabled, theme')
      .eq('user_id', userId)
      .maybeSingle();
    if (legacyErr || !legacyData) return null;
    const legacyRow = legacyData as UserSettingsRow;
    return {
      gpsEnabled: Boolean(legacyRow.gps_enabled),
      reverseGeocodeEnabled: Boolean(legacyRow.reverse_geocode_enabled),
      theme:
        legacyRow.theme === 'light' || legacyRow.theme === 'dark' || legacyRow.theme === 'system'
          ? legacyRow.theme
          : 'system',
    };
  }

  if (!data) return null;
  const row = data as UserSettingsRow;
  return {
    gpsEnabled: Boolean(row.gps_enabled),
    reverseGeocodeEnabled: Boolean(row.reverse_geocode_enabled),
    theme:
      row.theme === 'light' || row.theme === 'dark' || row.theme === 'system'
        ? row.theme
        : 'system',
    avatarTone:
      row.avatar_tone && VALID_AVATAR_TONES.includes(row.avatar_tone) ? row.avatar_tone : 'indigo',
  };
}

export async function upsertCloudSettings(userId: string, settings: AppSettings): Promise<boolean> {
  if (!supabase || (typeof navigator !== 'undefined' && !navigator.onLine)) return false;
  const { error } = await supabase.from('user_settings').upsert(
    {
      user_id: userId,
      gps_enabled: settings.gpsEnabled,
      reverse_geocode_enabled: settings.reverseGeocodeEnabled,
      theme: settings.theme,
      avatar_tone: settings.avatarTone ?? 'indigo',
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'user_id' }
  );
  if (error) {
    const { error: legacyErr } = await supabase.from('user_settings').upsert(
      {
        user_id: userId,
        gps_enabled: settings.gpsEnabled,
        reverse_geocode_enabled: settings.reverseGeocodeEnabled,
        theme: settings.theme,
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'user_id' }
    );
    return !legacyErr;
  }
  return true;
}

