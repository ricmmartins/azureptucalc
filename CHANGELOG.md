# Changelog

All notable changes to the Microsoft Foundry PTU Calculator are documented in this file.

## [Unreleased] - 2026-12-30

### Added
- **Eight GPT-6 models** with official PTU sizing and PAYGO prices: `gpt-6.3-astra`, `gpt-6.2-sol`, `gpt-6.2-astra`, `gpt-6.1-sol`, `gpt-6.1-terra`, `gpt-6-sol`, `gpt-6-luna`, and `gpt-6-astra`. The selector now lists 27 models.
- **Llama 3.3 70B and five Fireworks models**: Kimi K3, Kimi K3.1 Pro, GLM-5.3, GLM-5.3 Flash, and DeepSeek V4.1 Flash. Output weights come from the Azure `calculateModelCapacity` API, not from the price ratio: GLM-5.3 would be 3.1 by price and is actually 4.
- Deployment types that a model doesn't offer are disabled, and throughput can differ by deployment type (GLM-5.3 is 1,645 TPM/PTU on Global and 1,050 on Data Zone).
- West US 2, West Central US, UK West, and Japan West, where these models are available.
- GPT-6 cached-input weight in PTU sizing: a cached token consumes 0.1 of an input token on GPT-6 and 0.05 from GPT-6.1 on. Up to GPT-5.6 it still consumes nothing.
- Priority prices for `gpt-6-sol` (Global $4/$20, US Data Zone $4.40/$22), and North Europe for GPT-5.5, GPT-5.4, and GPT-5.4 Mini.
- Provisioned availability per region, model, and deployment type, with a warning when the selected combination isn't listed on Microsoft Learn. It replaces a hand-written region map that disagreed with the official tables.
- Dark theme. It follows the system until you choose.
- Scheduled retirement date next to the model selector, when Microsoft publishes one.
- `src/modelCatalog.test.js`, which compares every catalog with the official sizing table.

### Changed
- **New interface.** Results sit next to the inputs and stay in view, with a bar at the bottom on phones. Every option is ranked by monthly cost, and a break-even chart shows where a 1-year PTU starts to pay off. Traffic comes from one of three sources (Log Analytics, no Log Analytics, monthly tokens). Spillover, Priority, and custom pricing are collapsible.
- The Optimization tab is now its own page, available before any traffic is entered. The Advanced tab became the Reference page, which also lists the capacity of every model.
- The "Do I Need PTU?" wizard no longer opens by itself on the first visit. It is in the header, next to the Quick Tour, and has the same look as the calculator.
- Default model is now GPT-6 Sol. It was GPT-4o Mini, which had already been removed from the selector and showed as "UNKNOWN MODEL".
- When P99 TPM is entered, PTUs are sized for the higher of average and P99, the same rule as `RecommendedPTU` in the KQL query. Without an explicit base, spillover reserves for the average.
- Estimated spillover overflow is capped at the total monthly traffic.
- PAYGO rates now live only in `corrected_pricing_data.json`. Two other hard-coded copies were removed.
- Regional PAYGO for GPT-5.x is now shown as unavailable. The previous values were copies of the Data Zone rate: Azure publishes no Regional meter for these models. Enter your own rate in Custom Pricing to compare.
- The onboarding wizard no longer promises 30-70% savings. That figure is the discount of a reservation over hourly PTU, not over PAYGO.
- The max_tokens tool now reports requests per minute. It called that number "concurrent requests".

### Fixed
- **Prices:** GPT-5.4 output is $15, not $10. GPT-5.3 Codex and GPT-5.2 Codex are $1.75/$14 and GPT-5.1 Codex is $1.25/$10, not $2.50/$10. GPT-5.6 Sol is $4/$20 (Priority $8/$40), not $5/$30 ($10/$60). GPT-5.6 Terra has a Data Zone price ($2.20/$13.20).
- **Live prices:** the API lookup returned no complete PAYGO quote for most models, and for others it could pick another model's meter (GPT-4o came back with the price of its May 2024 version). The parser was rewritten around real meter names. The page also reported "Pricing Validated" when no live PAYGO price had been found.
- **Double output weighting:** AvgTPM and P99TPM from the KQL query already include the output weight, and the calculator applied it again, overstating PTUs and spillover. At a 50/50 mix and weight 8, the PTU estimate was 4.5 times too high.
- **Cached input:** the cache hit rate lowered PTU sizing but not PAYGO cost, favoring PTU. Both sides now use it.
- **Minimums:** GPT-5.6 Regional starts at 15 PTUs with increments of 5, not 50/50. GPT-5 Mini Regional starts at 25, not 50.
- The Right-Size Wizard and the max_tokens tool ignored the output weight, and the wizard used the same minimum for every model.
- The Throttling Advisor used sample traffic when no TPM had been entered.
- Break-even utilization was understated when the PTU count entered by hand was smaller than the workload.
- Ctrl/Cmd+R reloads the page again. The app had taken over the shortcut.
- A saved session pointing to a model or region no longer in the catalog falls back to the default.
- Average TPM and P99 TPM labels are now linked to their fields.
- The KQL query read input tokens only from `ProcessedPromptTokens`, which covers OpenAI models. It now also reads `InputTokens`, which covers every Foundry model.
- README showed a KQL query without output weighting and with a placeholder divisor of 50,000 TPM/PTU.

### Removed
- `o3`, retired by Microsoft on November 19, 2026, along with leftover data for `o1`, `o3-mini`, and `o4-mini`.

### Notes
- Recalculate previous analyses for the models and inputs above.
- `gpt-6.1-terra` has official sizing and prices, but no region lists it for provisioned deployments yet. The calculator says so.
- Not covered: long-context billing, cache writes, image models, DeepSeek V3.2 sold by Azure (no published TPM/PTU), and Fireworks models no longer sold per token.
- Llama 3.3 uses a 15-PTU minimum with increments of 5, as returned by the Azure API and the Foundry portal. Microsoft Learn still says 100/100.
- The GLM-5.3 output weight was read for its 1,050 TPM/PTU configuration and assumed to be the same for the Global one.
- Sources, reviewed December 30, 2026: [PTU sizing](https://learn.microsoft.com/azure/foundry/openai/how-to/provisioned-throughput-sizing), [region availability](https://learn.microsoft.com/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure-region-availability), [Fireworks catalog](https://learn.microsoft.com/azure/foundry/how-to/fireworks/fireworks-model-catalog), [Priority processing](https://learn.microsoft.com/azure/foundry/openai/concepts/priority-processing), and the [Azure Retail Prices API](https://learn.microsoft.com/rest/api/cost-management/retail-prices/azure-retail-prices).

## 2026-10-15

### Fixed
- When the live API returned no reservation rates, the calculator used hourly x 730 as the monthly reservation ($730 instead of $260 per Global PTU) and an estimated yearly price that was wrong for Regional. Missing reservation rates now fall back to the published prices, field by field. The wrong value also fed cost comparisons, break-even, and recommendations.
- Updated both generated PTU-sizing KQL queries to recognize `OutputTokens`, `GeneratedTokens`, `GeneratedCompletionTokens`, and `ProcessedCompletionTokens`. Environments exporting output usage under `OutputTokens` no longer return `AvgOutputTPM = 0` solely because of the metric alias.
- Aggregate each output-token alias separately and use the largest per-minute value, preventing duplicate aliases from being added together before output weighting and PTU sizing.
- Centralized the main calculator and wizard on one tested KQL generator so their supported metrics and sizing formula cannot drift independently.
- Source: customer-assessment feedback in [issue #12](https://github.com/ricmmartins/azureptucalc/issues/12) and the [Azure OpenAI monitoring reference](https://learn.microsoft.com/azure/foundry/openai/monitor-openai-reference), reviewed October 15, 2026.

## 2026-09-18

### Added
- Standard/Priority token-mix scenarios with a separately selected Priority share for estimated spillover. Each share applies the same fraction to input and output tokens, not requests; PTU sizing remains unchanged.
- Latency-aware, qualified PAYGO/PTU/spillover recommendations comparing actual available costs rather than utilization thresholds. PTU labels identify the selected reservation term. A lowest-cost Standard primary/overflow option with latency-critical selected produces a review result with null recommended cost and retains its economic cost leader.
- CSV/JSON scenario exports include both shares, latency flag, quote sources/context/dates, weighted rates, Standard and 100% Priority baselines, spillover costs and unavailability reasons, and the shared recommendation. Unavailable costs remain null/N/A rather than zero.
- Preserved both monthly- and 1-year-reservation spillover comparisons in charts, recommendations, and exports. Annual-base and annual-total spillover costs are monthly equivalents; existing monthly-base totals and the shared overflow cost remain unchanged.

### Changed
- Priority uses verified published rates, never arbitrary premiums or cross-deployment substitutes. Zero percent remains Standard; 100% Priority can price without Standard when Priority is available. Unsupported settings block the relevant calculation without silently resetting shares.
- Custom token rates remain Standard-only. Mixed scenarios disclose custom Standard plus published Priority; there is no Priority custom-rate UI in this iteration.
- Priority availability follows [Microsoft Learn](https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/priority-processing), reviewed September 18, 2026: no Regional/EU Data Zone or Luna support; Global Sol/Terra support is verified. Data Zone Sol/Terra prices exist but their absence from the documented availability table keeps these scenarios unavailable.
- Clarified that Priority can downgrade at ramp limits, peak demand, or applicable long-context limits, and that P99-based spillover extrapolation is a planning approximation, not measured monthly traffic or routing validation.
- Savings remain the selected PAYGO cost versus the 1-year PTU reservation monthly equivalent, independent of the recommended strategy. Break-even utilization remains based on monthly reservations and is no longer clipped at 100%.
- Replaced legacy Priority constants in `official_token_pricing.js` with the dedicated `priorityPricing.js` verified-rate and availability module. Long-context billing is not modeled or inferred from short-context rates.

### Fixed
- Added verified short-context standard PAYGO list prices (USD per 1M tokens) for GPT-5.6 Sol (Global $5/$30; Data Zone $5.50/$33), Terra (Global $2/$12), and Luna (Global $0.20/$1.20; Data Zone $0.22/$1.32).
- Removed GPT-4o Mini pricing as a fallback for unknown models and stopped substituting Global prices for deployments without a complete rate. Terra short-context Data Zone is listed as N/A; unlisted Regional PAYGO rates remain unavailable.
- PAYGO calculations now use the same deployment-specific, live, or custom rates displayed in the UI and included in exports.
- Missing PAYGO prices now show an explicit unavailable state and withhold the affected financial comparisons and exports while retaining PTU sizing. Custom prices are no longer labeled official.
- Live quotes must match the selected model, region, deployment, and context tier. GPT-5.6 API meters without explicit short-context identification cannot override published short-context prices.
- Source: [Azure OpenAI pricing](https://azure.microsoft.com/en-us/pricing/details/azure-openai/), reviewed September 18, 2026. The GPT-5.6 Standard baseline excludes long-context, cached-input, cache-write, and Priority prices; selected Priority scenarios use separate verified published prices.
- Exports now use the shared recommendation rather than recomputing contradictory generic advice, and map break-even utilization correctly while preserving valid zero values.
- Spillover base sizing now respects deployment minimums and increments, compares monthly and 1-year reservation terms, and prices estimated overflow with the actual monthly input/output token split.
- Recalculate previous GPT-5.6 financial analyses: the former $0.15/$0.60 fallback understated PAYGO costs and could distort PTU recommendations. The September 14 throughput correction remains unchanged.

## 2026-09-14

### Fixed
- Updated GPT-5.6 Luna from 5,950 to **30,000 input TPM/PTU** and GPT-5.6 Terra from 2,400 to **3,000 input TPM/PTU** across all three model catalogs.
- Preserved the 6x output weight, deployment minimums, and scale increments.
- The corrected parameters apply to calculator sizing, generated KQL, optimization tools, and exported throughput analysis. Previous Luna and Terra estimates may overstate required PTUs and associated costs; regenerate KQL and recalculate saved analyses, especially those with manually entered PTU counts.
- Clarified the displayed throughput unit as **Input TPM per PTU**.
- Source: [Microsoft Learn PTU sizing](https://learn.microsoft.com/azure/foundry/openai/how-to/provisioned-throughput-sizing#deployment-parameters-and-throughput-values-by-model), reviewed September 14, 2026.

## 2026-08-05

### Added
- **GPT-5.6 PTU support** for `gpt-5.6-sol`, `gpt-5.6-terra`, and `gpt-5.6-luna`
- Official Microsoft Learn sizing parameters:
  - Sol: 1,200 input TPM/PTU
  - Terra: 2,400 input TPM/PTU
  - Luna: 5,950 input TPM/PTU
  - Output-to-input ratio: 6 for all three models
  - Global/Data Zone minimum 15 PTUs with 5-PTU increments
  - Regional minimum 50 PTUs with 50-PTU increments
- GPT-5.6 options in the Right-Size Wizard and max_tokens Optimizer

### Changed
- Renamed the product to **Microsoft Foundry PTU Calculator** across the application, documentation, deployment metadata, and exported reports
- Retained Azure OpenAI terminology for service-specific pricing and capacity guidance
- Model selector now keeps newly supported models visible while regional metadata is pending
- Model catalog now lists 14 current PTU-supported models
- Optimization model selectors now consume the same current-model catalog as the main calculator
- User Guide model count and examples now match the current 14-model catalog

### Notes
- PAYGO pricing was not added because the public Azure pricing page does not currently expose numeric GPT-5.6 rates.
- Region lists remain unspecified in local model metadata rather than inferring provisioned availability from standard deployment tables.

### Removed
- Deprecated models from the public selector: GPT-4.1, GPT-4.1 Mini, GPT-4.1 Nano, GPT-4o, GPT-4o Mini, o1, o3-mini, and o4-mini

---

## [2.6.0] - 2026-07-07

### Added
- **Qualification Wizard ("Do I Need PTU?")** — new guided onboarding flow for first-time visitors who don't know what PTU is or whether they need it:
  - 5-step assessment: familiarity level, monthly spend, usage patterns, and priorities
  - Clear recommendation with confidence level (PAYGO, PTU, or Spillover)
  - Contextual PTU education (explains concepts only when relevant to the user)
  - Potential savings percentage displayed on result screen
  - "Do I Need PTU?" button in header for returning users to re-access the wizard
- **Improved first-time experience** — wizard replaces the previous WelcomeModal as the entry point for new visitors

### Changed
- Header now shows two quick-action buttons: "Do I Need PTU?" and "Quick Tour"
- First-time visitor flow: Qualification Wizard → Calculator (previously: Welcome Modal → Calculator)

---

## [2.5.0] - 2026-07-05

### Added
- **User Guide link in footer** — direct link to comprehensive documentation
- **Changelog link in footer** — direct link to this changelog
- **CHANGELOG.md** — this file, tracking all notable changes
- **Improved Quick Tour** — expanded from 7 to 8 steps, now covers the Optimization tab and reorders Export as the final step

### Changed
- Updated README.md with Optimization features, new components in project structure, and acknowledgements
- Updated USER_GUIDE.md with Optimization tab documentation and new references
- Removed all emoji icons from README headings (kept only shields.io badges)
- Updated repo description on GitHub

### Fixed
- Priority Processing model list corrected to match official Microsoft documentation (removed GPT-4.1 Mini and o4-mini which are not officially supported)
- CHANGELOG dates corrected to match actual git history (project started 2025-09-08)
- README Azure OpenAI docs URL updated from `/ai-services/` to `/foundry/`
- Quick Tour card widened from 20rem to 24rem to prevent button text overflow
- "Try with Sample Data" button moved to full-width row to avoid clipping

### Removed
- `.playwright-mcp/` debug logs
- `playwright.config.mjs` (referenced non-existent `./e2e` directory)
- `scripts/` local pricing test utilities

---

## [2.4.0] - 2026-06-30

### Added
- **Optimization tab** — new 4th results tab with 6 PTU throttling prevention features:
  - **429 Risk Score** — real-time circular gauge (0-100) analyzing configuration for throttling risk with prioritized mitigation checklist
  - **max_tokens Concurrency Optimizer** — shows how tightening max_tokens increases effective concurrent capacity
  - **Interactive Leaky Bucket Simulation** — real-time visualization of Azure's rate-limiting algorithm with burst testing
  - **Spillover Architecture Comparison** — side-by-side analysis of PTU→PayGo, PTU→Priority Processing, and APIM AI Gateway patterns
  - **Retry & Backoff Calculator** — configurable retry strategy with exponential backoff + jitter, with code snippets (Python, JS, C#)
  - **Right-Size Wizard** — 4-step guided wizard for workload analysis, model selection, PTU sizing, and applying recommendations
- **Workload Configuration panel** — shared inputs (max_tokens, actual output, prompt tokens, retry/streaming/latency/APIM toggles) at top of Optimization tab

### Fixed
- LeakyBucket simulation no longer adds rejected (429'd) requests to utilization
- RightSizeWizard model keys now match canonical lowercase format (`gpt-5.5` not `GPT-5.5`)
- RightSizeWizard deployment values use correct camelCase format (`dataZone` not `Data Zone`)
- ThrottlingAdvisor no longer shows "Critical Risk" when no data entered yet
- Division by zero guard in LeakyBucket when capacityPerSecond is 0

---

## [2.3.0] - 2026-06-08

### Added
- **GPT-5.5 and GPT-5.4 Mini** PTU model support
- Updated model configuration with latest throughput values

### Fixed
- Critical calculation bugs and data inconsistencies
- Broken Microsoft Learn URLs (`ai-foundry` → `foundry`)
- 5 deferred issues from previous audits

### Changed
- Removed dead code and unused files
- Updated README and User Guide with new models and prompt cache rate feature

---

## [2.2.0] - 2026-04-14 – 2026-04-20

### Added
- Google Analytics (GA4) tracking snippet for usage metrics
- **Model selector in Step 1** — KQL query section now includes model picker
- **Learn-more modal** — full model reference table with TPM/PTU values
- **Foundry diagnostic settings link** — for new deployments needing Log Analytics setup
- Consolidated model selector to Step 1 with read-only badge display in Step 2

### Fixed
- KQL query auto-populates from selected model (both standard and wizard modes)
- Quick Tour updated to match new model-first UI flow
- 22 bugs fixed across 3 comprehensive code audit rounds
- Runtime crash from temporal dead zone in keyboard shortcut refs
- Unicode escape literals replaced with actual characters in modal

---

## [2.1.0] - 2026-04-13

### Added
- **Output token weighting** — Phase 1 implementation for accurate PTU calculations (output tokens cost more than input tokens)

### Fixed
- 10 bugs found during codebase audit
- Calculation accuracy issues in ExportService and App.jsx
- Critical export bugs and gov-region model validation
- 17 medium/low issues from comprehensive code review

---

## [2.0.0] - 2026-02-20 – 2026-03-25

### Added
- **Priority Processing pricing tier** — GA pay-per-token option with SLA-backed latency
- **Interactive Analytics Dashboard** — 4-tab dashboard with cost breakdown, usage patterns, reservation analysis, and Priority Processing comparison
- **Prompt Cache Hit Rate** — factor in Azure's prompt caching to reduce effective input tokens
- **Spillover (hybrid) pricing** — base PTUs + PAYGO overflow strategy
- **Tabbed results layout** — Cost Analysis, Usage Patterns, and Advanced tabs
- **Sticky executive summary** — recommendation, savings, PTUs always visible
- **Welcome Modal & Guided Tour** — onboarding system with interactive walkthrough
- **Live Pricing Data Status** — transparency section showing data source and freshness

### Changed
- Complete README rewrite with accurate feature list and pricing info
- Complete User Guide rewrite with current features and pricing tiers
- Rewrote Interactive Analytics Dashboard with all 4 tabs

### Fixed
- Deep audit: calculation bugs, labels, and pricing consistency
- PAYGO pricing guard: never use incorrect values from live API
- Welcome Modal and Guided Tour text accuracy
- All findings from deep 4-agent code audit
- Break-even analysis and burst pattern detection
- GPT-5 series pricing corrected to match official Azure docs

---

## [1.7.0] - 2025-12-22

### Added
- **GPT-5.1 and GPT-5.2** model support
- Comprehensive production fixes and improvements
- Pricing validation system
- **Live Azure API v2** — Vercel serverless function for Azure Retail Prices API proxy

### Fixed
- PAYG Token Usage section validation
- Input/Output Ratio clarity and documentation
- JSON syntax error in corrected_pricing_data.json
- Vercel build errors resolved

---

## [1.6.0] - 2025-10-27

### Added
- **Azure Government regions** support
- Improved custom pricing for government-specific scenarios

### Fixed
- Government regions model availability per Microsoft documentation
- Government regions warning message and alert icon alignment
- Custom Pricing tooltip for government regions

---

## [1.5.0] - 2025-10-23 – 2025-10-24

### Added
- **GPT-4.1, GPT-4.1-mini, and GPT-4.1-nano** models with correct throughput values
- Comprehensive user guide (docs/USER_GUIDE.md)

### Fixed
- PAYGO pricing for GPT-4.1-nano and GPT-4o to match official Azure pricing

---

## [1.4.0] - 2025-10-09 – 2025-10-14

### Added
- Unit tests (vitest) and E2E scaffold (playwright)
- GPT-5 series reservation and PAYGO entries from MS docs
- GitHub repo link in footer
- Left-aligned help button with modal popup for throughput docs

### Changed
- Open source release cleanup — removed backup files, old tests, unused docs
- Unified README with deployment, usage, and troubleshooting
- Updated CONTRIBUTING.md for open source onboarding

### Fixed
- PTU pricing: global deployment base rate, reservation override, renamed Hybrid to Spillover
- Official PTU fallback rates enforced, global multiplier=1
- Duplicate import and identifier collision in official_token_pricing.js
- PTU monthly/yearly calculations aligned with Azure official pricing

---

## [1.3.0] - 2025-09-30 – 2025-10-02

### Added
- **Export functionality** — CSV and JSON export of analysis results
- **External pricing configuration** — versioned fallback pricing data
- **Interactive Analytics Dashboard** — first implementation
- **Welcome Modal & Guided Tour** — onboarding system with interactive walkthrough
- **User Guide** — first version (docs/USER_GUIDE.md)

### Fixed
- Z-index conflicts between tour controls and modal overlays
- Tour controls positioning restored to top-right corner

---

## [1.2.0] - 2025-09-14 – 2025-09-23

### Added
- **Dynamic pricing with live Azure API** — real-time rates from Azure Retail Prices API
- **API transparency** — shows specific endpoint and data source information
- **Model-specific throughput per PTU** — accurate TPM/PTU values per model
- **Official PTU pricing alignment** — US$1/PTU-hour with accurate discount calculations
- **Model and deployment-specific PTU minimums** — enforced per official sizing table

### Fixed
- Region model counts and Pro Tip formatting
- PAYG costs recalculated using official per-token rates
- Microsoft Learn compliance fixes

---

## [1.1.0] - 2025-09-12

### Added
- **Interactive Analytics Dashboard** — dynamic cost visualization
- **Microsoft Clarity** analytics integration

### Fixed
- Alert spacing with flex layout improvements

---

## [1.0.0] - 2025-09-08

### Added
- Initial release of Azure OpenAI PTU Calculator
- Basic PTU cost comparison (PAYGO vs PTU)
- **KQL query generator** — ready-to-use Log Analytics query for usage data
- **3 deployment types** — Global, Data Zone, and Regional
- **30+ Azure regions** supported
- Footer with Azure community message
- README, CONTRIBUTING.md, and issue templates
- Vercel deployment configuration
- MIT License

---

## Links

- **Live App:** [ptucalc.com](https://www.ptucalc.com)
- **Source:** [github.com/ricmmartins/azureptucalc](https://github.com/ricmmartins/azureptucalc)
- **User Guide:** [docs/USER_GUIDE.md](./docs/USER_GUIDE.md)
- **Issues:** [GitHub Issues](https://github.com/ricmmartins/azureptucalc/issues)
