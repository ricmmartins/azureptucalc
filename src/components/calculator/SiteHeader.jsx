import React from 'react';
import { Moon, Sun, RefreshCw } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '../ui/button';
import AccessibilityEnhancements from '../AccessibilityEnhancements';
import { Disclosure } from './Primitives';

const VIEWS = [
  { id: 'calculator', label: 'Calculator' },
  { id: 'optimization', label: 'Optimization' },
  { id: 'reference', label: 'Reference' }
];

export function SiteHeader({
  view, onNavigate, onOpenWizard, onStartTour, theme, onToggleTheme, accessibilityMode, onToggleAccessibility
}) {
  return (
    <header className="border-b">
      <div className="wrap flex flex-wrap items-center gap-x-6 gap-y-2 py-3">
        <a href="#calculator" onClick={onNavigate} className="text-lg font-bold tracking-tight sm:text-xl">
          Microsoft Foundry PTU Calculator
        </a>
        <nav aria-label="Pages" className="-mx-2 flex sm:mx-0">
          {VIEWS.map(({ id, label }) => (
            <a
              key={id}
              href={`#${id}`}
              onClick={onNavigate}
              aria-current={view === id ? 'page' : undefined}
              className={cn(
                'flex min-h-11 items-center rounded-md px-2.5 text-[15px] hover:bg-accent',
                view === id ? 'font-semibold text-primary underline decoration-2 underline-offset-8' : 'text-foreground'
              )}
            >
              {label}
            </a>
          ))}
        </nav>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          <Button variant="outline" size="sm" onClick={onOpenWizard}>Do I Need PTU?</Button>
          <Button variant="outline" size="sm" onClick={onStartTour}>Quick Tour</Button>
          {!accessibilityMode && (
            <AccessibilityEnhancements accessibilityMode={false} onToggleAccessibility={onToggleAccessibility} />
          )}
          <Button
            variant="outline"
            size="sm"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Use light theme' : 'Use dark theme'}
          >
            {theme === 'dark' ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
          </Button>
        </div>
      </div>
      {accessibilityMode && (
        <div className="wrap pb-4">
          <AccessibilityEnhancements accessibilityMode onToggleAccessibility={onToggleAccessibility} />
        </div>
      )}
    </header>
  );
}

const PRICE_STATES = {
  live: ['bg-green-500', 'Live Azure Pricing', 'Real-time pricing data from Azure API (prices.azure.com/api/retail/prices)'],
  outdated: ['bg-orange-500', 'Outdated Pricing', 'Azure API pricing data is outdated - click Refresh Data to update'],
  partial: ['bg-yellow-500', 'Partial Pricing', 'Partial Azure API pricing data available - some models may use fallback pricing'],
  simulated: ['bg-blue-500', 'Development Mode', 'Static pricing data with periodic API validation'],
  static: ['bg-amber-500', 'Static Pricing', 'Static pricing data with periodic API validation']
};

function getPriceState(livePricingData) {
  const timestamp = livePricingData?.timestamp ? new Date(livePricingData.timestamp).getTime() : null;
  const isOld = timestamp && (Date.now() - timestamp) > 6 * 60 * 60 * 1000;
  const isPartial = livePricingData?.total_items < 100;
  if (livePricingData?.source === 'live-simulated') return 'simulated';
  if (livePricingData?.source !== 'live') return 'static';
  if (isOld) return 'outdated';
  return isPartial ? 'partial' : 'live';
}

export function PriceStatus({ livePricingData, pricingStatus, currentPricing, onRefresh }) {
  const [dot, label, description] = PRICE_STATES[getPriceState(livePricingData)];
  const discrepancy = currentPricing.pricingDiscrepancy;
  return (
    <section aria-label="Pricing data status" className="border-b bg-secondary">
      <div className="wrap py-1">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <Disclosure
            className="min-w-0 flex-1 basis-60 border-t-0 [&>summary]:justify-start [&>summary]:gap-2 [&>summary]:py-1 [&>summary>span:first-child]:flex-none"
            title={(
              <span className="flex items-center gap-2 text-[15px]">
                <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', dot)} aria-hidden="true" />
                {label}
              </span>
            )}
            value={<span>Last refreshed: {pricingStatus.lastRefreshed}</span>}
          >
            <div className="grid gap-3 text-[15px]">
              <p>{description}</p>
              <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
                {[
                  ['bg-green-500', 'Live', 'Current Azure API data'],
                  ['bg-orange-500', 'Outdated', 'Data older than 6 hours'],
                  ['bg-yellow-500', 'Partial', 'Incomplete API response'],
                  ['bg-amber-500', 'Static', 'Cached/fallback pricing']
                ].map(([color, name, text]) => (
                  <div key={name} className="flex items-baseline gap-2">
                    <span className={cn('h-2 w-2 shrink-0 rounded-full', color)} aria-hidden="true" />
                    <dt className="font-semibold">{name}:</dt>
                    <dd>{text}</dd>
                  </div>
                ))}
              </dl>
              {currentPricing.tokenPricing?.source === 'live' && discrepancy?.hasDiscrepancy === false && (
                <p className="text-green-700">Pricing Validated: live Azure API prices match cached values.</p>
              )}
            </div>
          </Disclosure>
          <Button variant="outline" size="sm" onClick={onRefresh} disabled={pricingStatus.isLoading}>
            <RefreshCw aria-hidden="true" className={pricingStatus.isLoading ? 'animate-spin' : ''} />
            Refresh Data
          </Button>
        </div>
        {discrepancy?.hasDiscrepancy && (
          <p role="status" data-testid="price-discrepancy" className="notice mb-2">
            <strong>Pricing Discrepancy Detected.</strong>{' '}
            Live Azure API prices differ from cached values by {Math.max(discrepancy.inputDiffPercent, discrepancy.outputDiffPercent)}%.
            {' '}Using live prices for calculations. Cached: ${discrepancy.hardcoded.input}/M input, ${discrepancy.hardcoded.output}/M output.
            {' '}Live: ${discrepancy.live.input}/M input, ${discrepancy.live.output}/M output.
          </p>
        )}
      </div>
    </section>
  );
}

export function SiteFooter() {
  const links = [
    ['https://github.com/ricmmartins/azureptucalc', 'Open Source on GitHub'],
    ['https://github.com/ricmmartins/azureptucalc/blob/main/docs/USER_GUIDE.md', 'User Guide'],
    ['https://github.com/ricmmartins/azureptucalc/blob/main/CHANGELOG.md', 'Changelog'],
    ['https://azure.microsoft.com/en-us/pricing/details/cognitive-services/openai-service/', 'Official Azure Pricing']
  ];
  return (
    <footer className="mt-12 border-t">
      <div className="wrap grid gap-4 py-8 pb-28 text-[15px] min-[861px]:pb-10">
        <nav aria-label="Project links" className="flex flex-wrap gap-x-6 gap-y-2">
          {links.map(([href, label]) => (
            <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="link py-1">{label}</a>
          ))}
        </nav>
        <p className="max-w-[75ch] text-sm text-muted-foreground">
          Pricing estimates are based on publicly available Azure pricing data and may not reflect negotiated rates,
          regional variations, or the latest pricing changes. Always verify with the{' '}
          <a href={links[3][0]} target="_blank" rel="noopener noreferrer" className="link">official Azure pricing page</a>{' '}
          before making purchasing decisions.
        </p>
        <p className="text-sm text-muted-foreground">Made for the Azure community.</p>
      </div>
    </footer>
  );
}
