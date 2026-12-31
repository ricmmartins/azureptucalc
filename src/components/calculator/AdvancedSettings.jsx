import React from 'react';
import { Download, RefreshCw } from 'lucide-react';
import { getTokenPricing, hasTokenPricing } from '../../official_token_pricing.js';
import { PRIORITY_CAVEAT, PROCESSING_ASSUMPTION, SPILLOVER_ASSUMPTION } from '../../processingRecommendation.js';
import { Button } from '../ui/button';
import { Label } from '../ui/label';
import { TooltipIcon } from '../Tooltip';
import { Disclosure, ExternalLink, Field, SectionTitle } from './Primitives';

export const CUSTOM_PRICING_INTRO = 'Enter your negotiated rates or verified prices when published rates are unavailable. Custom token rates apply to Standard processing only. Priority uses published rates. Cost comparisons and exports use the selected mix of those two sources.';

export function AdvancedSettings({
  openSections, onToggleSection, formData, onInputChange,
  processingInputs, onProcessingChange, isLatencyCritical, onLatencyChange, priorityPricing,
  useCustomPricing, onToggleCustomPricing, customPricing, onCustomPricingChange, onResetCustomPricing, onLoadOfficialPricing,
  officialPricing, isLoadingPrices, selectedModel, selectedDeployment
}) {
  const published = getTokenPricing(selectedModel, selectedDeployment);
  const { priorityShare, spilloverPriorityShare } = processingInputs;
  const sectionProps = (id) => ({ open: openSections[id], onOpenChange: (open) => onToggleSection(id, open) });
  const priceField = (id, field, label, hint, placeholder, step) => (
    <Field
      id={id}
      label={label}
      hint={hint}
      type="number"
      inputMode="decimal"
      min="0"
      step={step}
      placeholder={placeholder}
      value={customPricing[field] ?? ''}
      onChange={(event) => onCustomPricingChange(field, event.target.value)}
    />
  );

  return (
    <section aria-label="More options" className="border-t pt-6">
      <SectionTitle>More options</SectionTitle>
      <div className="mt-2">
        <Disclosure title="Spillover" value={formData.basePTUs > 0 ? `${formData.basePTUs.toLocaleString()} base PTUs` : 'Base sized for the average'} {...sectionProps('spillover')}>
          <Field
            id="basePTUs"
            label="Base PTUs (for Spillover)"
            hint="PTUs you reserve. Leave 0 to reserve for your average traffic."
            type="number"
            inputMode="numeric"
            min="0"
            placeholder="0"
            value={formData.basePTUs}
            onChange={(event) => onInputChange('basePTUs', event.target.value)}
          />
          <div className="grid gap-4 text-[15px]">
            <p>
              Reserve base PTUs for average usage and let burst traffic spill over to PAYGO.
              Best for predictable baselines with occasional bursts (about 2 to 5 times the average).
            </p>
            <ul className="prose-list list-disc">
              <li>Set the base to your AvgPTU or P99PTU from KQL</li>
              <li>Overflow traffic is automatically billed at PAYGO rates</li>
              <li>Works best with a predictable baseline and occasional spikes</li>
            </ul>
            <div className="notice-info">
              <p className="font-semibold">Example</p>
              <p className="mt-1">You need 2 PTUs on average and 8 at peak. Reserve 2 to 3 PTUs and let the extra 5 to 6 use PAYGO. Cost stays under control and scaling is automatic.</p>
              <p className="mt-1 text-sm text-muted-foreground">The example ignores the model's minimum, which the calculator applies.</p>
            </div>
          </div>
        </Disclosure>

        <Disclosure
          title="Priority processing and latency"
          value={[isLatencyCritical && 'Latency-sensitive', `${priorityShare}% Priority`].filter(Boolean).join(', ')}
          {...sectionProps('priority')}
        >
          <div>
            <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold">
              <input id="latencyCritical" type="checkbox" checked={isLatencyCritical} onChange={(event) => onLatencyChange(event.target.checked)} />
              Latency-sensitive workload
            </label>
            <p className="hint mt-0">
              Production does not automatically require Priority. This flag qualifies the recommendation;
              it does not change your selected percentages or guarantee a latency target.
            </p>
          </div>
          <ShareSlider
            id="priorityShare"
            label="PAYGO Priority token share"
            value={priorityShare}
            onChange={(value) => onProcessingChange('priorityShare', value)}
            hint={`${100 - priorityShare}% Standard / ${priorityShare}% Priority`}
          />
          <ShareSlider
            id="spilloverPriorityShare"
            label="Spillover Priority token share"
            value={spilloverPriorityShare}
            onChange={(value) => onProcessingChange('spilloverPriorityShare', value)}
            hint="Applies only to overflow beyond the base PTUs, not the PTU traffic."
          />
          {priorityPricing.available ? (
            <p className="text-[15px]" data-testid="priority-availability">
              Priority rates: ${priorityPricing.input}/1M input and ${priorityPricing.output}/1M output.
              {' '}<ExternalLink href={priorityPricing.sourceUrl}>Published pricing</ExternalLink>
              {' '}(reviewed {priorityPricing.verifiedAt}; {priorityPricing.context} context).
              {useCustomPricing && ' Custom pricing applies to Standard only; Priority uses these published rates.'}
            </p>
          ) : (
            <p role="status" data-testid="priority-availability" className="notice">
              Priority unavailable: {priorityPricing.reason}
              {' '}Keep the shares at 0% for Standard-only estimates, or choose a supported model and location.
            </p>
          )}
          <div className="grid gap-2 text-sm text-muted-foreground">
            <p id="processingAssumption">{PROCESSING_ASSUMPTION}</p>
            <p>{SPILLOVER_ASSUMPTION}</p>
            <p>{PRIORITY_CAVEAT}</p>
          </div>
          <Disclosure title="About Priority Processing" className="border-b">
            <div className="grid gap-4 text-[15px]">
              <p>
                A pay-per-token option with model-specific latency targets and prices. Estimates here exclude long context and cache writes.
              </p>
              <div>
                <h3 className="font-semibold">When to consider it</h3>
                <ul className="prose-list mt-1 list-disc">
                  <li>Latency-sensitive production apps</li>
                  <li>Lower latency without a PTU commitment</li>
                  <li>Variable workloads that need consistent performance</li>
                  <li>Combined with PTU: baseline plus Priority overflow</li>
                </ul>
              </div>
              <div>
                <h3 className="font-semibold">Availability</h3>
                <ul className="prose-list mt-1 list-disc">
                  <li><strong>Models:</strong> varies by model; verify the official pricing page. GPT-5.6 Luna currently lists Priority Processing as N/A.</li>
                  <li><strong>Deployments:</strong> eligible Global Standard and US Data Zone Standard locations; not Regional or EU Data Zone</li>
                  <li><strong>Pricing:</strong> model-specific rates; not a fixed percentage premium over PAYGO</li>
                </ul>
              </div>
              <ExternalLink href="https://learn.microsoft.com/en-us/azure/foundry/openai/concepts/priority-processing">Priority processing on Microsoft Learn</ExternalLink>
            </div>
          </Disclosure>
        </Disclosure>

        <Disclosure
          title="Custom pricing"
          value={useCustomPricing ? 'On' : 'Off'}
          className="custom-pricing-section border-b"
          {...sectionProps('custom')}
        >
          <div>
            <div className="flex min-h-11 items-center gap-3">
              <input type="checkbox" id="customPricing" checked={useCustomPricing} onChange={(event) => onToggleCustomPricing(event.target.checked)} />
              <Label htmlFor="customPricing" className="gap-0.5 text-base font-semibold">
                Use Custom Pricing
                <TooltipIcon term="custom-pricing" />
              </Label>
            </div>
            <p className="hint mt-0">{CUSTOM_PRICING_INTRO}</p>
          </div>
          {useCustomPricing && (
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
              {priceField('customStandardInput', 'paygo_input', 'Standard Input ($/1M tokens)',
                `Published: ${published.available ? `$${published.input}/M` : 'Unavailable'}`, published.input?.toString() ?? 'Enter verified rate', '0.01')}
              {priceField('customStandardOutput', 'paygo_output', 'Standard Output ($/1M tokens)',
                `Published: ${published.available ? `$${published.output}/M` : 'Unavailable'}`, published.output?.toString() ?? 'Enter verified rate', '0.01')}
              {priceField('customPtuHourly', 'ptu_hourly', 'PTU Hourly ($/hour)', 'Official: $1.00/hour base', '1.00', '0.01')}
              {priceField('customPtuMonthly', 'ptu_monthly', 'PTU Monthly ($/month)', `Published: $${officialPricing.ptu_monthly}/month (monthly reservation)`, '260', '1')}
              {priceField('customPtuYearly', 'ptu_yearly', 'PTU Yearly ($/year)', `Published: $${officialPricing.ptu_yearly}/year (1-year reservation)`, '2652', '1')}
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <Button variant="outline" onClick={onLoadOfficialPricing} disabled={isLoadingPrices || !hasTokenPricing(officialPricing.tokenPricing)}>
              {isLoadingPrices ? <RefreshCw aria-hidden="true" className="animate-spin" /> : <Download aria-hidden="true" />}
              Load Official Pricing
            </Button>
            {useCustomPricing && (
              <Button variant="outline" onClick={onResetCustomPricing} disabled={!published.available}>
                Reset to Official Pricing
              </Button>
            )}
          </div>
          <p className="hint mt-0">
            Load Official Pricing copies the prices in use now, live ones included, into the custom fields. Reset uses the published list.
          </p>
        </Disclosure>
      </div>
    </section>
  );
}

function ShareSlider({ id, label, value, onChange, hint }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3">
        <Label htmlFor={id} className="text-[15px] font-semibold">{label}</Label>
        <output htmlFor={id} className="font-bold tabular-nums">{value}%</output>
      </div>
      <input
        id={id}
        type="range"
        min="0"
        max="100"
        step="1"
        className="w-full"
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
        aria-describedby="processingAssumption"
      />
      <p className="hint mt-0">{hint}</p>
    </div>
  );
}
