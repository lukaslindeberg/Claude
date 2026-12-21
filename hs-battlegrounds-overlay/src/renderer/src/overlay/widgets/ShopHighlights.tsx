import clsx from 'clsx';
import { useViewport } from '../../hooks/useViewport';
import { StarIcon } from '../../components/Icons';
import { useCompGuides, useCompTarget, useShopHighlights } from '../../lib/compTracker';
import { shopMarkerPoint, shopSlotRect } from '../layout';

/**
 * Shop highlights: a glowing ring around, and a gold star on top of, each tavern minion that belongs to the target
 * comp (pinned, else detected): solid for core minions, lighter for add-ons. The markers
 * sit on the top edge of Bob's minions, whose slots are estimated from the number of
 * cards in the tavern row, tavern spells included (see SHOP_ROW in layout.ts). Recruit phase only; click-through.
 */
export function ShopHighlightsWidget() {
  const bundle = useCompGuides();
  const target = useCompTarget(bundle);
  const marks = useShopHighlights(target);
  const vp = useViewport();
  const comp = target.target?.comp;
  if (!marks.length || !comp) return null;
  return (
    <div className="tl-shopmarks" aria-hidden data-widget="shopHighlights">
      {marks.map((m) => {
        const p = shopMarkerPoint(m.slot, m.count, vp);
        const r = shopSlotRect(m.slot, m.count, vp);
        const role = m.role === 'core' ? 'is-core' : 'is-addon';
        return (
          <span key={m.entityId}>
            <span className={clsx('tl-shopring', role)} style={{ left: Math.round(r.x), top: Math.round(r.y), width: Math.round(r.w), height: Math.round(r.h) }} />
            <span className={clsx('tl-shopmark', role)} style={{ left: Math.round(p.x), top: Math.round(p.y) }} title={`${m.name}: ${m.role === 'core' ? 'core' : 'add-on'} of ${comp.name}`}>
              <StarIcon size={m.role === 'core' ? 17 : 13} />
            </span>
          </span>
        );
      })}
    </div>
  );
}
