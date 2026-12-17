import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CardDb } from '../../src/core/cards/cardDb';
import { CardDataService, incompleteCardData } from '../../src/main/cardData';

const bundled = CardDb.bundled();
const newer = (cards = bundled.data.cards) => ({ ...bundled.data, build: bundled.build + 1, cards });

describe('card data completeness', () => {
  it('accepts a newer build that keeps its cards', () => {
    expect(incompleteCardData(newer(), bundled.data)).toBeUndefined();
    // A patch rotating some pool minions out is fine.
    let rotated = 0;
    const cards = bundled.data.cards.map((c) => (c.pool && c.type === 'MINION' && rotated++ % 6 === 0 ? { ...c, pool: false } : c));
    expect(incompleteCardData(newer(cards), bundled.data)).toBeUndefined();
  });

  it('refuses a file that lost most of its cards or pool minions (hsdata 37.2.2)', () => {
    expect(incompleteCardData(newer(bundled.data.cards.filter((_, i) => i % 2 === 0)), bundled.data)).toMatch(/cards/);
    let kept = 0;
    const cards = bundled.data.cards.map((c) => (c.pool && c.type === 'MINION' && kept++ % 3 !== 0 ? { ...c, pool: false } : c));
    expect(incompleteCardData(newer(cards), bundled.data)).toMatch(/pool minions/);
  });

  it('ignores an incomplete copy saved by an earlier version', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tl-cards-'));
    writeFileSync(join(dir, 'bg-cards.json'), JSON.stringify(newer(bundled.data.cards.filter((_, i) => i % 3 === 0))));
    const updates: number[] = [];
    const svc = new CardDataService({ cacheDir: dir, bundled, onUpdate: (db) => updates.push(db.build) });
    await svc.loadCached();
    expect(svc.current.build).toBe(bundled.build);
    expect(updates).toEqual([]);
  });
});
