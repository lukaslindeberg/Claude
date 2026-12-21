import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BgEvent, BgGameState } from '../../src/shared/types';
import { GameFeed, Throttle, type TrackerLike } from '../../src/main/gameFeed';

describe('Throttle', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('fires at most once per interval with a trailing call, immediately on demand', () => {
    const fn = vi.fn();
    const t = new Throttle(fn, 125, () => Date.now());
    t.request();
    expect(fn).toHaveBeenCalledTimes(1);
    t.request();
    t.request();
    expect(fn).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(130);
    expect(fn).toHaveBeenCalledTimes(2);
    t.request(true);
    expect(fn).toHaveBeenCalledTimes(3);
  });
});

class FakeTracker implements TrackerLike {
  version = 0;
  private events: BgEvent[] = [];
  queue(e: BgEvent) {
    this.events.push(e);
  }
  feedLines(lines: string[]): BgEvent[] {
    this.version += lines.length;
    const e = this.events;
    this.events = [];
    return e;
  }
  getState(): BgGameState {
    return { gameId: 'x', phase: 'recruit', turn: this.version, players: [], active: true } as unknown as BgGameState;
  }
  resets: unknown[] = [];
  pendingOnFlush: BgEvent[] = [];
  reset(opts?: { keepUnfinishedGame?: boolean }): void {
    this.resets.push(opts);
    this.version++;
  }
  flush(): BgEvent[] {
    const e = this.pendingOnFlush;
    this.pendingOnFlush = [];
    return e;
  }
  expireOnTick = false;
  tick(): boolean {
    if (!this.expireOnTick) return false;
    this.expireOnTick = false;
    this.version++;
    return true;
  }
}

describe('GameFeed', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('throttles state but publishes immediately with events', () => {
    const tracker = new FakeTracker();
    const states: number[] = [];
    const events: BgEvent[][] = [];
    const feed = new GameFeed({
      label: 'test',
      tracker,
      onState: (s) => states.push(s.turn),
      onEvents: (e) => events.push(e),
      logTransitions: false,
    });
    feed.feed(['a']);
    feed.feed(['b']);
    feed.feed(['c']);
    expect(states).toEqual([1]);
    vi.advanceTimersByTime(200);
    expect(states).toEqual([1, 3]);
    feed.feed(['d']);
    tracker.queue({ type: 'turnStart', turn: 2 });
    feed.feed(['e']);
    expect(states).toEqual([1, 3, 5]);
    expect(events).toEqual([[{ type: 'turnStart', turn: 2 }]]);
    vi.advanceTimersByTime(500);
    expect(states).toEqual([1, 3, 5]); // nothing new
    feed.dispose();
  });

  it('restartLog finishes a pending game and keeps one in progress for a reconnect', () => {
    const tracker = new FakeTracker();
    const events: BgEvent[][] = [];
    const states: number[] = [];
    const feed = new GameFeed({
      label: 'test',
      tracker,
      onState: (s) => states.push(s.turn),
      onEvents: (e) => events.push(e),
      logTransitions: false,
    });
    const end = { type: 'gameEnd', record: { id: 'g1' } } as unknown as BgEvent;
    tracker.pendingOnFlush = [end];
    expect(feed.restartLog()).toEqual([end]);
    expect(events).toEqual([[end]]);
    expect(tracker.resets).toEqual([{ keepUnfinishedGame: true }]);
    expect(states).toHaveLength(1); // published right away
    feed.dispose();
  });

  it('tick publishes state that changed with time while the log is silent', () => {
    const tracker = new FakeTracker();
    const states: number[] = [];
    const feed = new GameFeed({ label: 'test', tracker, onState: (s) => states.push(s.turn), onEvents: () => undefined, logTransitions: false });
    feed.feed(['a']);
    expect(states).toEqual([1]);
    vi.advanceTimersByTime(1000);
    feed.tick();
    vi.advanceTimersByTime(200);
    expect(states).toEqual([1]); // nothing changed
    tracker.expireOnTick = true;
    feed.tick();
    vi.advanceTimersByTime(200);
    expect(states).toEqual([1, 2]);
    feed.dispose();
  });

  it("publishes at once when Bob's offers change (shop highlights must not lag)", () => {
    const tracker = new FakeTracker() as FakeTracker & { shopKey(): string };
    let shop = '';
    tracker.shopKey = () => shop;
    const states: number[] = [];
    const feed = new GameFeed({ label: 'test', tracker, onState: (s) => states.push(s.turn), onEvents: () => undefined, logTransitions: false });
    feed.feed(['a']);
    expect(states).toEqual([1]);
    // Same shop: throttled as usual.
    feed.feed(['b']);
    expect(states).toEqual([1]);
    // A refresh deals new minions: published within the same feed call.
    shop = '10:BG36_104:1,11:BGS_008:2,';
    feed.feed(['c']);
    expect(states).toEqual([1, 3]);
    feed.feed(['d']);
    expect(states).toEqual([1, 3]);
    // A buy removes one.
    shop = '11:BGS_008:1,';
    feed.feed(['e']);
    expect(states).toEqual([1, 3, 5]);
    // The shop closing (combat) is not urgent.
    shop = '';
    feed.feed(['f']);
    expect(states).toEqual([1, 3, 5]);
    vi.advanceTimersByTime(200);
    expect(states).toEqual([1, 3, 5, 6]);
    feed.dispose();
  });
});

describe('BgTracker.shopKey', () => {
  it("changes with Bob's offers during shop turns, in step with the published shop", async () => {
    const { BgTracker } = await import('../../src/core/bg');
    const { fixtureLines } = await import('../core/helpers');
    const tracker = new BgTracker({ now: () => 1_700_000_000_000 });
    const keys = new Set<string>();
    let prev = '';
    let checked = 0;
    const lines = fixtureLines('bg_139963_perfect_game.power.log.gz');
    // Small batches, like the log tailer's reads.
    for (let i = 0; i < lines.length; i += 20) {
      tracker.feedLines(lines.slice(i, i + 20));
      const key = tracker.shopKey();
      if (key === prev) continue;
      prev = key;
      if (!key) continue;
      keys.add(key);
      const st = tracker.getState();
      if (st.phase === 'recruit' && st.shop.length) {
        checked++;
        const ids = key
          .split(',')
          .filter(Boolean)
          .map((k) => Number(k.split(':')[0]))
          .sort((a, b) => a - b);
        expect(ids).toEqual(st.shop.map((s) => s.entityId).sort((a, b) => a - b));
      }
    }
    // Many distinct shops over a game (refreshes, buys, new turns).
    expect(keys.size).toBeGreaterThan(20);
    expect(checked).toBeGreaterThan(10);
  });
});
