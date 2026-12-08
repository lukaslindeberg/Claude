import { it } from 'vitest';
import { readdirSync, writeFileSync } from 'node:fs';
import { BgTracker } from '../src/core/bg';
import { CardDb } from '../src/core/cards/cardDb';
import { fixtureLines, FIXTURE_DIR } from './core/helpers';
import { bundledCompGuides } from '../src/core/stats/comps';
import { compTarget, shopHighlights, resolvePin, STANDING_PIN } from '../src/core/stats/compMatch';
it('shop', () => {
  const db = CardDb.bundled();
  const comps = bundledCompGuides().comps;
  const out: string[] = [];
  for (const f of readdirSync(FIXTURE_DIR).filter((x) => x.endsWith('.gz'))) {
    const t = new BgTracker({ now: () => 1_700_000_000_000 });
    let n = 0;
    let recruitStates = 0, withShop = 0, withTrinketOpts = 0, highlights = 0;
    const seen = new Set<string>();
    for (const line of fixtureLines(f)) {
      t.feedLine(line);
      // sample only occasionally
      if (++n % 300) continue;
      const s = t.getState();
      if (!s.active || s.phase !== 'recruit') continue;
      recruitStates++;
      if (s.shop.length) withShop++;
      if (s.trinketOptions?.length) withTrinketOpts++;
      // pin every comp in turn: does any shop minion get highlighted?
      for (const c of comps) {
        const pin = resolvePin({ [STANDING_PIN]: c.id }, s.gameId, comps, (s as any).tribes ?? []);
        const tgt = compTarget([], comps, { pinnedId: pin.id, normalize: (id) => db.normalOf(id) });
        const h = shopHighlights(s.shop, tgt.target?.comp, { phase: s.trinketOptions?.length ? 'idle' : s.phase, normalize: (id) => db.normalOf(id) });
        if (h.length) { highlights++; seen.add(c.id); }
      }
    }
    out.push(`${f}: recruit ${recruitStates} shop ${withShop} trinketOpts ${withTrinketOpts} highlights ${highlights} comps ${[...seen].length}`);
  }
  writeFileSync('/tmp/claude-0/s/065819009598/scratchpad/shop.txt', out.join('\n'));
}, 600000);
