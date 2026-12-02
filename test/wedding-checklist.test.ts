import { describe, it, expect } from 'vitest';
import { GROUPS, ALL_IDS, KEY } from '../src/app/WeddingChecklist';

describe('public wedding checklist', () => {
  it('has unique, stable item ids under a versioned key', () => {
    expect(KEY).toBe('toastroll.checklist.v1');
    expect(new Set(ALL_IDS).size).toBe(ALL_IDS.length);
    expect(GROUPS.map(([id]) => id)).toEqual(['m12', 'm9', 'm6', 'm3', 'm1', 'week', 'day']);
    // Saved ticks are keyed by these ids: renaming one silently drops people's ticks.
    for (const id of ['budget', 'venue', 'seating', 'place-cards', 'eat']) expect(ALL_IDS).toContain(id);
  });
  it('links only to pages that exist', async () => {
    const { PAGES } = await import('../src/app/pages');
    for (const [, , items] of GROUPS) for (const [, , link] of items) if (link && link[0] !== '/new') expect(PAGES[link[0]], link[0]).toBeDefined();
  });
});
