import React from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '../ui/button';
import { ExternalLink, SectionTitle } from './Primitives';
import { ThroughputTable } from './Throughput';
import { DEPLOYMENT_LABELS, number } from './format';

const SOURCES = {
  'azure-api-live': 'Azure Retail Prices API',
  'service-fallback': 'Service Fallback'
};

export function ReferencePage({
  currentPricing, isRefreshing, onRefresh, calculations, selectedModel, selectedRegion, selectedDeployment, selectionLabel
}) {
  const discount = currentPricing.officialPricing?.discount;
  const ptus = calculations.ptuNeeded;
  const dollars = (value) => `$${number(value, 2)}`;
  return (
    <div className="wrap grid gap-10 py-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Reference</h1>
        <p className="mt-2 max-w-[70ch] text-[17px] text-muted-foreground">
          The rates behind your estimate, where they come from, and when each option tends to fit.
        </p>
      </div>

      <section className="grid gap-5" data-testid="official-rates">
        <SectionTitle hint={`Official PTU rates for ${selectionLabel}, with deployment multipliers and reservation discounts.`}>
          Official PTU Pricing Transparency
        </SectionTitle>
        <div className="grid gap-x-12 gap-y-8 min-[861px]:grid-cols-3">
          <div>
            <h3 className="mb-2 font-semibold">Base Rate Structure</h3>
            <dl className="rows text-[15px]">
              <div><dt>On-demand hourly</dt><dd>US${currentPricing.ptu_hourly}/PTU-hour</dd></div>
              <div><dt>On-demand monthly (730 hrs)</dt><dd>${(currentPricing.ptu_hourly * 730).toFixed(0)}/PTU</dd></div>
              <div><dt>Your region</dt><dd>{selectedRegion}</dd></div>
              <div><dt>Deployment</dt><dd>{DEPLOYMENT_LABELS[selectedDeployment]} ({currentPricing.officialPricing?.multipliers?.deployment || 1}x multiplier)</dd></div>
            </dl>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Reservation Discounts</h3>
            <dl className="rows text-[15px]">
              <div><dt>Monthly reservation, {discount?.monthlyVsHourly || 64}% off on-demand</dt><dd>${currentPricing.ptu_monthly}/PTU/month</dd></div>
              <div><dt>1-year reservation, {discount?.yearlyVsHourly || 70}% off on-demand (${(currentPricing.ptu_yearly / 12).toFixed(0)}/mo)</dt><dd>${currentPricing.ptu_yearly}/PTU/year</dd></div>
              <div><dt>1-year vs monthly</dt><dd>{discount?.yearlyVsMonthly || 15}% additional savings</dd></div>
            </dl>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">{ptus ? `Your Calculations (${number(ptus)} PTUs)` : 'Your Calculations'}</h3>
            {ptus ? (
              <dl className="rows text-[15px]">
                <div><dt>On-demand</dt><dd>{dollars(ptus * currentPricing.ptu_hourly * 730)}/mo</dd></div>
                <div><dt>Monthly reserved</dt><dd>{dollars(ptus * currentPricing.ptu_monthly)}/mo</dd></div>
                <div><dt>1-year reserved</dt><dd>{dollars((ptus * currentPricing.ptu_yearly) / 12)}/mo</dd></div>
                <div>
                  <dt>Annual savings, 1-year vs on-demand</dt>
                  <dd>{dollars((ptus * currentPricing.ptu_hourly * 730 * 12) - (ptus * currentPricing.ptu_yearly))}</dd>
                </div>
              </dl>
            ) : <p className="text-[15px] text-muted-foreground">Enter traffic in the calculator to see totals here.</p>}
          </div>
        </div>
        <p className="hint mt-0 max-w-[80ch]">
          Live rates from Azure Retail Prices API with official reservation overrides. On-demand = hourly × 730 hours/month.
          Monthly reservation and 1-Year reservation are separate Azure commitment tiers. Azure does not offer a 3-year PTU reservation.
        </p>
      </section>

      <section className="grid gap-5 border-t pt-8" data-testid="price-source">
        <SectionTitle>Where prices come from</SectionTitle>
        <div className="grid gap-x-12 gap-y-8 min-[861px]:grid-cols-2">
          <div>
            <dl className="rows text-[15px]">
              <div><dt>Active source</dt><dd>{SOURCES[currentPricing.pricingSource] ?? 'Official Hardcoded Rates'}</dd></div>
              <div><dt>Last fetched</dt><dd>{currentPricing.livePricingTimestamp ? new Date(currentPricing.livePricingTimestamp).toLocaleString() : 'Using bundled data'}</dd></div>
              <div><dt>Cache</dt><dd>3-hour TTL (auto-refresh)</dd></div>
            </dl>
            <Button variant="outline" className="mt-4" onClick={onRefresh} disabled={isRefreshing}>
              <RefreshCw aria-hidden="true" className={isRefreshing ? 'animate-spin' : ''} />
              {isRefreshing ? 'Refreshing...' : 'Refresh Live Pricing'}
            </Button>
          </div>
          <div>
            <h3 className="mb-2 font-semibold">Pricing Priority</h3>
            <ol className="prose-list list-decimal">
              <li><strong>Custom Override:</strong> your own rates, if configured</li>
              <li><strong>Live Azure API:</strong> real-time from <ExternalLink href="https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices">Azure Retail Prices API</ExternalLink></li>
              <li><strong>Official Hardcoded:</strong> curated from Microsoft documentation</li>
              <li><strong>Fallback:</strong> conservative estimates</li>
            </ol>
          </div>
        </div>
      </section>

      <section className="grid gap-5 border-t pt-8" data-testid="guidelines">
        <SectionTitle hint="When to use PAYGO, spillover, or a full PTU reservation, by usage pattern.">PTU Cost-Effectiveness Guidelines</SectionTitle>
        <div className="grid gap-x-12 gap-y-8 min-[861px]:grid-cols-3">
          {[
            ['Stay on PAYGO', [['TPM range', '<10,000 TPM'], ['PTU utilization', '<20% capacity'], ['Why', 'Only pay for actual usage'], ['Cost impact', 'Avoid paying for unused capacity']]],
            ['Consider Spillover Model', [['TPM range', '10,000-30,000 TPM'], ['Strategy', 'Base PTUs + PAYGO overflow'], ['Best for', 'Variable workloads with peaks'], ['Benefits', 'Cost control + scalability']]],
            ['Full PTU Reservation', [['TPM range', '>30,000 TPM sustained'], ['PTU utilization', '>60% capacity'], ['Potential savings', '15-40% vs PAYGO'], ['Best for', 'Predictable, high-volume usage']]]
          ].map(([title, rows]) => (
            <div key={title}>
              <h3 className="mb-2 font-semibold">{title}</h3>
              <dl className="rows text-[15px]">
                {rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
              </dl>
            </div>
          ))}
        </div>
        <div>
          <h3 className="mb-2 font-semibold">Key Decision Factors</h3>
          <ul className="prose-list max-w-[80ch] list-disc">
            <li><strong>Usage Consistency:</strong> PTUs work best for predictable, sustained workloads</li>
            <li><strong>Capacity Planning:</strong> Each PTU provides guaranteed throughput capacity (varies by model)</li>
            <li><strong>Break-Even Point:</strong> Compare the selected Standard/Priority mix with the chosen PTU reservation term; there is no universal utilization threshold.</li>
            <li><strong>Latency Requirements:</strong> Priority has model-specific targets and eligibility conditions. Validate latency and fallback behavior; a cost recommendation does not certify an SLA.</li>
            <li><strong>Growth Projections:</strong> Consider future usage patterns, not just current needs</li>
          </ul>
        </div>
      </section>

      <section className="grid gap-4 border-t pt-8" data-testid="reference-models">
        <SectionTitle hint="PTU capacity and token weights for every supported model.">All PTU-Supported Models</SectionTitle>
        <ThroughputTable selectedModel={selectedModel} />
      </section>
    </div>
  );
}
