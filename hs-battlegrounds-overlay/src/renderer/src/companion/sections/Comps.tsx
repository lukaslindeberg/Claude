import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import type { CompGuide, CompGuidesBundle, Tribe } from '@shared/types';
import { useApp } from '../../store/appStore';
import { HeroTierBadge, TribeEmblem } from '../../components/Bits';
import { MinionToken } from '../../components/MinionToken';
import { PinIcon } from '../../components/Icons';
import { num, pct } from '../../lib/format';
import { resolvePin, STANDING_PIN } from '@core/stats/compMatch';
import { tribeLabel } from '../../lib/tribes';
import { useLobbyTribes } from '../../lib/synergy';
import { Card, Empty, SectionHeader, Segmented } from '../ui';
import { TribeFilter } from '../TribeFilter';

const NO_PINS: Record<string, string> = {};

type SortKey = 'tier' | 'avg';

/**
 * Comp guides: the strong boards this patch with their key minions, a short tip and when
 * to commit (our HSReplay-based list, or Firestone's community guides once a patch has
 * rotated it out), ranked by power level or by average placement.
 */
export function Comps() {
  const bridge = useApp((s) => s.bridge);
  const communityOn = useApp((s) => s.settings.communityStats);
  const live = useLobbyTribes();
  const [bundle, setBundle] = useState<CompGuidesBundle | undefined | null>(null);
  const [tribes, setTribes] = useState<Tribe[]>(() => live.tribes);
  const [sort, setSort] = useState<SortKey>('tier');
  // Pin a comp: during a game for that game, otherwise for every game where its tribe is in the lobby.
  const gameId = useApp((s) => (s.game?.active && s.game.phase !== 'gameOver' && s.game.phase !== 'idle' ? s.game.gameId : undefined));
  const trackerOn = useApp((s) => s.settings.widgets.compTracker !== false);
  const pins = useApp((s) => s.settings.compPins ?? NO_PINS);
  const setCompPin = useApp((s) => s.setCompPin);
  const pinKey = gameId ?? STANDING_PIN;
  const pinnedId = gameId ? resolvePin(pins, gameId, bundle?.comps ?? [], live.tribes).id : pins[STANDING_PIN];
  const pinFor = trackerOn ? (id: string) => setCompPin(pinKey, pinnedId === id ? null : id) : undefined;
  const pinHint = gameId
    ? 'Pin as your target for this game: the overlay tracks it and highlights its minions in the shop'
    : 'Pin as your comp: in every game where its tribe is in the lobby, the overlay tracks it and highlights its minions in the shop';

  useEffect(() => {
    let alive = true;
    setBundle(null);
    void bridge
      ?.getCompGuides?.()
      .then((b) => alive && setBundle(b))
      .catch(() => alive && setBundle(undefined));
    return () => {
      alive = false;
    };
  }, [bridge, communityOn]);

  const comps = useMemo(() => {
    const all = bundle?.comps ?? [];
    const shown = tribes.length ? all.filter((c) => !c.tribe || tribes.includes(c.tribe)) : all;
    if (sort === 'avg') return [...shown].sort((a, b) => (a.avgPlacement ?? 9) - (b.avgPlacement ?? 9));
    return shown;
  }, [bundle, tribes, sort]);

  return (
    <div className="tl-section">
      <SectionHeader
        title="Comps"
        subtitle="The strong boards this patch: key minions, how to play them and when to commit."
        actions={
          <Segmented<SortKey>
            value={sort}
            onChange={setSort}
            options={[
              { value: 'tier', label: 'By tier' },
              { value: 'avg', label: 'By placement' },
            ]}
          />
        }
      />
      <TribeFilter value={tribes} onChange={setTribes} />
      {trackerOn ? (
        <p className="tl-muted tl-small tl-comps__pinhint">
          {gameId
            ? 'Pin a comp to make it your target for this game: the overlay tracks it and marks its minions in Bob\'s shop.'
            : 'Pin a comp to aim for it: in every game where its tribe is in the lobby, the overlay tracks it and marks its minions in Bob\'s shop. Without a pin it follows the comp your board is heading to.'}
        </p>
      ) : null}
      {bundle === null ? (
        <Empty title="Loading comps…" />
      ) : !bundle?.comps.length ? (
        <Empty title="No comp guides available" />
      ) : !comps.length ? (
        <Empty title="No comps for these tribes" />
      ) : (
        <div className="tl-comps">
          {comps.map((c) => (
            <CompCard key={c.id} comp={c} pinned={pinnedId === c.id} pinHint={pinHint} onPin={pinFor ? () => pinFor(c.id) : undefined} />
          ))}
        </div>
      )}
      {bundle?.comps.length ? (
        <p className="tl-muted tl-small tl-comps__credit">
          {bundle.source === 'Firestone community comp guides'
            ? 'Comps, tiers and tips: Firestone community (tip authors named on each comp). Placement: Firestone comp statistics, last patch, all ranks. Updated every patch.'
            : `Comp list: ${bundle.source}, notes in our own words. ${
                bundle.statsSource
                  ? 'Placement: Firestone comp statistics (last patch, all ranks) where a Firestone comp clearly matches.'
                  : communityOn
                    ? 'Placements unavailable right now.'
                    : 'Turn on community stats in Settings for placements.'
              }`}
        </p>
      ) : null}
    </div>
  );
}

function CompCard({ comp, pinned, pinHint, onPin }: { comp: CompGuide; pinned?: boolean; pinHint: string; onPin?: () => void }) {
  const db = useApp((s) => s.cardDb);
  const token = (cardId: string) => {
    const card = db.get(cardId);
    return { cardId, name: card?.name ?? cardId, attack: card?.attack ?? 0, health: card?.health ?? 0, tier: card?.tier, tribes: card?.tribes };
  };
  const core = comp.cards.filter((c) => c.role === 'core');
  const addons = comp.cards.filter((c) => c.role !== 'core');
  return (
    <Card className={clsx('tl-comp', pinned && 'is-pinned')}>
      <div className="tl-comp__head">
        <HeroTierBadge tier={comp.tier as 'S' | 'A' | 'B' | 'C' | 'D' | undefined} />
        <div className="tl-comp__title">
          <span className="tl-comp__name">
            {comp.tribe ? <TribeEmblem tribe={comp.tribe} size={18} title={tribeLabel(comp.tribe)} /> : null}
            {comp.name}
          </span>
          <span className="tl-muted tl-small">
            {comp.difficulty ? `${comp.difficulty} to play` : null}
            {comp.games ? ` · ${comp.games.toLocaleString()} games` : null}
          </span>
        </div>
        {comp.avgPlacement ? (
          <div className="tl-comp__stats">
            <b className={clsx('tl-comp__avg', comp.avgPlacement <= 3.5 ? 'is-good' : comp.avgPlacement >= 4.2 ? 'is-bad' : '')}>{num(comp.avgPlacement, 2)}</b>
            <span className="tl-muted tl-small">avg place{comp.top4Rate !== undefined ? ` · top 4 ${pct(comp.top4Rate * 100, 0)}` : ''}</span>
          </div>
        ) : null}
        {onPin ? (
          <button type="button" className={clsx('tl-btn tl-comp__pin', pinned && 'is-on')} onClick={onPin} title={pinned ? 'Unpin: the overlay goes back to the comp it detects' : pinHint}>
            <PinIcon size={13} />
            {pinned ? 'Pinned' : 'Pin'}
          </button>
        ) : null}
      </div>
      <div className="tl-comp__cards">
        {core.map((c) => (
          <MinionToken key={c.cardId} minion={token(c.cardId)} size="sm" showName className="tl-comp__unit" />
        ))}
      </div>
      {addons.length ? (
        <div className="tl-comp__cards is-addons">
          <span className="tl-comp__rowlabel">Add-ons</span>
          {addons.map((c) => (
            <MinionToken key={c.cardId} minion={token(c.cardId)} size="xs" showName className="tl-comp__unit" />
          ))}
        </div>
      ) : null}
      {comp.objective ? <p className="tl-comp__objective">{comp.objective}</p> : null}
      {comp.tip ? <p className="tl-comp__tip">{comp.tip}</p> : null}
      {comp.whenToCommit || comp.author || comp.enablers?.length ? (
        <div className="tl-comp__foot">
          {comp.whenToCommit ? (
            <span>
              <b>Commit when:</b> {comp.whenToCommit}
            </span>
          ) : (
            <span />
          )}
          {comp.enablers?.length ? (
            <span className="tl-muted tl-small">Usually starts with {comp.enablers.map((id) => db.name(id)).join(' or ')}</span>
          ) : comp.author ? (
            <span className="tl-muted tl-small">Tip by {comp.author}</span>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
