import { describe, expect, it } from 'vitest';
import { HS_ZONES, PICK_CARD_WIDTH, SHOP_ROW, WIDGET_WIDTH, battleSimPlacement, bottomLeftMaxWidth, effectiveScale, heroPickCenters, heroPickCompsPlacement, overlaps, shopMarkerPoint, shopSlotCenters, trinketPickLayout, zoneRect, type Rect } from './layout';

const SIZES: [number, number][] = [
  [1920, 1080],
  [2560, 1440],
  [1920, 1200],
  [1440, 1080],
  [3440, 1440],
];
const SCALES = [0.8, 1, 1.2, 1.4];
/** Tallest the battle plaque gets at scale 1 (CSS px): odds, damage, unreliable line, actual result. */
const PLAQUE_HEIGHT = 150;

function plaqueRect(view: 'combat' | 'last', W: number, H: number, s: number): Rect {
  const p = battleSimPlacement(view, { width: W, height: H }, s);
  const w = WIDGET_WIDTH.sim * p.scale;
  return { left: p.right - w, top: p.top, width: w, height: PLAQUE_HEIGHT * p.scale };
}

describe('battle plaque placement', () => {
  for (const [W, H] of SIZES) {
    for (const scale of SCALES) {
      const vp = { width: W, height: H };
      const s = effectiveScale(scale, vp);
      it(`${W}x${H} @${scale}: clear of the opponent's portrait (combat) and Bob's buttons (shop)`, () => {
        const combat = plaqueRect('combat', W, H, s);
        expect(overlaps(combat, zoneRect(HS_ZONES.oppHero, vp))).toBe(false);
        expect(combat.left).toBeGreaterThanOrEqual(0);
        const shop = plaqueRect('last', W, H, s);
        expect(overlaps(shop, zoneRect(HS_ZONES.bob, vp))).toBe(false);
        expect(shop.left).toBeGreaterThanOrEqual(0);
      });
    }
  }
});

describe('pick rows', () => {
  it('hero and trinket cards have room next to each other at scale 1 on 16:9', () => {
    const vp = { width: 1920, height: 1080 };
    const heroes = heroPickCenters(4, vp);
    expect(heroes[1] - heroes[0]).toBeGreaterThan(PICK_CARD_WIDTH.hero);
    const trinkets = trinketPickLayout(4, vp, 1);
    expect(trinkets.spacing).toBeGreaterThan(PICK_CARD_WIDTH.trinket);
  });

  it('trinket cards stay clear of the leaderboard panel', () => {
    for (const [W, H] of SIZES) {
      const vp = { width: W, height: H };
      const s = effectiveScale(1, vp);
      const { centers, spacing } = trinketPickLayout(4, vp, s);
      expect(centers[3] + spacing / 2).toBeLessThanOrEqual(W - WIDGET_WIDTH.oppPanel * s * 0.9);
    }
  });
});

describe('bottom-left widgets', () => {
  it('stay left of the hand', () => {
    for (const [W, H] of SIZES) {
      const vp = { width: W, height: H };
      const max = bottomLeftMaxWidth(vp);
      expect(10 + max).toBeLessThanOrEqual(zoneRect(HS_ZONES.hand, vp).left);
      expect(max).toBeGreaterThan(160);
    }
  });
});

describe('tavern row (shop highlights)', () => {
  it('slots are centred on the window, one spacing (proportional to the height) apart', () => {
    for (const [W, H] of SIZES) {
      const vp = { width: W, height: H };
      for (let n = 1; n <= 7; n++) {
        const xs = shopSlotCenters(n, vp);
        expect(xs).toHaveLength(n);
        expect((xs[0] + xs[n - 1]) / 2).toBeCloseTo(W / 2, 6);
        for (let i = 1; i < n; i++) expect(xs[i] - xs[i - 1]).toBeCloseTo(SHOP_ROW.spacing * H, 6);
      }
    }
    expect(shopSlotCenters(0, { width: 1920, height: 1080 })).toEqual([]);
  });

  it('1080p: seven minions span the middle of the board, markers on the top edge, below Bob', () => {
    const vp = { width: 1920, height: 1080 };
    const xs = shopSlotCenters(7, vp);
    expect(Math.round(xs[0])).toBe(545);
    expect(Math.round(xs[6])).toBe(1375);
    const p = shopMarkerPoint(0, 7, vp);
    expect(p.x).toBe(xs[0]);
    expect(Math.round(p.y)).toBe(286);
    // Below Bob's portrait, above the middle of the screen.
    expect(p.y).toBeGreaterThan(0.2 * 1080);
    expect(p.y).toBeLessThan(0.5 * 1080);
  });

  it('scale with the window: 1440p is 1080p × 4/3', () => {
    const a = shopSlotCenters(5, { width: 1920, height: 1080 });
    const b = shopSlotCenters(5, { width: 2560, height: 1440 });
    a.forEach((x, i) => expect(b[i]).toBeCloseTo((x * 4) / 3, 6));
  });
});

describe('comps at hero pick', () => {
  it('fit left of the first hero stat card on 16:9 and 16:10', () => {
    for (const [W, H] of [
      [1920, 1080],
      [2560, 1440],
      [1920, 1200],
      [3440, 1440],
    ]) {
      const vp = { width: W, height: H };
      const s = effectiveScale(1, vp);
      const p = heroPickCompsPlacement(4, vp, s);
      const cardLeft = heroPickCenters(4, vp)[0] - (PICK_CARD_WIDTH.hero * s) / 2;
      expect(p.left + p.maxWidth).toBeLessThanOrEqual(cardLeft);
      // The plaque (220 px at scale 1) fits, on 16:10 shrunk a little (FloatingWidget goes down to 85 %).
      expect(p.maxWidth).toBeGreaterThanOrEqual(220 * s * (W / H < 1.7 ? 0.85 : 1));
      expect(p.top).toBeGreaterThan(0.05 * H);
    }
  });
});
