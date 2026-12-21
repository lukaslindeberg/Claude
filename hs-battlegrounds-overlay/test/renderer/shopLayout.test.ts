import { describe, expect, it } from 'vitest';
import { shopMarkerPoint, shopSlotCenters, shopSlotRect } from '../../src/renderer/src/overlay/layout';

// A player's screenshot: 2000 × 1131 window, six minions in Bob's tavern.
const vp = { width: 2000, height: 1131 };
const MEASURED_X = [627, 775, 920, 1062, 1207, 1352];

describe('shop row', () => {
  it('puts each slot on the minion in the screenshot (within 15 px)', () => {
    shopSlotCenters(6, vp).forEach((x, i) => expect(Math.abs(x - MEASURED_X[i])).toBeLessThan(15));
  });
  it('centres the ring on the portrait and the star above the tier badge', () => {
    const r = shopSlotRect(2, 6, vp);
    expect(Math.abs(r.y - 396)).toBeLessThan(10);
    const p = shopMarkerPoint(2, 6, vp);
    expect(p.y).toBeLessThan(320); // tier badge spans ~318-358
    expect(p.y).toBeGreaterThan(280);
  });
  it('second screenshot (2000 × 1126): six minions + a tavern spell are seven slots', () => {
    const x7 = [560, 707, 852, 997, 1143, 1290, 1437];
    shopSlotCenters(7, { width: 2000, height: 1126 }).forEach((x, i) => expect(Math.abs(x - x7[i])).toBeLessThan(15));
  });
});
