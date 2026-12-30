// Vercel API Route: /api/azure-pricing
// Serverless function to fetch Azure OpenAI pricing data from the Azure Retail Prices API
// Bypasses CORS issues by making server-side API calls

export default async function handler(req, res) {
  // Set CORS headers
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    return res.status(200).end();
  }
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const { model, region, deployment } = req.query;
    console.log(`Fetching Azure pricing for model=${model}, region=${region}, deployment=${deployment}`);

    // --- STEP 1: Fetch PAYGO token pricing ---
    const paygo = await fetchPaygoPricing(model, /^[a-z0-9]+$/.test(region || '') ? region : null);

    // --- STEP 2: Fetch PTU (Provisioned Managed) pricing ---
    const ptu = await fetchPTUPricing();

    const result = {
      success: true,
      source: 'azure-api-live',
      timestamp: new Date().toISOString(),
      model,
      region,
      deployment,
      paygo,
      ptu,
      raw_sample: []
    };

    console.log('Returning pricing:', JSON.stringify({ paygo, ptu }));
    return res.status(200).json(result);

  } catch (error) {
    console.error('Azure pricing API error:', error);
    return res.status(500).json({
      success: false,
      error: error.message,
      source: 'azure-api-error'
    });
  }
}

// ─── Pagination Helper ────────────────────────────────────────────────────────

async function fetchAllPages(initialUrl, maxPages = 3) {
  let allItems = [];
  let url = initialUrl;
  let page = 0;

  while (url && page < maxPages) {
    const response = await fetch(url, {
      headers: { 'Accept': 'application/json' }
    });
    if (!response.ok) break;
    const data = await response.json();
    if (data.Items) allItems.push(...data.Items);
    url = data.NextPageLink || null;
    page++;
  }

  return allItems;
}

// ─── PAYGO Token Pricing ────────────────────────────────────────────────────────

// Meter names have no stable format: "GPT 5.2 inp Gl", "5.6 sol ShortCo Inp Std Gl",
// "6.1-sol ShortCo ...", "61 terra ShortCo ...", "gpt-4o-0806-Outp-glbl".
// `search` is the case-sensitive text sent to the API; `names` are the exact model
// words accepted once every known qualifier has been removed from the meter name.
const METER_MODELS = {
  'gpt-6.3-astra': { search: ['6.3 astra', '6.3-astra'], names: ['6.3 astra'] },
  'gpt-6.2-sol': { search: ['6.2-sol', '6.2 sol'], names: ['6.2 sol'] },
  'gpt-6.2-astra': { search: ['6.2-astra', '6.2 astra'], names: ['6.2 astra'] },
  'gpt-6.1-sol': { search: ['6.1-sol', '6.1 sol'], names: ['6.1 sol'] },
  'gpt-6.1-terra': { search: ['61 terra', '6.1-terra', '6.1 terra'], names: ['61 terra', '6.1 terra'] },
  'gpt-6-sol': { search: ['6-sol'], names: ['6 sol'] },
  'gpt-6-luna': { search: ['6-luna'], names: ['6 luna'] },
  'gpt-6-astra': { search: ['6-astra'], names: ['6 astra'] },
  'gpt-5.6-sol': { search: ['5.6 sol'], names: ['5.6 sol'] },
  'gpt-5.6-terra': { search: ['5.6 terra'], names: ['5.6 terra'] },
  'gpt-5.6-luna': { search: ['5.6 luna'], names: ['5.6 luna'] },
  'gpt-5.5': { search: ['5.5 ShortCo', '5.5 '], names: ['5.5'] },
  'gpt-5.4': { search: ['5.4 inp', '5.4 opt', '5.4 cd'], names: ['5.4'], all: true },
  'gpt-5.4-mini': { search: ['5.4 mini'], names: ['5.4 mini'] },
  'gpt-5.3-codex': { search: ['5.3 codex'], names: ['5.3 codex'] },
  'gpt-5.2': { search: ['GPT 5.2 '], names: ['5.2'] },
  'gpt-5.2-codex': { search: ['5.2 codex'], names: ['5.2 codex'] },
  'gpt-5.1': { search: ['GPT 5.1 '], names: ['5.1'] },
  'gpt-5.1-codex': { search: ['5.1 codex'], names: ['5.1 codex'] },
  'gpt-5': { search: ['GPT 5 '], names: ['5'] },
  'gpt-5-mini': { search: ['GPT 5 Mini'], names: ['5 mini'] },
  'gpt-4.1': { search: ['gpt 4.1 '], names: ['4.1'] },
  'gpt-4.1-mini': { search: ['gpt 4.1 mini'], names: ['4.1 mini'] },
  'gpt-4.1-nano': { search: ['gpt 4.1 nano'], names: ['4.1 nano'] },
  'gpt-4o': { search: ['gpt 4o 1120'], names: ['4o 1120'] },
  'gpt-4o-mini': { search: ['4o mini 0718', '4o-mini-0718'], names: ['4o mini 0718'], all: true },
  'llama-3.3-70b-instruct': { product: 'Llama', search: ['Llama 3.3 70B'], names: ['llama 3.3 70b'] },
  'fw-kimi-k3': { product: 'Fireworks', search: ['Kimi-K3', 'Kimi K3'], names: ['fw kimi k3'], all: true },
  // Pay-per-token is Global only, and its Data Zone meters disagree with each other
  'fw-kimi-k3.1-pro': { product: 'Fireworks', search: ['Kimi K3.1 Pro'], names: ['kimi k3.1 pro'], only: ['global'] },
  // GLM 5.3 Global meters carry no deployment word
  'fw-glm-5.3': { product: 'Fireworks', search: ['GLM 5.3'], names: ['fw glm 5.3'], defaultDeployment: 'global' },
  'fw-glm-5.3-flash': { product: 'Fireworks', search: ['GLM-5.3-Flash'], names: ['fw glm 5.3 flash'] },
  'fw-deepseek-v4.1-flash': { product: 'Fireworks', search: ['V4.1-Flash', 'V4.1 Flash'], names: ['fw ds v4.1 flash'], all: true },
};

const INPUT_WORDS = new Set(['inp', 'inpt', 'input']);
const OUTPUT_WORDS = new Set(['opt', 'out', 'outp', 'outpt', 'output']);
const CACHED_WORDS = new Set(['cd', 'cchd', 'cached']);
const SHORT_CONTEXT_WORDS = new Set(['shortco', 'shco']);
const IGNORED_WORDS = new Set(['gpt', 'std', 'tokens', '1m', '1k', 'us']);
const DEPLOYMENT_WORDS = {
  gl: 'global', glbl: 'global', global: 'global',
  dz: 'dataZone', dzone: 'dataZone', datazone: 'dataZone',
  regnl: 'regional', rgnl: 'regional', regional: 'regional',
};

/**
 * Split a meter name into its parts. Words that aren't recognized stay in `name`,
 * so chat, pro, pp (Priority), LongCo, flex, batch and cache-write meters never
 * equal a model name and can't be mistaken for the Standard short-context price.
 */
export function parseMeterName(meterName) {
  const words = (meterName || '').toLowerCase().replace(/data zone/g, 'datazone').split(/[\s-]+/).filter(Boolean);
  const meter = { name: '', direction: null, deployment: null, cached: false, shortContext: false };
  const rest = [];
  for (const word of words) {
    if (INPUT_WORDS.has(word)) meter.direction = 'input';
    else if (OUTPUT_WORDS.has(word)) meter.direction = 'output';
    else if (CACHED_WORDS.has(word)) meter.cached = true;
    else if (SHORT_CONTEXT_WORDS.has(word)) meter.shortContext = true;
    else if (DEPLOYMENT_WORDS[word]) meter.deployment = DEPLOYMENT_WORDS[word];
    else if (!IGNORED_WORDS.has(word)) rest.push(word);
  }
  meter.name = rest.join(' ');
  return meter;
}

async function fetchPaygoPricing(model, region) {
  const config = METER_MODELS[model];
  if (!config || !region) return parsePaygoItems([], model);

  // Prices are read for the selected region only. A rate from another region is
  // not a live quote for this one: the client falls back to published prices.
  const items = [];
  for (const term of config.search) {
    const query = `contains(productName, '${config.product ?? 'OpenAI'}') and contains(meterName, '${term}') and armRegionName eq '${region}'`;
    try {
      items.push(...await fetchAllPages(`https://prices.azure.com/api/retail/prices?$filter=${encodeURIComponent(query)}`));
    } catch (e) {
      console.warn('PAYGO query failed:', e.message);
    }
    if (items.length > 0 && !config.all) break;
  }
  return parsePaygoItems(items, model);
}

export function parsePaygoItems(items, model) {
  const { names = [], defaultDeployment, only } = METER_MODELS[model] ?? {};
  // These families bill long context separately and label both tiers.
  const needsShortLabel = /^gpt-(5\.[56]|6)/.test(model || '');
  const empty = () => ({ input: 0, output: 0, cachedInput: 0 });
  const byDeployment = { global: empty(), dataZone: empty(), regional: empty() };

  // Only the meter name is trusted: some GPT-6.3 rows carry a GPT-6.1 skuName.
  for (const item of items) {
    const price = parseFloat(item.retailPrice || item.unitPrice || 0);
    if (!(price > 0) || item.type === 'Reservation') continue;
    const unit = (item.unitOfMeasure || '').toLowerCase().replace(/\s/g, '');
    const perMillion = unit.startsWith('1m') ? price : /^1k|^1000/.test(unit) ? price * 1000 : null;
    if (perMillion === null) continue;

    const meter = parseMeterName(item.meterName);
    const deployment = meter.deployment ?? defaultDeployment;
    if (!names.includes(meter.name) || !meter.direction || !deployment || (only && !only.includes(deployment))) continue;
    if (needsShortLabel && !meter.shortContext) continue;
    if (meter.cached && meter.direction !== 'input') continue;

    const field = meter.cached ? 'cachedInput' : meter.direction;
    byDeployment[deployment][field] = Number(perMillion.toFixed(4));
  }

  return {
    context: 'short',
    input: byDeployment.global.input,
    output: byDeployment.global.output,
    found_items: items.length,
    byDeployment,
  };
}

// ─── PTU (Provisioned Managed) Pricing ──────────────────────────────────────────

async function fetchPTUPricing() {
  // PTU pricing is uniform across all models — query for "Provisioned Managed" meters
  // Also fetch from the reservation product for monthly/yearly reservation rates
  const queries = [
    `contains(productName, 'OpenAI') and contains(meterName, 'Provisioned Managed')`,
    `contains(productName, 'Foundry Provisioned Throughput Reservation') and contains(meterName, 'Provisioned Managed')`
  ];

  let allItems = [];

  for (const query of queries) {
    try {
      const items = await fetchAllPages(`https://prices.azure.com/api/retail/prices?$filter=${encodeURIComponent(query)}&$top=100`);
      allItems.push(...items);
    } catch (e) {
      console.warn('PTU query failed:', e.message);
    }
  }

  console.log(`PTU queries returned ${allItems.length} total items`);

  let global = 0, dataZone = 0, regional = 0;
  // Reservation prices: keyed by deployment type and term
  let reservations = {
    global: { monthly: 0, yearly: 0 },
    dataZone: { monthly: 0, yearly: 0 },
    regional: { monthly: 0, yearly: 0 }
  };

  for (const item of allItems) {
    const meter = (item.meterName || '').toLowerCase();
    const unit = (item.unitOfMeasure || '').toLowerCase();
    const price = parseFloat(item.retailPrice || item.unitPrice || 0);
    const term = (item.reservationTerm || '').toLowerCase();

    if (price <= 0) continue;

    // Determine deployment type from meter name
    let depType = null;
    if (meter.includes('global')) depType = 'global';
    else if (meter.includes('data zone')) depType = 'dataZone';
    else if (meter.includes('regional')) depType = 'regional';
    if (!depType) continue;

    if (item.type === 'Reservation') {
      // Reservation pricing — may use "1 Hour" or other units; don't filter by unit
      if (term.includes('month')) {
        if (!reservations[depType].monthly || price < reservations[depType].monthly) {
          reservations[depType].monthly = price;
        }
      } else if (term.includes('year')) {
        if (!reservations[depType].yearly || price < reservations[depType].yearly) {
          reservations[depType].yearly = price;
        }
      }
    } else {
      // Hourly consumption pricing — must be per-hour unit
      if (!unit.includes('hour')) continue;
      if (depType === 'global' && (!global || price < global)) global = price;
      else if (depType === 'dataZone' && (!dataZone || price < dataZone)) dataZone = price;
      else if (depType === 'regional' && (!regional || price < regional)) regional = price;
    }
  }

  console.log(`PTU rates: global=$${global}/hr, dataZone=$${dataZone}/hr, regional=$${regional}/hr`);
  console.log(`PTU reservations:`, JSON.stringify(reservations));

  return {
    global: global || 0,
    dataZone: dataZone || 0,
    regional: regional || 0,
    reservations,
    found_items: allItems.length
  };
}