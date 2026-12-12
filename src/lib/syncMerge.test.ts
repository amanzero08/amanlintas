import { describe, expect, it } from 'vitest';
import type { Idea } from '../types/idea';
import { mergeLocalAndCloudForSync } from './syncMerge';

function makeIdea(
  id: string,
  parentId: string | null = null,
  overrides: Partial<Idea> = {}
): Idea {
  const iso = '2026-01-01T10:00:00.000Z';
  return {
    id,
    parentId,
    content: `Konten ${id}`,
    source: 'text',
    capturedAt: iso,
    createdAt: iso,
    lat: null,
    lng: null,
    accuracyM: null,
    placeLabel: null,
    ...overrides,
  };
}

describe('mergeLocalAndCloudForSync', () => {
  it('uploads local ideas that do not exist in the cloud yet', () => {
    const local = makeIdea('local-1');
    const result = mergeLocalAndCloudForSync({
      local: [local],
      cloud: [],
      cloudDeletedAt: {},
      dirtyIds: new Set(['local-1']),
      pendingDeleteIds: new Set(),
    });

    expect(result.merged.map((idea) => idea.id)).toEqual(['local-1']);
    expect(result.toUpload.map((idea) => idea.id)).toEqual(['local-1']);
  });

  it('lets a newer local edit win over the cloud copy', () => {
    const local = makeIdea('same', null, { updatedAt: '2026-01-01T11:00:00.000Z' });
    const cloud = makeIdea('same', null, { updatedAt: '2026-01-01T10:30:00.000Z' });

    const result = mergeLocalAndCloudForSync({
      local: [local],
      cloud: [cloud],
      cloudDeletedAt: {},
      dirtyIds: new Set(),
      pendingDeleteIds: new Set(),
    });

    expect(result.merged[0].updatedAt).toBe('2026-01-01T11:00:00.000Z');
    expect(result.toUpload.map((idea) => idea.id)).toEqual(['same']);
  });

  it('keeps tombstones from resurrecting and removes pending local deletes', () => {
    const deleted = makeIdea('deleted');
    const pending = makeIdea('pending');

    const result = mergeLocalAndCloudForSync({
      local: [deleted, pending],
      cloud: [deleted, pending],
      cloudDeletedAt: { deleted: '2026-01-01T12:00:00.000Z' },
      dirtyIds: new Set(),
      pendingDeleteIds: new Set(['pending']),
    });

    expect(result.merged).toEqual([]);
    expect(result.toUpload).toEqual([]);
  });

  it('promotes an orphaned branch to root when its parent is tombstoned', () => {
    const child = makeIdea('child', 'deleted-parent');
    const result = mergeLocalAndCloudForSync({
      local: [child],
      cloud: [],
      cloudDeletedAt: { 'deleted-parent': '2026-01-01T12:00:00.000Z' },
      dirtyIds: new Set(),
      pendingDeleteIds: new Set(),
    });

    expect(result.merged).toHaveLength(1);
    expect(result.merged[0]).toMatchObject({ id: 'child', parentId: null });
    expect(result.toUpload.map((idea) => idea.id)).toEqual(['child']);
  });

  it('breaks cycles in locally imported parent links', () => {
    const a = makeIdea('a', 'b');
    const b = makeIdea('b', 'a');

    const result = mergeLocalAndCloudForSync({
      local: [a, b],
      cloud: [],
      cloudDeletedAt: {},
      dirtyIds: new Set(),
      pendingDeleteIds: new Set(),
    });

    const byId = new Map(result.merged.map((idea) => [idea.id, idea]));
    expect(byId.get('a')?.parentId).toBeNull();
    expect(byId.get('b')?.parentId).toBe('a');
  });
});
