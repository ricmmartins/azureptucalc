import React from 'react';
import { AlertTriangle, Shield } from 'lucide-react';
import { cn } from '@/lib/utils';
import enhancedModelConfig from '../../enhanced_model_config.json';
import {
  REGION_MODEL_AVAILABILITY, AVAILABILITY_SOURCE, AVAILABILITY_REVIEWED_AT, getRegionsForDeployment
} from '../../regionModelAvailability.js';
import { Label } from '../ui/label';
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from '../ui/select';
import { Disclosure, ExternalLink } from './Primitives';
import { DEPLOYMENT_LABELS } from './format';

const DEPLOYMENTS = [
  {
    id: 'global',
    description: 'Multi-region deployment with automatic failover and load balancing. Best for high availability and global reach. Traffic is routed to the best available region automatically.'
  },
  {
    id: 'dataZone',
    description: 'Geographic-based deployment (US, EU, or APAC) for data residency and compliance requirements. Data is processed inside the selected zone.'
  },
  {
    id: 'regional',
    description: 'Local region deployment, in the regions where the model is offered. Optimal for latency-sensitive applications: processing occurs in a single region.'
  }
];

/** Single-choice list laid out as buttons. The chosen option carries the control's id. */
function DeploymentPicker({ value, offered, onChange }) {
  const listRef = React.useRef(null);
  const enabled = DEPLOYMENTS.filter(({ id }) => offered[id]);
  const handleKeyDown = (event) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const index = enabled.findIndex(({ id }) => id === value);
    const next = enabled[(index + step + enabled.length) % enabled.length].id;
    onChange(next);
    listRef.current?.querySelector(`[data-deployment="${next}"]`)?.focus();
  };
  return (
    <div
      ref={listRef}
      role="listbox"
      aria-orientation="horizontal"
      aria-labelledby="deployment-label"
      onKeyDown={handleKeyDown}
      className="flex gap-1 rounded-lg border border-input bg-field p-[3px]"
    >
      {DEPLOYMENTS.map(({ id }) => {
        const selected = value === id;
        return (
          <button
            key={id}
            type="button"
            role="option"
            id={selected ? 'deployment' : undefined}
            data-deployment={id}
            aria-label={`${DEPLOYMENT_LABELS[id]} Deployment`}
            aria-selected={selected}
            aria-describedby={selected ? 'deployment-help' : undefined}
            disabled={!offered[id]}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(id)}
            className={cn(
              'min-h-11 flex-1 rounded-md px-1.5 py-1 text-[15px] leading-tight transition-colors',
              selected ? 'bg-primary font-semibold text-primary-foreground' : 'hover:bg-accent',
              'disabled:cursor-not-allowed disabled:text-muted-foreground disabled:line-through disabled:hover:bg-transparent'
            )}
          >
            {DEPLOYMENT_LABELS[id]}
          </button>
        );
      })}
    </div>
  );
}

export function DeploymentConfig({
  models, regions, selectedModel, selectedRegion, selectedDeployment, offeredDeployments,
  onModelChange, onRegionChange, onDeploymentChange,
  outputWeight, throughput, retirementDate, listedDeployments, isListed, isGovernment, children
}) {
  const modelConfig = enhancedModelConfig.models[selectedModel];
  const modelName = modelConfig?.name || selectedModel;
  const deployment = DEPLOYMENTS.find(({ id }) => id === selectedDeployment);
  const limits = offeredDeployments[selectedDeployment];
  const listedRegions = isListed ? [] : getRegionsForDeployment(selectedModel, selectedDeployment);

  return (
    <section aria-label="Model and deployment" className="grid gap-5">
      <div id="model-selector" className="kql-model-section">
        <Label htmlFor="kql-model" className="mb-1.5 text-[15px] font-semibold">Model</Label>
        <Select value={selectedModel} onValueChange={onModelChange}>
          <SelectTrigger id="kql-model" aria-describedby="model-help">
            <SelectValue placeholder="Select a model" />
          </SelectTrigger>
          <SelectContent>
            {models.map(model => (
              <SelectItem key={model.id} value={model.id}>{model.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p id="model-help" className="hint">
          {throughput.toLocaleString()} input tokens a minute per PTU. One output token counts as {outputWeight}.
          {retirementDate && <span data-testid="retirement-date"> Scheduled retirement: {retirementDate}.</span>}
        </p>
      </div>

      <div className="region-model-section grid gap-5">
        <div>
          <span id="deployment-label" className="mb-1.5 block text-[15px] font-semibold leading-tight">Deployment type</span>
          <DeploymentPicker value={selectedDeployment} offered={offeredDeployments} onChange={onDeploymentChange} />
          <p id="deployment-help" className="hint">
            {deployment?.description}
            {limits && ` Minimum ${limits.min_ptu} PTUs, in steps of ${limits.increment}.`}
          </p>
          {(!offeredDeployments.dataZone || !offeredDeployments.regional) && (
            <p className="hint" data-testid="deployment-note">
              {modelName} is offered as provisioned only
              for: {Object.keys(offeredDeployments).map(d => DEPLOYMENT_LABELS[d]).join(', ')}.
            </p>
          )}
        </div>

        <div>
          <Label htmlFor="region" className="mb-1.5 text-[15px] font-semibold">Azure region</Label>
          <Select value={selectedRegion} onValueChange={onRegionChange}>
            <SelectTrigger id="region">
              <SelectValue placeholder="Select a region" />
            </SelectTrigger>
            <SelectContent>
              {regions.filter(zone => zone.regions.length > 0).map(zone => (
                <SelectGroup key={zone.zone}>
                  <SelectLabel className="font-semibold">{zone.zone}</SelectLabel>
                  {zone.regions.map(region => (
                    <SelectItem key={region.id} value={region.id}>{region.name}</SelectItem>
                  ))}
                </SelectGroup>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!isListed && (
          <div role="alert" className="notice flex gap-3" data-testid="availability-warning">
            <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
            <p className="min-w-0">
              Microsoft doesn't list {modelName} for {DEPLOYMENT_LABELS[selectedDeployment]} provisioned
              deployments in {REGION_MODEL_AVAILABILITY[selectedRegion]?.displayName || selectedRegion}.
              {listedDeployments.length > 0 && ` Listed here: ${listedDeployments.map(d => DEPLOYMENT_LABELS[d]).join(', ')}.`}
              {listedRegions.length > 0
                ? ` ${DEPLOYMENT_LABELS[selectedDeployment]} is listed in: ${listedRegions.join(', ')}.`
                : ` No region lists it for ${DEPLOYMENT_LABELS[selectedDeployment]} yet.`}
              {' '}<a className="underline" href={AVAILABILITY_SOURCE} target="_blank" rel="noopener noreferrer">Region availability</a> (reviewed {AVAILABILITY_REVIEWED_AT}).
            </p>
          </div>
        )}

        {isGovernment && (
          <div role="status" className="notice-info flex gap-3" data-testid="government-notice">
            <Shield aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
            <div className="min-w-0">
              <p><strong>Government Region Selected</strong> (USGov Cloud, {selectedRegion})</p>
              <p className="mt-1">
                Unless marked Live, the prices shown here are commercial-cloud rates. Enter your Government rates in Custom pricing below.
              </p>
              <p className="mt-1"><strong>Available Models:</strong> This region supports a limited set of models optimized for government workloads.</p>
            </div>
          </div>
        )}
      </div>
      {children}
    </section>
  );
}

/** Rates behind the estimate for the current selection. */
export function CurrentPrices({ selectedModel, selectedDeployment, currentPricing, paygoAvailable, useCustomPricing }) {
  const modelName = enhancedModelConfig.models[selectedModel]?.name || selectedModel;
  const badge = useCustomPricing ? 'Custom'
    : !paygoAvailable ? 'Incomplete'
      : currentPricing.tokenPricing.source === 'live' ? 'Live' : 'Published';
  const official = currentPricing.officialPricing;
  const tokens = currentPricing.tokenPricing;
  return (
    <>
      {!paygoAvailable && (
        <p role="alert" className="notice">
          No complete PAYGO rate is available for this model and deployment.
          Enter verified Standard rates in Custom pricing, or select 100% Priority if available.
          No prices from another model or deployment will be substituted.
        </p>
      )}
      <Disclosure title="Prices and minimums used" value={badge} data-testid="current-prices">
        <div>
          <p className="font-semibold">
            {modelName}, {DEPLOYMENT_LABELS[selectedDeployment]}: {useCustomPricing ? 'Custom Pricing' : paygoAvailable ? 'Published Pricing Available' : 'PAYGO Pricing Unavailable'}
          </p>
          <dl className="rows mt-2 text-[15px]">
            <div><dt>PAYGO input, per 1M tokens</dt><dd>{paygoAvailable ? `$${currentPricing.paygo_input}` : 'Unavailable'}</dd></div>
            <div><dt>PAYGO output, per 1M tokens</dt><dd>{paygoAvailable ? `$${currentPricing.paygo_output}` : 'Unavailable'}</dd></div>
            <div><dt>PTU hourly</dt><dd>${currentPricing.ptu_hourly}</dd></div>
            <div>
              <dt>Monthly reservation, per PTU{official && ` (${official.discount?.monthlyVsHourly ?? 64}% off $${(currentPricing.ptu_hourly * 730).toFixed(0)}/mo on-demand)`}</dt>
              <dd>${currentPricing.ptu_monthly}</dd>
            </div>
            <div>
              <dt>1-year reservation, per PTU{official && ` (${official.discount?.yearlyVsHourly ?? 70}% off, $${(currentPricing.ptu_yearly / 12).toFixed(0)}/mo)`}</dt>
              <dd>${currentPricing.ptu_yearly}</dd>
            </div>
            {official && <div><dt>Deployment multiplier on the US$1 base</dt><dd>{official.multipliers?.deployment || 1}x</dd></div>}
          </dl>
        </div>
        {tokens.context === 'short' && !useCustomPricing && (
          <p className="hint mt-0">
            Short-context, standard PAYGO list prices (USD).
            {tokens.cachedInput > 0 && ` Cached input: $${tokens.cachedInput}/1M, applied through the prompt cache hit rate.`}
            {' '}Long context, cache writes, and Priority Processing are not included in these Standard rates.
            Priority rates are applied separately.
            {' '}<ExternalLink href={tokens.sourceUrl}>Azure pricing source</ExternalLink>
            {tokens.source === 'published'
              ? ` (reviewed ${tokens.verifiedAt} against the Azure Retail Prices API).`
              : ' (current rates supplied by Azure Retail Prices API).'}
          </p>
        )}
        <p className="hint mt-0">
          <strong>Minimum PTU Requirements:</strong> Azure sets a minimum purchase per model to ensure efficient capacity
          allocation and cost-effective service delivery. If your RecommendedPTU from KQL is below the minimum, you'll still
          pay the minimum but benefit from extra burst headroom.
        </p>
      </Disclosure>
    </>
  );
}
