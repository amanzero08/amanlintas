import type { Idea, IdeaSource } from '../types/idea';

export function formatCapturedTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDate = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfDate) / (1000 * 60 * 60 * 24));

  const timeStr = date.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });

  if (diffDays === 0) {
    return `Hari ini, ${timeStr}`;
  }
  if (diffDays === 1) {
    return `Kemarin, ${timeStr}`;
  }

  const dateStr = date.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: date.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
  return `${dateStr}, ${timeStr}`;
}

export function formatFullDateTime(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

export function getAncestors(ideas: Idea[], ideaId: string): Idea[] {
  const byId = new Map(ideas.map((item) => [item.id, item]));
  const chain: Idea[] = [];
  let current = byId.get(ideaId);
  const visited = new Set<string>();

  while (current?.parentId && !visited.has(current.parentId)) {
    visited.add(current.parentId);
    const parent = byId.get(current.parentId);
    if (!parent) break;
    chain.unshift(parent);
    current = parent;
  }

  return chain;
}

export function getDirectChildren(ideas: Idea[], parentId: string): Idea[] {
  return ideas
    .filter((item) => item.parentId === parentId)
    .sort((a, b) => new Date(a.capturedAt).getTime() - new Date(b.capturedAt).getTime());
}

export function countAllDescendants(ideas: Idea[], rootId: string): number {
  const childrenMap = new Map<string, string[]>();
  for (const idea of ideas) {
    if (idea.parentId) {
      const list = childrenMap.get(idea.parentId) ?? [];
      list.push(idea.id);
      childrenMap.set(idea.parentId, list);
    }
  }

  let count = 0;
  const stack = [...(childrenMap.get(rootId) ?? [])];
  const visited = new Set<string>([rootId]);

  while (stack.length > 0) {
    const nextId = stack.pop()!;
    if (visited.has(nextId)) continue;
    visited.add(nextId);
    count++;
    const nested = childrenMap.get(nextId);
    if (nested) {
      stack.push(...nested);
    }
  }

  return count;
}

export interface FlattenedBranch {
  depth: number;
  content: string;
  source: IdeaSource;
}

export function flattenDescendantsForSummary(ideas: Idea[], rootId: string): FlattenedBranch[] {
  const result: FlattenedBranch[] = [];
  const visited = new Set<string>([rootId]);

  function walk(parentId: string, depth: number) {
    const children = getDirectChildren(ideas, parentId);
    for (const child of children) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.push({
        depth,
        content: child.content,
        source: child.source,
      });
      walk(child.id, depth + 1);
    }
  }

  walk(rootId, 1);
  return result;
}

export function formatCoords(lat: number, lng: number): string {
  return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
}

export function formatShortPlace(
  placeLabel: string | null,
  lat: number | null,
  lng: number | null
): string | null {
  if (placeLabel && placeLabel.trim()) {
    const parts = placeLabel
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    const last = parts[parts.length - 1] ?? placeLabel.trim();
    return last
      .replace(/^Daerah Khusus Ibukota Jakarta$/i, 'Jakarta')
      .replace(/^Kota\s+/i, '');
  }
  if (lat !== null && lng !== null) {
    return 'Lokasi tercatat';
  }
  return null;
}

export function extractIdeaTitle(content: string, maxChars = 54): string {
  const firstLine = content
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find(Boolean) ?? '';

  if (!firstLine) return 'Catatan tanpa teks';

  // Prefer stopping at first sentence boundary if it's reasonably short
  const sentenceMatch = firstLine.match(/^(.+?[.!?])(?:\s|$)/);
  const base = sentenceMatch && sentenceMatch[1].length <= maxChars + 10 ? sentenceMatch[1] : firstLine;

  if (base.length <= maxChars) return base;

  const sliced = base.slice(0, maxChars);
  const lastSpace = sliced.lastIndexOf(' ');
  const clean = lastSpace > 18 ? sliced.slice(0, lastSpace) : sliced;
  return `${clean.replace(/[.,;:!?-]+$/, '')}…`;
}

export function getIdeaActivityInfo(
  ideas: Idea[],
  ideaId: string
): { lastActivityMs: number; lastActivityIso: string; wasEdited: boolean } {
  const byId = new Map(ideas.map((item) => [item.id, item]));
  const target = byId.get(ideaId);
  if (!target) {
    return { lastActivityMs: 0, lastActivityIso: '', wasEdited: false };
  }

  const capturedMs = Date.parse(target.capturedAt) || 0;
  let maxMs = capturedMs;
  let maxIso = target.capturedAt;

  const targetUpdatedMs = target.updatedAt ? Date.parse(target.updatedAt) : 0;
  if (targetUpdatedMs > maxMs) {
    maxMs = targetUpdatedMs;
    maxIso = target.updatedAt!;
  }

  const childrenMap = new Map<string, Idea[]>();
  for (const item of ideas) {
    if (item.parentId) {
      const list = childrenMap.get(item.parentId) ?? [];
      list.push(item);
      childrenMap.set(item.parentId, list);
    }
  }

  const stack = [...(childrenMap.get(ideaId) ?? [])];
  const visited = new Set<string>([ideaId]);

  while (stack.length > 0) {
    const node = stack.pop()!;
    if (visited.has(node.id)) continue;
    visited.add(node.id);

    for (const candidateIso of [node.capturedAt, node.updatedAt]) {
      if (!candidateIso) continue;
      const ms = Date.parse(candidateIso);
      if (ms > maxMs) {
        maxMs = ms;
        maxIso = candidateIso;
      }
    }

    const nested = childrenMap.get(node.id);
    if (nested) {
      stack.push(...nested);
    }
  }

  // Require > 15s gap so background GPS enrichment right after creation does not mark a brand-new idea as edited
  const wasEdited = maxMs - capturedMs > 15_000;
  return { lastActivityMs: maxMs, lastActivityIso: maxIso, wasEdited };
}

export interface SanitizedParentLinks {
  ideas: Idea[];
  changed: boolean;
  /** Ide yang induknya dilepas (diangkat menjadi akar) karena tidak valid. */
  reparentedIds: string[];
}

/**
 * Pastikan setiap `parentId` menunjuk ide yang benar-benar ada, bukan dirinya
 * sendiri, bukan ide yang sedang dihapus, dan tidak membentuk siklus.
 *
 * Ide yang kehilangan induk diangkat menjadi akar — bukan disembunyikan — agar
 * tetap muncul di Jelajah. Ini penting saat sinkronisasi: perangkat lain bisa
 * saja sudah menghapus induknya (tombstone) sementara cabang baru masih lokal.
 */
export function sanitizeIdeaParentLinks(
  ideas: Idea[],
  disallowedParentIds: ReadonlySet<string> = new Set()
): SanitizedParentLinks {
  const byId = new Set<string>();
  for (const idea of ideas) {
    byId.add(idea.id);
  }

  const parentOf = new Map<string, string | null>();
  const reparented = new Set<string>();

  for (const idea of ideas) {
    const parentId = idea.parentId;
    if (!parentId) {
      parentOf.set(idea.id, null);
      continue;
    }
    if (parentId === idea.id || !byId.has(parentId) || disallowedParentIds.has(parentId)) {
      parentOf.set(idea.id, null);
      reparented.add(idea.id);
      continue;
    }
    parentOf.set(idea.id, parentId);
  }

  // Putus siklus dan rantai yang terlalu dalam. `safe` bertindak sebagai cache
  // agar setiap rantai hanya ditelusuri sekali.
  const safe = new Set<string>();
  for (const idea of ideas) {
    if (safe.has(idea.id)) continue;

    const path: string[] = [];
    const indexInPath = new Map<string, number>();
    let cursor: string | null = idea.id;

    while (cursor && !safe.has(cursor)) {
      const seenAt = indexInPath.get(cursor);
      if (seenAt !== undefined) {
        // Siklus: lepaskan simpul tempat siklus kembali bertemu.
        parentOf.set(cursor, null);
        reparented.add(cursor);
        break;
      }
      if (path.length >= 1000) {
        parentOf.set(cursor, null);
        reparented.add(cursor);
        break;
      }
      indexInPath.set(cursor, path.length);
      path.push(cursor);
      cursor = parentOf.get(cursor) ?? null;
    }

    for (const nodeId of path) {
      safe.add(nodeId);
    }
  }

  if (reparented.size === 0) {
    return { ideas, changed: false, reparentedIds: [] };
  }

  return {
    ideas: ideas.map((idea) =>
      reparented.has(idea.id) && idea.parentId !== null
        ? { ...idea, parentId: null }
        : idea
    ),
    changed: true,
    reparentedIds: Array.from(reparented),
  };
}

export interface DescendantEntry {
  idea: Idea;
  depth: number;
}

/**
 * Semua turunan (bukan hanya anak langsung) dalam urutan DFS, lengkap dengan
 * kedalamannya. Dipakai untuk menampilkan pohon pemikiran multi-level.
 */
export function flattenDescendantTree(ideas: Idea[], rootId: string): DescendantEntry[] {
  const result: DescendantEntry[] = [];
  const visited = new Set<string>([rootId]);

  const walk = (parentId: string, depth: number) => {
    for (const child of getDirectChildren(ideas, parentId)) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      result.push({ idea: child, depth });
      walk(child.id, depth + 1);
    }
  };

  walk(rootId, 1);
  return result;
}
