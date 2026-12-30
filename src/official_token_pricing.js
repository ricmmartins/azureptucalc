// Official Azure OpenAI Token Pricing per Million Tokens (USD).
// Every rate lives in corrected_pricing_data.json, read from the Azure Retail Prices API
// on each model's paygoVerifiedAt date. Don't add a second price table here.
import correctedPricingData from './corrected_pricing_data.json';

export function hasTokenPricing(pricing) {
  return Number.isFinite(pricing?.input) && pricing.input >= 0
    && Number.isFinite(pricing?.output) && pricing.output >= 0;
}

export function getTokenPricing(modelName, deploymentType = 'global') {
  const correctedModel = correctedPricingData.models?.[modelName];
  const pricing = correctedModel?.paygo?.[deploymentType];
  const metadata = {
    model: modelName,
    deployment: deploymentType,
    context: correctedModel?.paygoContext,
    sourceUrl: correctedModel?.paygoSource,
    verifiedAt: correctedModel?.paygoVerifiedAt
  };

  if (hasTokenPricing(pricing)) {
    return { ...pricing, ...metadata, available: true, source: 'published', isFallback: false };
  }
  return { ...metadata, input: null, output: null, available: false, source: 'unavailable', isFallback: true };
}

export function resolveTokenPricing(modelName, deploymentType, livePricing) {
  const published = getTokenPricing(modelName, deploymentType);
  const live = livePricing?.paygo?.byDeployment?.[deploymentType];
  // Never mix models, deployments, context tiers, or a partial live quote with static rates.
  const contextMatches = !published.context || livePricing?.paygo?.context === published.context;
  if (livePricing?.source === 'live' && livePricing.model === modelName
      && livePricing.deployment === deploymentType && contextMatches
      && hasTokenPricing(live) && live.input > 0 && live.output > 0) {
    return {
      ...published, ...live,
      cachedInput: live.cachedInput > 0 ? live.cachedInput : null,
      available: true, source: 'live', isFallback: false
    };
  }
  return published;
}

/**
 * Price of a cached input token as a share of the uncached price, or null when
 * no cached rate is published. Priority keeps the Standard ratio for every model
 * with both meters, so one ratio serves both tiers and custom rates.
 */
export function getCachedInputRatio(modelName, deploymentType = 'global') {
  const { input, cachedInput } = getTokenPricing(modelName, deploymentType);
  return input > 0 && cachedInput > 0 ? cachedInput / input : null;
}

// Function to calculate PAYG cost based on token usage
export function calculatePAYGCost(modelName, inputTokensInMillions, outputTokensInMillions, deploymentType = 'global', resolvedPricing) {
  const pricing = resolvedPricing ?? getTokenPricing(modelName, deploymentType);
  if (!hasTokenPricing(pricing)) {
    throw new Error(`PAYGO pricing unavailable for ${modelName} (${deploymentType}). Enter verified custom rates.`);
  }
  
  const inputCost = inputTokensInMillions * pricing.input;
  const outputCost = outputTokensInMillions * pricing.output;
  const totalCost = inputCost + outputCost;
  
  return {
    inputCost,
    outputCost,
    totalCost,
    pricing,
    totalTokens: inputTokensInMillions + outputTokensInMillions,
    effectiveCostPerMillionTokens: (inputTokensInMillions + outputTokensInMillions) > 0 
      ? totalCost / (inputTokensInMillions + outputTokensInMillions) 
      : 0,
    breakdown: {
      inputTokens: inputTokensInMillions,
      outputTokens: outputTokensInMillions,
      inputRate: pricing.input,
      outputRate: pricing.output
    }
  };
}
