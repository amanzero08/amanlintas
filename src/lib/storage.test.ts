import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Idea } from '../types/idea';
import {
  clearLocalAppData,
  DEFAULT_SETTINGS,
  deleteIdeaCascade,
  importIdeas,
  loadIdeas,
  loadSettings,
  replaceLocalIdeas,
  saveIdea,
  saveSettings,
  updateIdeaFields,
} from './storage';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

function makeIdea(id: string, parentId: string | null = null, minutesOffset = 0): Idea {
  const iso = new Date(Date.UTC(2026, 0, 1, 10, minutesOffset, 0)).toISOString();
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
  };
}

describe('storage (localStorage fallback in Node)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', createMemoryStorage());
  });

  it('defaults gpsEnabled to false in DEFAULT_SETTINGS and loadSettings', () => {
    expect(DEFAULT_SETTINGS.gpsEnabled).toBe(false);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('saves, loads, updates, and cascade-deletes ideas', async () => {
    const root = makeIdea('r1', null, 1);
    const child = makeIdea('c1', 'r1', 2);
    const grand = makeIdea('g1', 'c1', 3);
    const other = makeIdea('r2', null, 4);

    await saveIdea(root);
    await saveIdea(child);
    await saveIdea(grand);
    await saveIdea(other);

    const loaded = await loadIdeas();
    expect(loaded.map((i) => i.id)).toEqual(['r2', 'g1', 'c1', 'r1']);

    const patched = await updateIdeaFields('c1', { content: 'Diubah' });
    expect(patched?.content).toBe('Diubah');

    const deletedIds = await deleteIdeaCascade('r1');
    expect(new Set(deletedIds)).toEqual(new Set(['r1', 'c1', 'g1']));

    const remaining = await loadIdeas();
    expect(remaining.map((i) => i.id)).toEqual(['r2']);
  });

  it('imports valid ideas and ignores malformed entries', async () => {
    const count = await importIdeas([
      makeIdea('ok-1'),
      { id: 'bad-no-content' },
      null,
      'invalid',
    ]);
    expect(count).toBe(1);
    const loaded = await loadIdeas();
    expect(loaded.map((i) => i.id)).toEqual(['ok-1']);
  });

  it('promotes imported ideas with missing parents to root', async () => {
    const count = await importIdeas([
      makeIdea('orphan', 'missing-parent', 1),
      makeIdea('self', 'self', 2),
    ]);
    expect(count).toBe(2);

    const loaded = await loadIdeas();
    const byId = new Map(loaded.map((idea) => [idea.id, idea]));
    expect(byId.get('orphan')?.parentId).toBeNull();
    expect(byId.get('self')?.parentId).toBeNull();
  });

  it('preserves unlisted ideas during replaceLocalIdeas unless in removeIds', async () => {
    await saveIdea(makeIdea('local-only', null, 1));
    await saveIdea(makeIdea('to-remove', null, 2));

    const preserved = await replaceLocalIdeas([makeIdea('cloud-1', null, 3)], {
      preserveUnlisted: true,
      removeIds: ['to-remove'],
    });

    expect(preserved.map((i) => i.id)).toEqual(['local-only']);
    const all = await loadIdeas();
    expect(new Set(all.map((i) => i.id))).toEqual(new Set(['cloud-1', 'local-only']));
  });

  it('clears all local app data including settings and ideas', async () => {
    await saveIdea(makeIdea('x1'));
    saveSettings({ ...DEFAULT_SETTINGS, gpsEnabled: true, theme: 'dark' });
    expect(loadSettings().gpsEnabled).toBe(true);

    await clearLocalAppData();
    expect(await loadIdeas()).toEqual([]);
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });
});

