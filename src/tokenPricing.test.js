import { describe, expect, it, vi, afterEach } from 'vitest';
import { calculatePAYGCost, getCachedInputRatio, getTokenPricing, resolveTokenPricing } from './official_token_pricing.js';
import AzureOpenAIPricingService from './enhanced_pricing_service.js';
import ExternalPricingService from './ExternalPricingService.js';
import { ExportService } from './ExportService.js';
import externalConfig from './external_pricing_config.json';
import { parsePaygoItems } from '../api/azure-pricing.js';

afterEach(() => vi.unstubAllGlobals());

const publishedRates = [
  ['gpt-6.3-astra', 'global', 8, 40],
  ['gpt-6.2-astra', 'global', 8, 40],
  ['gpt-6.2-sol', 'global', 2, 10],
  ['gpt-6.1-sol', 'global', 2, 10],
  ['gpt-6.1-terra', 'global', 1, 5],
  ['gpt-6-astra', 'global', 10, 50],
  ['gpt-6-sol', 'global', 2, 10],
  ['gpt-6-sol', 'dataZone', 2.2, 11],
  ['gpt-6-luna', 'global', 0.1, 0.5],
  ['gpt-5.4', 'global', 2.5, 15],
  ['gpt-5.3-codex', 'global', 1.75, 14],
  ['gpt-5.2-codex', 'global', 1.75, 14],
  ['gpt-5.1-codex', 'global', 1.25, 10],
  ['gpt-5.6-sol', 'global', 4, 20],
  ['gpt-5.6-sol', 'dataZone', 4.4, 22],
  ['gpt-5.6-terra', 'global', 2, 12],
  ['gpt-5.6-terra', 'dataZone', 2.2, 13.2],
  ['gpt-5.6-luna', 'global', 0.2, 1.2],
  ['gpt-5.6-luna', 'dataZone', 0.22, 1.32],
];

describe.each(publishedRates)('%s %s published PAYGO', (model, deployment, input, output) => {
  it('returns verified short-context rates, not GPT-4o Mini prices', () => {
    expect(getTokenPricing(model, deployment)).toMatchObject({
      input, output, available: true, source: 'published', context: 'short', verifiedAt: '2026-12-30'
    });
    expect(new ExternalPricingService().getTokenPricing(model, deployment)).toMatchObject({ input, output });
    expect(new AzureOpenAIPricingService().getFallbackPricing(model, deployment).paygo).toMatchObject({ input, output });
    if (deployment === 'global') {
      expect(externalConfig.tokenPricing[model]).toMatchObject({ input, output });
    }
  });

  it('uses those deployment rates in the cost breakdown', () => {
    expect(calculatePAYGCost(model, 2, 3, deployment)).toMatchObject({
      inputCost: 2 * input,
      outputCost: 3 * output,
      totalCost: 2 * input + 3 * output,
      breakdown: { inputRate: input, outputRate: output }
    });
  });
});

describe.each([
  ['unknown-model', 'global'],
  ['gpt-5.6-sol', 'regional'],
  ['gpt-5.6-terra', 'regional'],
  ['gpt-6-sol', 'regional'],
  ['gpt-5.4', 'regional'],
  ['o3', 'global'],
  ['gpt-5.6-luna', 'regional'],
])('%s %s missing prices', (model, deployment) => {
  it('does not substitute another model, deployment, or zero-cost result', () => {
    expect(getTokenPricing(model, deployment)).toMatchObject({ input: null, output: null, available: false });
    expect(new ExternalPricingService().getTokenPricing(model, deployment).available).toBe(false);
    expect(new AzureOpenAIPricingService().getFallbackPricing(model, deployment).paygo.available).toBe(false);
    expect(() => calculatePAYGCost(model, 1, 1, deployment)).toThrow(/pricing unavailable/);
  });
});

const liveQuote = (overrides = {}) => ({
  model: 'gpt-5.6-sol', deployment: 'dataZone', source: 'live',
  paygo: { context: 'short', byDeployment: { dataZone: { input: 6, output: 36 } } },
  ...overrides,
});

it('uses a complete matching live quote in calculation and export', () => {
  const pricing = resolveTokenPricing('gpt-5.6-sol', 'dataZone', liveQuote());
  expect(pricing).toMatchObject({ source: 'live', input: 6, output: 36 });
  const cost = calculatePAYGCost('gpt-5.6-sol', 1, 1, 'dataZone', pricing);
  expect(cost.totalCost).toBe(42);
  const service = new ExportService();
  service.generateReport({
    model: 'gpt-5.6-sol', deployment: 'dataZone', ptuCount: 15,
    ptuCostCalculation: { hourly: 16.5, monthly: 4290, yearly: 43740 },
    paygCostCalculation: { pricing: cost.pricing, inputCost: cost.inputCost, outputCost: cost.outputCost, total: cost.totalCost,
      inputPricePerK: cost.breakdown.inputRate, outputPricePerK: cost.breakdown.outputRate },
    breakEvenAnalysis: {},
  });
  expect(JSON.parse(service.exportAsJSON()).costBreakdown.payg).toMatchObject({
    total: 42, inputTokens: { pricePer1M: 6 }, outputTokens: { pricePer1M: 36 }
  });
  expect(JSON.parse(service.exportAsJSON()).configuration.paygoPricing).toMatchObject({ source: 'live', context: 'short' });
  expect(service.exportAsCSV()).toContain('PAYGO Context,short');
});

it.each([
  liveQuote({ model: 'gpt-4o-mini' }),
  liveQuote({ deployment: 'global' }),
  liveQuote({ source: 'fallback' }),
  liveQuote({ paygo: { input: 0.15, output: 0.6 } }),
  liveQuote({ paygo: { context: 'short', byDeployment: { global: { input: 5, output: 30 } } } }),
  liveQuote({ paygo: { context: 'short', byDeployment: { dataZone: { input: 6, output: 0 } } } }),
  liveQuote({ paygo: { context: 'long', byDeployment: { dataZone: { input: 11, output: 49.5 } } } }),
])('rejects mismatched, partial and unclassified live quotes %#', (quote) => {
  expect(resolveTokenPricing('gpt-5.6-sol', 'dataZone', quote)).toMatchObject({
    source: 'published', input: 4.4, output: 22
  });
});

it('honors custom rates including explicit zero, but rejects blank/partial rates', () => {
  expect(calculatePAYGCost('gpt-5.6-sol', 2, 3, 'global', { input: 7, output: 40 }).totalCost).toBe(134);
  expect(calculatePAYGCost('unknown', 2, 3, 'global', { input: 0, output: 0 }).totalCost).toBe(0);
  expect(() => calculatePAYGCost('unknown', 1, 1, 'global', { input: '', output: 0 })).toThrow();
  expect(() => calculatePAYGCost('unknown', 1, 1, 'global', { input: 1 })).toThrow();
});

it('falls back to exact deployment prices when the API is unavailable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    headers: new Headers({ 'content-type': 'text/html' })
  }));
  const service = new AzureOpenAIPricingService();
  expect(await service.getPricing('gpt-5.6-sol', 'eastus2', 'dataZone')).toMatchObject({
    model: 'gpt-5.6-sol', region: 'eastus2', deployment: 'dataZone',
    source: 'fallback', paygo: { input: 4.4, output: 22 }
  });
});

it('retains live quote identity and does not fill missing token prices with another deployment', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue({
    ok: true, headers: new Headers({ 'content-type': 'application/json' }),
    json: async () => ({ success: true, ptu: { global: 1 }, paygo: { input: 0, output: 0 } })
  }));
  const quote = await new AzureOpenAIPricingService().getPricing('gpt-5.6-sol', 'eastus2', 'regional');
  expect(quote).toMatchObject({ model: 'gpt-5.6-sol', region: 'eastus2', deployment: 'regional' });
  expect(resolveTokenPricing('gpt-5.6-sol', 'regional', quote).available).toBe(false);
});

it('does not change existing supported model prices', () => {
  expect(getTokenPricing('gpt-4o-mini')).toMatchObject({ input: 0.15, output: 0.6, available: true });
  expect(getTokenPricing('gpt-5.5', 'dataZone')).toMatchObject({ input: 5.5, output: 33, available: true });
});

it('exposes the cached share of the input price', () => {
  expect(getCachedInputRatio('gpt-6-sol')).toBeCloseTo(0.1);
  expect(getCachedInputRatio('gpt-6.2-sol')).toBeCloseTo(0.05);
  expect(getCachedInputRatio('gpt-4.1')).toBeCloseTo(0.25);
  expect(getCachedInputRatio('gpt-6-sol', 'regional')).toBe(null);
});

describe('Azure Retail Prices API meters', () => {
  // Real meter names, read from the API on 2026-12-30.
  const meter = (meterName, retailPrice, extra = {}) => ({ meterName, retailPrice, unitOfMeasure: '1M', skuName: '', ...extra });
  const prices = (items, model) => parsePaygoItems(items, model).byDeployment;

  it('reads only the Standard short-context tier', () => {
    expect(parsePaygoItems([
      meter('5.6 sol LongCo Inp Std Gl 1M Tokens', 8),
      meter('5.6 sol ShortCo Inp PP Gl 1M Tokens', 8),
      meter('5.6 sol ShortCo Cd Wr Std Gl 1M Tokens', 5),
      meter('5.6 sol ShortCo Inp Std Gl 1M Tokens', 4),
      meter('5.6 sol ShortCo Cd Inp Std Gl 1M Tokens', 0.4),
      meter('5.6 sol ShortCo Opt Std Gl 1M Tokens', 20),
      meter('5.6 sol ShortCo Inp Std DZ 1M Tokens', 4.4),
      meter('5.6 sol ShortCo Opt Std DZ 1M Tokens', 22),
      meter('5.6 sol Inp Std Gl 1M Tokens', 99),
    ], 'gpt-5.6-sol')).toMatchObject({
      context: 'short',
      byDeployment: {
        global: { input: 4, cachedInput: 0.4, output: 20 },
        dataZone: { input: 4.4, output: 22 },
        regional: { input: 0, output: 0 },
      },
    });
  });

  it('does not take the price of a sibling model or tier', () => {
    expect(prices([
      meter('5.4 mini Inp Gl 1M Tokens', 0.75), meter('5.4 nano Inp Gl 1M Tokens', 0.2),
      meter('5.4 pro inp Gl 1M Tokens', 30), meter('5.4 longco inp Gl 1M Tokens', 5),
      meter('5.4 pp inp Gl 1M Tokens', 5), meter('5.4 inp Gl 1M Tokens', 2.5), meter('5.4 opt Gl 1M Tokens', 15),
    ], 'gpt-5.4').global).toMatchObject({ input: 2.5, output: 15 });
    expect(prices([
      meter('5.1 codex max inp Gl 1M Tokens', 9), meter('5.1 codex mini inp Gl 1M Tokens', 0.25),
      meter('5.1 codex inp Gl 1M Tokens', 1.25), meter('5.1 codex opt Gl 1M Tokens', 10),
    ], 'gpt-5.1-codex').global).toMatchObject({ input: 1.25, output: 10 });
  });

  it('trusts the meter name, not the SKU, which can name another model', () => {
    const items = [
      meter('6.3 astra ShortCo Inp Std Gl 1M Tokens', 8, { skuName: '61 terra ShortCo Inp Std Gl' }),
      meter('61 terra ShortCo Inp Std Gl 1M Tokens', 1),
    ];
    expect(prices(items, 'gpt-6.1-terra').global.input).toBe(1);
    expect(prices(items, 'gpt-6.3-astra').global.input).toBe(8);
  });

  it('reads Llama and Fireworks meters', () => {
    expect(prices([
      meter('FW GLM 5.3 Inp Tokens', 0.00175, { unitOfMeasure: '1K' }),
      meter('FW GLM 5.3 DZ Inp Tokens', 0.0021, { unitOfMeasure: '1K' }),
      meter('FW GLM-5.3-Flash Gl Inp Tokens', 0.000188, { unitOfMeasure: '1K' }),
    ], 'fw-glm-5.3')).toMatchObject({ global: { input: 1.75 }, dataZone: { input: 2.1 } });
    expect(prices([
      meter('Kimi K3.1 Pro Opt- Global 1M Tokens', 12.5), meter('Kimi K3.1 Pro Opt - US DZ 1M Tokens', 15),
    ], 'fw-kimi-k3.1-pro')).toMatchObject({ global: { output: 12.5 }, dataZone: { output: 0 } });
    expect(prices([meter('Llama 3.3 70B Outp glbl Tokens', 0.00071, { unitOfMeasure: '1K' })], 'llama-3.3-70b-instruct').global.output).toBe(0.71);
  });

  it('handles per-1K meters, dashes and the ShCo label', () => {
    expect(prices([
      meter('gpt-4o-mini-0718-Inp-glbl Tokens', 0.00015, { unitOfMeasure: '1K' }),
      meter('gpt 4o mini 0718 Inp Data Zone Tokens', 0.000165, { unitOfMeasure: '1K' }),
    ], 'gpt-4o-mini')).toMatchObject({ global: { input: 0.15 }, dataZone: { input: 0.165 } });
    expect(prices([meter('6.2-sol ShCo Opt Std Gl 1M Tokens', 10)], 'gpt-6.2-sol').global.output).toBe(10);
  });
});
