import { describe, expect, it } from 'vitest';
import enhancedConfig from './enhanced_model_config.json';
import externalConfig from './external_pricing_config.json';
import supportedConfig from './ptu_supported_models.json';
import correctedPricing from './corrected_pricing_data.json';
import { getTokenPricing } from './official_token_pricing.js';
import {
  REGION_MODEL_AVAILABILITY, getProvisionedDeployments, getRegionsForDeployment, isGovernmentRegion
} from './regionModelAvailability.js';
import { getThroughputPerPTU, normalizeTPM, requestWeight, splitWeightedTPM, toDeployablePTU } from './ptuSizing.js';

// Microsoft Learn, "Deployment parameters and throughput values by model", reviewed 2026-12-30:
// Global/Data Zone minimum and increment, Regional minimum and increment, input TPM/PTU, output ratio.
const OFFICIAL_SIZING = [
  ['gpt-6.3-astra', 15, 5, 25, 25, 750, 5],
  ['gpt-6.2-sol', 15, 5, 25, 25, 2950, 5],
  ['gpt-6.2-astra', 15, 5, 25, 25, 750, 5],
  ['gpt-6.1-sol', 15, 5, 25, 25, 3000, 5],
  ['gpt-6.1-terra', 15, 5, 25, 25, 5950, 5],
  ['gpt-6-sol', 15, 5, 15, 5, 3000, 5],
  ['gpt-6-luna', 15, 5, 15, 5, 59400, 5],
  ['gpt-6-astra', 15, 5, 25, 25, 600, 5],
  ['gpt-5.6-sol', 15, 5, 15, 5, 1200, 6],
  ['gpt-5.6-terra', 15, 5, 15, 5, 3000, 6],
  ['gpt-5.6-luna', 15, 5, 15, 5, 30000, 6],
  ['gpt-5.5', 15, 5, 50, 50, 1200, 6],
  ['gpt-5.4', 15, 5, 50, 50, 2400, 6],
  ['gpt-5.4-mini', 15, 5, 25, 25, 7900, 6],
  ['gpt-5.3-codex', 15, 5, 50, 50, 3400, 8],
  ['gpt-5.2', 15, 5, 50, 50, 3400, 8],
  ['gpt-5.2-codex', 15, 5, 50, 50, 3400, 8],
  ['gpt-5.1', 15, 5, 50, 50, 4750, 8],
  ['gpt-5.1-codex', 15, 5, 50, 50, 4750, 8],
  ['gpt-5', 15, 5, 50, 50, 4750, 8],
  ['gpt-5-mini', 15, 5, 25, 25, 23750, 8],
  ['gpt-4.1', 15, 5, 50, 50, 3000, 4],
  ['gpt-4.1-mini', 15, 5, 25, 25, 14900, 4],
  ['gpt-4.1-nano', 15, 5, 25, 25, 59400, 4],
  ['gpt-4o', 15, 5, 50, 50, 2500, 4],
  ['gpt-4o-mini', 15, 5, 25, 25, 37000, 4],
];

describe.each(OFFICIAL_SIZING)('%s', (model, minPTU, increment, regionalMin, regionalIncrement, throughput, outputWeight) => {
  const limits = {
    global: { min_ptu: minPTU, increment },
    dataZone: { min_ptu: minPTU, increment },
    regional: { min_ptu: regionalMin, increment: regionalIncrement },
  };

  it('matches the official sizing table in every catalog', () => {
    expect(enhancedConfig.models[model]).toMatchObject({ throughput_per_ptu: throughput, output_weight: outputWeight, deployments: limits });
    expect(externalConfig.modelConfigurations[model]).toEqual({ throughput_per_ptu: throughput, deployments: limits });
    expect(correctedPricing.models[model].minPTU).toEqual({ global: minPTU, dataZone: minPTU, regional: regionalMin });
  });

  it('has one published PAYGO price, cached rate included', () => {
    const price = getTokenPricing(model);
    expect(price.available).toBe(true);
    expect(price.cachedInput).toBeLessThan(price.input);
    expect(externalConfig.tokenPricing[model]).toEqual({ input: price.input, cachedInput: price.cachedInput, output: price.output });
  });
});

// Throughput, minimum and increment: Fireworks catalog on Microsoft Learn. Output ratio: tokenRatio from
// the Azure calculateModelCapacity API, read 2026-12-30. Llama limits: the API and Foundry portal (Learn says 100/100).
const PARTNER_SIZING = [
  ['llama-3.3-70b-instruct', 8450, 4, { global: [15, 5], dataZone: [15, 5] }],
  ['fw-kimi-k3', 985, 5, { global: [5, 1] }],
  ['fw-kimi-k3.1-pro', 1950, 6, { global: [1200, 600], dataZone: [1200, 600] }],
  ['fw-glm-5.3', 1645, 4, { global: [5, 1], dataZone: [320, 160] }],
  ['fw-glm-5.3-flash', 20050, 4, { global: [5, 1] }],
  ['fw-deepseek-v4.1-flash', 11000, 4, { global: [5, 1] }],
];

it.each(PARTNER_SIZING)('%s matches its verified sizing', (model, throughput, outputWeight, limits) => {
  const config = enhancedConfig.models[model];
  expect(config).toMatchObject({ throughput_per_ptu: throughput, output_weight: outputWeight, cached_input_weight: 0 });
  expect(Object.keys(config.deployments)).toEqual(Object.keys(limits));
  for (const [deployment, [min_ptu, increment]] of Object.entries(limits)) {
    expect(config.deployments[deployment]).toMatchObject({ min_ptu, increment });
    expect(externalConfig.modelConfigurations[model].deployments[deployment]).toMatchObject({ min_ptu, increment });
  }
  const { input, output } = getTokenPricing(model);
  expect(externalConfig.tokenPricing[model]).toMatchObject({ input, output });
  expect(getTokenPricing(model, 'regional').available).toBe(false);
});

it.each([
  // Capacity API answers for 1,000 requests/min of 1,000 input + 1,000 output tokens
  ['llama-3.3-70b-instruct', 'global', 591, 595],
  ['fw-kimi-k3', 'global', 6091, 6092],
  ['fw-kimi-k3.1-pro', 'global', 3589, 3600],
  ['fw-glm-5.3', 'dataZone', 4761, 4800],
  ['fw-glm-5.3-flash', 'global', 249, 250],
  ['fw-deepseek-v4.1-flash', 'global', 454, 455],
])('%s %s reproduces the Azure capacity API', (model, deployment, raw, deployable) => {
  const config = enhancedConfig.models[model];
  const ptu = normalizeTPM({ inputTPM: 1e6, outputTPM: 1e6, outputWeight: config.output_weight }) / getThroughputPerPTU(config, deployment);
  expect(Math.floor(ptu)).toBe(raw);
  expect(toDeployablePTU(ptu, config.deployments[deployment])).toBe(deployable);
});

it('covers every catalog model and offers no retired one', () => {
  expect(Object.keys(enhancedConfig.models)).toEqual([...OFFICIAL_SIZING, ...PARTNER_SIZING].map(([model]) => model));
  for (const [model, config] of Object.entries(supportedConfig.ptu_supported_models)) {
    expect(enhancedConfig.models[model]).toMatchObject({ name: config.name, throughput_per_ptu: config.throughput_per_ptu });
  }
  for (const retired of ['o1', 'o3', 'o3-mini', 'o4-mini']) {
    expect(enhancedConfig.models[retired]).toBeUndefined();
    expect(supportedConfig.ptu_supported_models[retired]).toBeUndefined();
  }
});

it('charges cached input against PTU capacity only from GPT-6 on', () => {
  for (const [model, config] of Object.entries(enhancedConfig.models)) {
    const expected = !model.startsWith('gpt-6') ? 0 : model.startsWith('gpt-6-') ? 0.1 : 0.05;
    expect(config.cached_input_weight, model).toBe(expected);
  }
});

describe('provisioned availability', () => {
  it('only names selectable models and known deployment types', () => {
    for (const region of Object.values(REGION_MODEL_AVAILABILITY)) {
      for (const [model, deployments] of Object.entries(region.available_models)) {
        expect(supportedConfig.ptu_supported_models[model], model).toBeDefined();
        for (const deployment of deployments) expect(region.available_deployments).toContain(deployment);
      }
    }
  });

  it('reports the documented combinations and nothing else', () => {
    expect(getProvisionedDeployments('eastus', 'gpt-6-sol')).toEqual(['global', 'dataZone']);
    expect(getProvisionedDeployments('eastus', 'gpt-5.6-sol')).toEqual(['dataZone']);
    expect(getRegionsForDeployment('gpt-6-sol', 'regional')).toEqual(['UAE North']);
    expect(getRegionsForDeployment('gpt-6.1-terra', 'global')).toEqual([]);
    expect(getProvisionedDeployments('nowhere', 'gpt-6-sol')).toEqual([]);
    expect(isGovernmentRegion('usgovvirginia')).toBe(true);
    expect(getProvisionedDeployments('usgovvirginia', 'gpt-6.2-sol')).toEqual(['dataZone']);
  });
});

describe('PTU sizing', () => {
  it('does not weight a KQL value twice', () => {
    // 1,000 input + 1,000 output at weight 5 is reported by the query as 6,000 TPM.
    const raw = splitWeightedTPM(6000, 0.5, 5);
    expect(raw).toEqual({ inputTPM: 1000, outputTPM: 1000 });
    expect(normalizeTPM({ ...raw, outputWeight: 5 })).toBe(6000);
  });

  it('applies the cached-input weight', () => {
    const load = { inputTPM: 1000, outputTPM: 100, outputWeight: 5, cacheRate: 0.8 };
    expect(normalizeTPM(load)).toBeCloseTo(700);
    expect(normalizeTPM({ ...load, cachedInputWeight: 0.1 })).toBeCloseTo(780);
  });

  it('rounds up to a deployable count', () => {
    const limits = { min_ptu: 15, increment: 5 };
    expect([0, 15, 16, 20, 20.1].map(ptu => toDeployablePTU(ptu, limits))).toEqual([15, 15, 20, 20, 25]);
    expect(toDeployablePTU(26, { min_ptu: 25, increment: 25 })).toBe(50);
  });

  it('weights the output a request reserves', () => {
    expect(requestWeight(500, 4096, 5)).toBe(20980);
  });
});
