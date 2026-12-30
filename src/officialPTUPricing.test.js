import { describe, expect, it } from 'vitest';
import { resolveLivePTUPricing } from './officialPTUPricing';

const expected = {
  global: { hourly: 1, monthly: 260, yearly: 2652 },
  dataZone: { hourly: 1.1, monthly: 286, yearly: 2916 },
  regional: { hourly: 2, monthly: 286, yearly: 2916 }
};
const hourlyOnly = { global: 1, dataZone: 1.1, regional: 2 };
const zero = { monthly: 0, yearly: 0 };

describe('resolveLivePTUPricing', () => {
  for (const [deployment, prices] of Object.entries(expected)) {
    it(`uses published reservation prices for ${deployment} when the API has none`, () => {
      expect(resolveLivePTUPricing(hourlyOnly, 'eastus', deployment)).toEqual(prices);
      expect(resolveLivePTUPricing({ ...hourlyOnly, reservations: { [deployment]: zero } }, 'eastus', deployment)).toEqual(prices);
    });
  }

  it('prefers live reservation prices when present', () => {
    const live = { ...hourlyOnly, reservations: { global: { monthly: 250, yearly: 2500 } } };
    expect(resolveLivePTUPricing(live, 'eastus', 'global')).toEqual({ hourly: 1, monthly: 250, yearly: 2500 });
  });

  it('does not borrow the global rate for another deployment type', () => {
    expect(resolveLivePTUPricing({ global: 1 }, 'eastus', 'regional').hourly).toBe(2);
  });
});
