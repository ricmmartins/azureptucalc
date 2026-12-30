// Enhanced Azure OpenAI Pricing Service
// Fetches live pricing from Azure Retail Prices API via Vercel serverless proxy
// Falls back to published pricing when the API is unavailable
import { getTokenPricing } from './official_token_pricing.js';

// PTU hourly rates are the same for every model.
const PTU_HOURLY = { global: 1.00, dataZone: 1.10, regional: 2.00 };

class AzureOpenAIPricingService {
  constructor() {
    this.cache = new Map();
    this.cacheExpiry = 3 * 60 * 60 * 1000; // 3 hours
    this.apiAvailable = null;
  }

  // Main entry point: get pricing for a model/region/deployment
  async getPricing(model, region = 'eastus2', deploymentType = 'global') {
    const cacheKey = `${model}-${region}-${deploymentType}`;

    // Check cache first
    if (this.cache.has(cacheKey)) {
      const cached = this.cache.get(cacheKey);
      if (Date.now() - cached.timestamp < this.cacheExpiry) {
        return cached.data;
      }
      this.cache.delete(cacheKey);
    }

    // Try live API via Vercel serverless proxy
    let livePricing = null;
    if (this.apiAvailable !== false) {
      try {
        livePricing = await this.fetchFromProxy(model, region, deploymentType);
      } catch (error) {
      }
    }

    if (livePricing) {
      this.cache.set(cacheKey, { data: livePricing, timestamp: Date.now() });
      return livePricing;
    }

    // Fallback to hardcoded pricing
    const fallback = { ...this.getFallbackPricing(model, deploymentType), region };
    this.cache.set(cacheKey, { data: fallback, timestamp: Date.now() });
    return fallback;
  }

  // Fetch pricing from the Vercel serverless proxy (/api/azure-pricing)
  async fetchFromProxy(model, region, deploymentType) {
    const apiUrl = `/api/azure-pricing?model=${encodeURIComponent(model)}&region=${encodeURIComponent(region)}&deployment=${encodeURIComponent(deploymentType)}`;

    const controller= new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10000); // 10s timeout

    try {
      const response = await fetch(apiUrl, { signal: controller.signal });
      clearTimeout(timeout);

      // If we get HTML back (SPA fallback), the API route isn't available
      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('text/html')) {
        this.apiAvailable = false;
        return null;
      }

      if (!response.ok) {
        if (response.status === 404) {
          this.apiAvailable = false;
        }
        return null;
      }

      const data = await response.json();

      if (!data.success) {
        return null;
      }

      this.apiAvailable = true;

      // Validate that we got meaningful pricing data
      const paygoInput = data.paygo?.input || 0;
      const paygoOutput = data.paygo?.output || 0;
      const ptuGlobal = data.ptu?.global || 0;

      // If the API returned zeros for everything, treat it as a miss
      if (paygoInput === 0 && paygoOutput === 0 && ptuGlobal === 0) {
        return null;
      }

      return {
        model,
        region,
        deployment: deploymentType,
        paygo: {
          input: paygoInput || null,
          output: paygoOutput || null,
          byDeployment: data.paygo?.byDeployment || null,
          context: data.paygo?.context
        },
        ptu: {
          global: data.ptu?.global || PTU_HOURLY.global,
          dataZone: data.ptu?.dataZone || PTU_HOURLY.dataZone,
          regional: data.ptu?.regional || PTU_HOURLY.regional,
          reservations: data.ptu?.reservations || null
        },
        source: 'live',
        timestamp: data.timestamp || new Date().toISOString(),
        strategy_used: data.strategy_used,
        total_items: data.total_items,
        raw_sample: data.raw_sample
      };
    } catch (error) {
      clearTimeout(timeout);
      if (error.name === 'AbortError') {
        // proxy request timed out
      } else {
        // proxy fetch error
      }
      return null;
    }
  }

  // Get fallback pricing when API is unavailable
  getFallbackPricing(model, deploymentType = 'global') {
    // Official reservation prices per deployment type
    const reservations = {
      global:   { monthly: 260, yearly: 2652 },
      dataZone: { monthly: 286, yearly: 2916 },
      regional: { monthly: 286, yearly: 2916 }
    };

    return {
      model,
      deployment: deploymentType,
      paygo: getTokenPricing(model, deploymentType),
      ptu: { ...PTU_HOURLY, reservations },
      source: 'fallback',
      timestamp: new Date().toISOString()
    };
  }

  // Force refresh pricing (clears cache and resets API availability)
  async refreshPricing(model, region, deploymentType) {
    const cacheKey = `${model}-${region}-${deploymentType}`;
    this.cache.delete(cacheKey);
    this.apiAvailable = null;
    return this.getPricing(model, region, deploymentType);
  }

  // Refresh all cached pricing
  async refreshAllPricing() {
    this.cache.clear();
    this.apiAvailable = null;
    return { cleared: true, timestamp: new Date().toISOString() };
  }

  // Get pricing status
  getPricingStatus() {
    return {
      cacheSize: this.cache.size,
      apiAvailable: this.apiAvailable,
      cacheExpiry: this.cacheExpiry / (60 * 60 * 1000) + ' hours'
    };
  }
}

// Export for use in React app
export default AzureOpenAIPricingService;
