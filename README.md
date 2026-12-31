<div align="center">
  <img src="https://img.shields.io/badge/Live%20Demo-ptucalc.com-blue?style=for-the-badge" alt="Live Demo" />
  <img src="https://img.shields.io/badge/License-MIT-yellow.svg?style=for-the-badge" alt="MIT License" />
  <img src="https://img.shields.io/badge/React-18-blue?style=for-the-badge&logo=react" alt="React" />
  <img src="https://img.shields.io/badge/Vite-5-646CFF?style=for-the-badge&logo=vite" alt="Vite" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-3-38B2AC?style=for-the-badge&logo=tailwind-css" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/Open%20Source-%E2%9D%A4%EF%B8%8F-red?style=for-the-badge" alt="Open Source" />
</div>

# Microsoft Foundry PTU Calculator

**Optimize your Azure OpenAI costs with intelligent PTU sizing, real-time pricing from the Azure Retail Prices API, and comprehensive cost analysis.**

**Try it live at [ptucalc.com](https://www.ptucalc.com)** | **[User Guide](./docs/USER_GUIDE.md)** | **[Changelog](./CHANGELOG.md)**

---

## Features

### Pricing & Cost Analysis
- **Live Azure pricing** — fetches real-time rates from the [Azure Retail Prices API](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices) with intelligent fallback
- **5 pricing tiers compared** — PAYGO, PTU On-Demand, PTU Monthly Reserved, PTU 1-Year Reserved, and Spillover (hybrid) model
- **Priority Processing scenarios** — choose the Priority share of input and output tokens using verified published rates; compare Standard, mixed, and 100% Priority PAYGO
- **Deployment-aware pricing** — Global, Data Zone, and Regional deployments with correct per-deployment rates

### Models & Usage
- **27 current PTU-supported models** — GPT-6.3 Astra, GPT-6.2 Sol, GPT-6.2 Astra, GPT-6.1 Sol, GPT-6.1 Terra, GPT-6 Sol, GPT-6 Luna, GPT-6 Astra, GPT-5.6 Sol, GPT-5.6 Terra, GPT-5.6 Luna, GPT-5.5, GPT-5.4, GPT-5.4 Mini, GPT-5.3 Codex, GPT-5.2, GPT-5.2 Codex, GPT-5.1, GPT-5.1 Codex, GPT-5, GPT-5 Mini, Llama 3.3 70B, and five Fireworks models (Kimi K3, Kimi K3.1 Pro, GLM-5.3, GLM-5.3 Flash, DeepSeek V4.1 Flash)
- **Three traffic sources** — KQL/TPM data from Azure Log Analytics, a guided estimate when you have no Log Analytics, or monthly token counts
- **Prompt Cache Hit Rate** — factor in Azure's prompt caching to reduce effective input tokens for more accurate PTU sizing
- **Provisioned availability check** — warns when Microsoft doesn't list the model for the selected region and deployment type, and shows where it is listed
- **Spillover strategy** — reserve base PTUs for average usage, let burst traffic spill over to PAYGO

### Smart Analysis
- **Latency-aware recommendations** — compare actual costs across selected PAYGO, PTU terms, and available spillover; qualify the lowest-cost option for latency instead of applying utilization thresholds
- **Break-even analysis** — shows when PTU becomes cost-effective vs PAYGO
- **Burst pattern detection** — identifies usage spikes and sizing implications
- **Ranked options and charts** — every option as a bar, cheapest first, plus a break-even chart that shows the traffic level where a 1-year PTU starts to pay off

### Optimization & Throttling Prevention
- **429 Risk Score** — real-time throttling risk gauge (0-100) with prioritized mitigation checklist
- **max_tokens Optimizer** — concurrency impact analysis showing how tightening max_tokens increases effective capacity
- **Leaky Bucket Simulation** — interactive visualization of Azure's rate-limiting algorithm with burst testing
- **Spillover Architecture Comparison** — side-by-side analysis of PTU→PayGo, PTU→Priority Processing, and APIM AI Gateway patterns
- **Retry & Backoff Calculator** — configurable retry strategy with exponential backoff + jitter, with code snippets (Python, JS, C#)
- **Right-Size Wizard** — 4-step guided wizard for workload analysis, model selection, PTU sizing, and applying recommendations

### User Experience
- **"Do I Need PTU?" Qualification Wizard** — 60-second assessment, opened from the header, to find out if PTU is relevant to you
- **Guided Quick Tour** — 8-step interactive walkthrough with sample data
- **Three pages** — Calculator, Optimization, and Reference (official rates, price sources, guidelines, and model capacity)
- **Results next to the inputs** — recommendation, cost, PTUs, utilization, and savings stay in view; on phones a bar at the bottom shows the current answer
- **Result details** — Cost Analysis, Next Steps, Usage Patterns, and Charts tabs
- **Light and dark themes** — follows your system until you choose, plus accessibility options
- **Export** — download the analysis as CSV or JSON, or copy the full results
- **Built-in KQL query** — ready-to-use Log Analytics query for gathering usage data

---

## How Pricing Works

The calculator resolves PAYGO pricing in this order:

1. **Custom Override** — user-entered Standard rates (for enterprise/negotiated pricing); not a Priority override
2. **Live Azure API** — a complete quote matching the model, region, deployment, and applicable context tier, via a Vercel serverless proxy (`api/azure-pricing.js`)
3. **Published Rates** — rates for the exact model and deployment in `src/corrected_pricing_data.json`, read from the Azure Retail Prices API
4. **Unavailable** — retain PTU sizing but block calculations that require missing or unsupported prices; never substitute another model or deployment's price or silently reset the selected shares

Standard PAYGO rates cover **short-context pricing**. Cached input is priced through the Prompt Cache Hit Rate; long context and cache writes are not modeled. Priority uses separately verified published input/output prices, never an arbitrary premium or cross-deployment fallback. See the [price scope and missing-rate guidance](docs/USER_GUIDE.md#paygo-price-scope-and-missing-rates).

### Standard / Priority scenarios

- **Priority token share** applies the same percentage to input **and** output tokens, not to requests. For example, 25% prices one quarter of each token category at Priority rates and the remainder at Standard rates. PTU sizing is unchanged.
- **0% remains Standard**. **100% Priority** can be priced without a Standard quote when a supported Priority quote is available. Intermediate mixes need both quotes.
- **Spillover Priority share** is selected separately for the estimated PAYGO overflow; it does not inherit the main PAYGO mix.
- Custom pricing remains **Standard only**. A mixed scenario can combine custom Standard with published Priority, with both sources disclosed. There is no Priority custom-rate UI in this iteration.
- Availability follows [Microsoft Learn Priority Processing](https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/priority-processing), reviewed December 30, 2026: no Regional or EU Data Zone support; GPT-6 Sol is supported on Global and US Data Zone; GPT-5.6 Sol/Terra on Global only; GPT-5.6 Luna is unsupported. Published Data Zone GPT-5.6 Sol/Terra rates do not establish availability: these models are omitted from the Data Zone availability table, so the calculator fails closed.
- Priority may downgrade to Standard at ramp limits, peak demand, or applicable long-context limits. A latency-critical choice produces qualified recommendations, not a blanket SLA or routing guarantee.
- Spillover compares monthly and 1-year reserved PTU bases rounded to the model/deployment minimum and increment, plus the same estimated overflow priced using the actual monthly input/output token split and its separately selected Priority share. Annual-base costs are shown as monthly equivalents. The **P99-based extrapolation is a planning approximation**, not measured monthly overflow traffic or validation of routing/service-tier delivery.

The recommendation compares actual available costs for selected PAYGO, PTU on-demand, monthly and 1-year reservations, and spillover with either reservation term. PTU and spillover labels identify the selected term (for example, **PTU Monthly Reservation** or **PTU 1-Year Reservation**). If the lowest-cost option includes Standard processing in its primary PAYGO mix or spillover overflow while latency-critical is selected, the result requires **review**: its recommended monthly cost is `null`, while its economic cost leader is retained.

**Savings** remain the selected PAYGO cost versus the **1-year PTU reservation monthly equivalent**, not savings from whichever strategy is recommended. **Break-even utilization** continues to compare against the **monthly PTU reservation** and is not clipped at 100%; a higher result means the estimated break-even point exceeds that capacity.

CSV/JSON reports preserve the selected shares, latency flag, quote sources/context/dates, weighted rates, available baselines, spillover estimate, and the same recommendation shown in the calculator. Unavailable costs remain `null` in JSON and `N/A` in CSV, not zero.

Live pricing is **cached for 3 hours** and includes:
- PTU hourly on-demand rates per deployment type
- PTU reservation prices (1-Month and 1-Year terms)
- PAYGO per-token rates (input, cached input, output) per model and deployment

### Azure PTU Reservation Tiers

Azure offers **two** PTU reservation options (there is no 3-year PTU reservation):

| Reservation | Discount vs On-Demand | Commitment |
|---|---|---|
| Monthly (1-Month) | ~64% off | No long-term commitment |
| 1-Year | ~70% off | 1-year commitment |

---

## KQL Query for Usage Data

Use this query in Azure Monitor Log Analytics to get your TPM data:

```kql
// Output-Weighted Azure OpenAI PTU Sizing Analysis
// Model: gpt-6-sol
let window = 1m;
let p = 0.99;
let outputWeight = 5;
let throughputPerPTU = 3000;
AzureMetrics
| where ResourceProvider == "MICROSOFT.COGNITIVESERVICES"
| where TimeGenerated >= ago(7d)
| where MetricName in ("InputTokens", "ProcessedPromptTokens") or MetricName in ("OutputTokens", "GeneratedTokens", "GeneratedCompletionTokens", "ProcessedCompletionTokens")
// Aggregate each metric alias first, then use the largest input and output value per minute.
// This recognizes current and legacy aliases without double-counting duplicate exports.
| summarize MetricTokens = sum(Total) by bin(TimeGenerated, window), MetricName
| summarize
    InputTokens = coalesce(maxif(MetricTokens, MetricName in ("InputTokens", "ProcessedPromptTokens")), 0.0),
    OutputTokens = coalesce(maxif(MetricTokens, MetricName in ("OutputTokens", "GeneratedTokens", "GeneratedCompletionTokens", "ProcessedCompletionTokens")), 0.0)
    by TimeGenerated
| extend NormalizedTPM = InputTokens + (outputWeight * OutputTokens)
| summarize
    AvgInputTPM = avg(InputTokens),
    AvgOutputTPM = avg(OutputTokens),
    AvgTPM = avg(NormalizedTPM),
    P99TPM = percentile(NormalizedTPM, p),
    MaxTPM = max(NormalizedTPM)
| extend
    AvgPTU = ceiling(AvgTPM / toreal(throughputPerPTU)),
    P99PTU = ceiling(P99TPM / toreal(throughputPerPTU)),
    MaxPTU = ceiling(MaxTPM / toreal(throughputPerPTU))
| extend RecommendedPTU = max_of(AvgPTU, P99PTU)
| project AvgInputTPM, AvgOutputTPM, AvgTPM, P99TPM, MaxTPM, AvgPTU, P99PTU, MaxPTU, RecommendedPTU
```

> **Note:** This is the query for GPT-6 Sol (output weight 5, 3,000 input TPM/PTU). Pick your model in the calculator to get the same query with its values. `AvgTPM`, `P99TPM` and `MaxTPM` already include the output weight.

---

## Quick Start

### Prerequisites
- Node.js 18+
- npm

### Local Development
```bash
git clone https://github.com/ricmmartins/azureptucalc.git
cd azureptucalc
npm install
npm run dev
# Visit http://localhost:5173
```

### Validate Changes

Run unit tests with `npm run test:ci`. To validate Priority processing scenarios in the browser, build the app first, then run the Node test runner:

```powershell
npm run build
node --test tests\priority-processing.browser.mjs
```

The browser tests use Playwright and Vite preview. On Windows, they use installed Microsoft Edge (`msedge`) if bundled Chromium is unavailable. Set `PLAYWRIGHT_CHANNEL` to override the browser channel.

### Deploy to Vercel (Recommended)
1. Fork or clone this repo
2. Go to [vercel.com](https://vercel.com), import your repo, and click **Deploy**
3. Or use Vercel CLI:
   ```bash
   npm install -g vercel
   vercel --prod
   ```

> The included `vercel.json` is pre-configured. The `api/azure-pricing.js` serverless function handles Azure Retail Prices API proxying to avoid CORS issues.

---

## Project Structure

```
azureptucalc/
├── api/
│   └── azure-pricing.js          # Vercel serverless: Azure Retail Prices API proxy
├── src/
│   ├── components/
│   │   ├── ui/                   # Shadcn/UI components
│   │   ├── QualificationWizard.jsx # "Do I Need PTU?" guided assessment
│   │   ├── calculator/           # Page sections: header, inputs, results, optimization, reference
│   │   ├── GuidedTour.jsx        # Interactive quick tour
│   │   ├── MaxTokensOptimizer.jsx    # max_tokens request-rate optimizer
│   │   ├── LeakyBucketVisualization.jsx  # Interactive leaky bucket simulation
│   │   ├── ThrottlingAdvisor.jsx     # 429 Risk Score gauge
│   │   ├── SpilloverComparison.jsx   # Spillover architecture comparison
│   │   ├── RetryCalculator.jsx       # Retry & backoff calculator
│   │   └── RightSizeWizard.jsx       # 4-step PTU right-sizing wizard
│   ├── enhanced_pricing_service.js   # Pricing API client with cache & fallback
│   ├── officialPTUPricing.js         # Official PTU rates & reservation overrides
│   ├── official_token_pricing.js     # Standard PAYGO rates
│   ├── priorityPricing.js            # Verified Priority rates and availability
│   ├── ptuSizing.js                  # PTU sizing math (output weight, cache, rounding)
│   ├── corrected_pricing_data.json   # Published PAYGO rates (single source)
│   ├── provisioned_availability.json # Provisioned regions per model and deployment
│   ├── enhanced_model_config.json    # PTU sizing definitions
│   ├── ptu_supported_models.json     # Model support matrix
│   ├── external_pricing_config.json  # Fallback pricing config
│   ├── ExternalPricingService.js     # Config-based pricing service
│   ├── App.jsx                       # Main application
│   └── main.jsx                      # Entry point
├── deployment/                   # Docker, Bicep, Azure Static Web Apps configs
├── docs/                         # User guide
├── vercel.json                   # Vercel deployment config
└── package.json
```

---

## Configuration

### Environment Variables (Optional)
Set in Vercel dashboard:
```
VITE_AZURE_PRICING_API=https://prices.azure.com/api/retail/prices
VITE_CACHE_DURATION=10800000
```

---

## Alternative Deployment Options

### Azure Static Web Apps
```bash
az staticwebapp create \
  --name azureptucalc \
  --resource-group rg-azureptucalc \
  --source https://github.com/ricmmartins/azureptucalc \
  --location "East US 2" \
  --branch main \
  --app-location "/" \
  --output-location "dist"
```

### Docker / Azure Container Apps
```dockerfile
FROM node:18-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=builder /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
```

---

## Contributing

We welcome contributions! See [CONTRIBUTING.md](CONTRIBUTING.md) for details.

- **Bug Reports** — include screenshots and browser info
- **Feature Requests** — describe the business value
- **Code** — fork → branch → PR
- **Docs** — improve clarity, add examples

---

## FAQ

**How accurate are the pricing calculations?**
The calculator fetches live rates from the Azure Retail Prices API. Fallback data is regularly updated against official documentation. Always verify with the [Azure pricing page](https://azure.microsoft.com/en-us/pricing/details/cognitive-services/openai-service/) before making purchasing decisions.

**Can I use this without KQL data?**
Yes! Choose **Monthly tokens** to enter your monthly input/output token consumption, or **No Log Analytics** for help estimating TPM.

**What deployment types are supported?**
Global (multi-region, lowest cost), Data Zone (US, EU, or APAC data residency), and Regional (single-region, lowest latency). Each has different PTU pricing.

**How does the spillover model work?**
Reserve base PTUs for average usage, let burst traffic spill over to PAYGO. Ideal for predictable baselines with occasional spikes (2–5× average).

**What is Priority Processing?**
A pay-per-token option with model-specific latency targets, available only for documented Global and US Data Zone model/region combinations. Priority can downgrade to Standard at ramp, peak-demand, or long-context limits; it is not a blanket SLA guarantee. Pricing uses verified published rates for the selected deployment.

**Is my data secure?**
All calculations happen in your browser. No usage data is sent to external servers. The app only fetches public Azure pricing information.

---

## Support

- [GitHub Issues](https://github.com/ricmmartins/azureptucalc/issues)
- [Azure OpenAI Documentation](https://learn.microsoft.com/en-us/azure/foundry/openai/)
- [PTU Provisioned Throughput Guide](https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/provisioned-throughput)

---

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE) for details.

---

## Acknowledgements

- Azure OpenAI Service team for official pricing data
- Ahmed Geedi for the PTU sizing & throttling prevention best practices document that inspired the Optimization page
- All contributors and testers
- The Azure community

---

**Made with love for the Azure community** — [ptucalc.com](https://www.ptucalc.com)