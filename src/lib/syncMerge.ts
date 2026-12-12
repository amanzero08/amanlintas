import type { Idea } from '../types/idea';
import { sanitizeIdeaParentLinks } from './ideaTree';

export interface MergeForSyncParams {
  local: Idea[];
  cloud: Idea[];
  /** id ide -> waktu soft-delete (tombstone) di cloud. */
  cloudDeletedAt: Record<string, string>;
  dirtyIds: Set<string>;
  pendingDeleteIds: Set<string>;
}

export interface MergeForSyncResult {
  /** Gabungan final yang disimpan lokal dan ditampilkan di UI. */
  merged: Idea[];
  /** Ide lokal yang perlu di-upsert ke cloud. */
  toUpload: Idea[];
}

function ideaTimestamp(idea: Idea): number {
  const raw = idea.updatedAt ?? idea.capturedAt;
  const parsed = Date.parse(raw);
  return Number.isFinite(parsed) ? parsed : 0;
}

/**
 * Last-write-wins per ide berdasarkan updatedAt:
 * - Tombstone cloud menang: ide yang sudah dihapus tidak muncul lagi.
 * - Edit lokal yang lebih baru menang dan dijadwalkan upload.
 * - Ide cloud yang lebih baru diunduh.
 * - Ide yang sedang menunggu dihapus tidak dimunculkan kembali.
 */
export function mergeLocalAndCloudForSync({
  local,
  cloud,
  cloudDeletedAt,
  dirtyIds,
  pendingDeleteIds,
}: MergeForSyncParams): MergeForSyncResult {
  const cloudById = new Map(cloud.map((idea) => [idea.id, idea]));
  const localById = new Map(local.map((idea) => [idea.id, idea]));
  const merged = new Map<string, Idea>();
  const toUpload: Idea[] = [];

  for (const localIdea of local) {
    if (pendingDeleteIds.has(localIdea.id)) {
      continue;
    }

    if (cloudDeletedAt[localIdea.id]) {
      continue;
    }

    const cloudIdea = cloudById.get(localIdea.id);
    if (!cloudIdea) {
      merged.set(localIdea.id, localIdea);
      toUpload.push(localIdea);
      continue;
    }

    const localTime = ideaTimestamp(localIdea);
    const cloudTime = ideaTimestamp(cloudIdea);
    const localWins =
      localTime > cloudTime || (localTime === cloudTime && dirtyIds.has(localIdea.id));

    const winner = localWins ? localIdea : cloudIdea;
    merged.set(winner.id, winner);
    if (localWins) {
      toUpload.push(localIdea);
    }
  }

  for (const cloudIdea of cloud) {
    if (merged.has(cloudIdea.id)) continue;
    if (localById.has(cloudIdea.id)) continue;
    if (pendingDeleteIds.has(cloudIdea.id)) continue;
    if (cloudDeletedAt[cloudIdea.id]) continue;
    merged.set(cloudIdea.id, cloudIdea);
  }

  const mergedList = Array.from(merged.values()).sort(
    (a, b) => new Date(b.capturedAt).getTime() - new Date(a.capturedAt).getTime()
  );

  // Induk bisa saja sudah berupa tombstone di cloud sementara cabangnya masih
  // lokal. Angkat cabang yatim menjadi akar agar tidak hilang dari UI, lalu
  // masukkan ke antrian upload supaya perbaikan ikut tersinkron.
  const disallowedParentIds = new Set<string>([
    ...pendingDeleteIds,
    ...Object.keys(cloudDeletedAt),
  ]);
  const sanitized = sanitizeIdeaParentLinks(mergedList, disallowedParentIds);

  if (sanitized.changed) {
    const uploadIds = new Set(toUpload.map((idea) => idea.id));
    const sanitizedById = new Map(sanitized.ideas.map((idea) => [idea.id, idea]));
    for (const id of sanitized.reparentedIds) {
      const idea = sanitizedById.get(id);
      if (idea && !uploadIds.has(id)) {
        toUpload.push(idea);
        uploadIds.add(id);
      }
    }
  }

  return { merged: sanitized.ideas, toUpload };
}
