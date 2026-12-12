import { describe, expect, it } from 'vitest';
import type { Idea } from '../types/idea';
import {
  countAllDescendants,
  extractIdeaTitle,
  flattenDescendantTree,
  flattenDescendantsForSummary,
  formatShortPlace,
  getAncestors,
  getDirectChildren,
  getIdeaActivityInfo,
  sanitizeIdeaParentLinks,
} from './ideaTree';

function makeIdea(overrides: Partial<Idea> & { id: string }): Idea {
  return {
    parentId: null,
    content: `Ide ${overrides.id}`,
    source: 'text',
    capturedAt: '2026-01-01T10:00:00.000Z',
    createdAt: '2026-01-01T10:00:00.000Z',
    lat: null,
    lng: null,
    accuracyM: null,
    placeLabel: null,
    ...overrides,
  };
}

describe('ideaTree', () => {
  const root = makeIdea({ id: 'root', capturedAt: '2026-01-01T10:00:00.000Z' });
  const childA = makeIdea({
    id: 'child-a',
    parentId: 'root',
    capturedAt: '2026-01-01T10:05:00.000Z',
  });
  const childB = makeIdea({
    id: 'child-b',
    parentId: 'root',
    capturedAt: '2026-01-01T10:10:00.000Z',
    source: 'voice',
  });
  const grandB1 = makeIdea({
    id: 'grand-b1',
    parentId: 'child-b',
    capturedAt: '2026-01-01T10:15:00.000Z',
  });
  const greatGrand = makeIdea({
    id: 'great-grand',
    parentId: 'grand-b1',
    capturedAt: '2026-01-01T10:20:00.000Z',
  });

  const tree = [childB, greatGrand, root, grandB1, childA];

  it('builds ancestor chain from root to immediate parent', () => {
    expect(getAncestors(tree, 'root')).toEqual([]);
    expect(getAncestors(tree, 'great-grand').map((i) => i.id)).toEqual([
      'root',
      'child-b',
      'grand-b1',
    ]);
  });

  it('guards against cycles in getAncestors', () => {
    const cyclic = [
      makeIdea({ id: 'a', parentId: 'b' }),
      makeIdea({ id: 'b', parentId: 'a' }),
    ];
    expect(getAncestors(cyclic, 'a').length).toBeLessThanOrEqual(2);
  });

  it('returns direct children sorted chronologically by capturedAt', () => {
    expect(getDirectChildren(tree, 'root').map((i) => i.id)).toEqual(['child-a', 'child-b']);
  });

  it('counts all multi-level descendants', () => {
    expect(countAllDescendants(tree, 'root')).toBe(4);
    expect(countAllDescendants(tree, 'child-b')).toBe(2);
    expect(countAllDescendants(tree, 'child-a')).toBe(0);
  });

  it('flattens all descendant levels in DFS order with depth', () => {
    const flat = flattenDescendantTree(tree, 'root');
    expect(flat.map((e) => ({ id: e.idea.id, depth: e.depth }))).toEqual([
      { id: 'child-a', depth: 1 },
      { id: 'child-b', depth: 1 },
      { id: 'grand-b1', depth: 2 },
      { id: 'great-grand', depth: 3 },
    ]);

    const summaryBranches = flattenDescendantsForSummary(tree, 'root');
    expect(summaryBranches).toHaveLength(4);
    expect(summaryBranches[2]).toMatchObject({ depth: 2, content: 'Ide grand-b1' });
  });

  it('extracts concise titles from first line or sentence', () => {
    expect(extractIdeaTitle('')).toBe('Catatan tanpa teks');
    expect(extractIdeaTitle('Ide singkat. Kalimat kedua.')).toBe('Ide singkat.');
    const longText = 'Aplikasi catatan suara offline yang sangat cepat dan ringan untuk dipakai saat berjalan kaki di kota';
    const title = extractIdeaTitle(longText, 40);
    expect(title.endsWith('…')).toBe(true);
    expect(title.length).toBeLessThanOrEqual(41);
  });

  it('formats short place labels cleanly', () => {
    expect(formatShortPlace('Cipete Selatan, Daerah Khusus Ibukota Jakarta', -6.2, 106.8)).toBe(
      'Jakarta'
    );
    expect(formatShortPlace('Dukuh Atas, Kota Jakarta Pusat', -6.2, 106.8)).toBe('Jakarta Pusat');
    expect(formatShortPlace(null, -6.2, 106.8)).toBe('Lokasi tercatat');
    expect(formatShortPlace(null, null, null)).toBeNull();
  });

  it('detects real edits vs immediate background enrichment', () => {
    const fresh = makeIdea({
      id: 'fresh',
      capturedAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:00:05.000Z',
    });
    expect(getIdeaActivityInfo([fresh], 'fresh').wasEdited).toBe(false);

    const edited = makeIdea({
      id: 'edited',
      capturedAt: '2026-01-01T10:00:00.000Z',
      updatedAt: '2026-01-01T10:02:00.000Z',
    });
    expect(getIdeaActivityInfo([edited], 'edited').wasEdited).toBe(true);
  });

  it('sanitizes missing parents, self-references, disallowed parents, and cycles', () => {
    const orphan = makeIdea({ id: 'orphan', parentId: 'missing' });
    const selfRef = makeIdea({ id: 'self', parentId: 'self' });
    const disallowed = makeIdea({ id: 'disallowed-child', parentId: 'tombstone' });
    const cycleA = makeIdea({ id: 'cycle-a', parentId: 'cycle-b' });
    const cycleB = makeIdea({ id: 'cycle-b', parentId: 'cycle-a' });
    const valid = makeIdea({ id: 'valid-child', parentId: 'orphan' });

    const result = sanitizeIdeaParentLinks(
      [orphan, selfRef, disallowed, cycleA, cycleB, valid],
      new Set(['tombstone'])
    );

    expect(result.changed).toBe(true);
    expect(new Set(result.reparentedIds)).toEqual(
      new Set(['orphan', 'self', 'disallowed-child', 'cycle-a'])
    );

    const byId = new Map(result.ideas.map((idea) => [idea.id, idea]));
    expect(byId.get('orphan')?.parentId).toBeNull();
    expect(byId.get('self')?.parentId).toBeNull();
    expect(byId.get('disallowed-child')?.parentId).toBeNull();
    expect(byId.get('cycle-a')?.parentId).toBeNull();
    expect(byId.get('cycle-b')?.parentId).toBe('cycle-a');
    expect(byId.get('valid-child')?.parentId).toBe('orphan');
  });

  it('leaves a healthy tree untouched (same object references)', () => {
    const result = sanitizeIdeaParentLinks(tree);
    expect(result.changed).toBe(false);
    expect(result.reparentedIds).toEqual([]);
    expect(result.ideas).toBe(tree);
  });
});

