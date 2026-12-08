import { beforeEach, describe, expect, it } from 'vitest';
import { STANDING_PIN } from '../../src/core/stats/compMatch';
import { useApp } from '../../src/renderer/src/store/appStore';

describe('comp pin store', () => {
  beforeEach(() => useApp.setState((s) => ({ settings: { ...s.settings, compPins: {} } })));
  const pins = () => useApp.getState().settings.compPins ?? {};
  const pin = (key: string, id: string | null) => useApp.getState().setCompPin(key, id);

  it('pins per game and keeps only the newest five games', () => {
    for (let i = 1; i <= 7; i++) pin(`g${i}`, 'robots');
    expect(Object.keys(pins())).toEqual(['g3', 'g4', 'g5', 'g6', 'g7']);
    pin('g7', null);
    expect(pins().g7).toBeUndefined();
  });

  it('the standing pin survives game pins and is never trimmed', () => {
    pin(STANDING_PIN, 'sludge');
    for (let i = 1; i <= 7; i++) pin(`g${i}`, 'robots');
    expect(pins()[STANDING_PIN]).toBe('sludge');
    pin(STANDING_PIN, null);
    expect(pins()[STANDING_PIN]).toBeUndefined();
    expect(pins().g7).toBe('robots');
  });

  it('unpinning a game while a standing pin exists turns it off for that game only', () => {
    pin(STANDING_PIN, 'sludge');
    pin('g1', null);
    expect(pins()).toEqual({ g1: '', [STANDING_PIN]: 'sludge' });
  });
});
