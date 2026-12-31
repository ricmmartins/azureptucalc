import React from 'react';
import { Button } from '../ui/button';
import LeakyBucketVisualization from '../LeakyBucketVisualization';
import MaxTokensOptimizer from '../MaxTokensOptimizer';
import RetryCalculator from '../RetryCalculator';
import RightSizeWizard from '../RightSizeWizard';
import SpilloverComparison from '../SpilloverComparison';
import ThrottlingAdvisor from '../ThrottlingAdvisor';
import { Field, SectionTitle } from './Primitives';

// Shown until the calculator has traffic to size
const EXAMPLE_PTUS = 50;

const TOOLS = [
  ['throttling', '429 risk score'],
  ['max-tokens', 'max_tokens'],
  ['leaky-bucket', 'Leaky bucket'],
  ['spillover-patterns', 'Spillover patterns'],
  ['retry', 'Retry'],
  ['right-size', 'Right-size wizard']
];

export function OptimizationPage({
  inputs, onChange, state, calculations, basePTUs, throughput, priorityPricing,
  selectedModel, selectedDeployment, selectionLabel, ptuHourlyRate, onApply
}) {
  const [applied, setApplied] = React.useState(null);
  const priced = state === 'ready' || state === 'updating';
  const ptuCount = calculations.ptuNeeded || EXAMPLE_PTUS;

  const tokenField = (id, field, label, fallback) => (
    <Field
      id={id}
      label={label}
      type="number"
      inputMode="numeric"
      min={1}
      max={128000}
      value={inputs[field]}
      onChange={(event) => onChange({ [field]: Math.max(1, Number(event.target.value) || fallback) })}
    />
  );
  const flag = (field, label) => (
    <label className="flex min-h-11 cursor-pointer items-center gap-3">
      <input type="checkbox" checked={inputs[field]} onChange={(event) => onChange({ [field]: event.target.checked })} />
      {label}
    </label>
  );

  return (
    <div className="wrap grid grid-cols-1 gap-8 py-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Get more from your PTUs</h1>
        <p className="mt-2 max-w-[70ch] text-[17px] text-muted-foreground">
          Prevent 429 errors and check that a deployment is the right size. The tools start from your calculator inputs.
        </p>
      </div>

      <div className="notice-info flex flex-wrap items-center justify-between gap-3" data-testid="optimization-context">
        <p className="min-w-0 flex-1 basis-64">
          {priced
            ? <><strong>{ptuCount.toLocaleString()} PTUs</strong> for {selectionLabel}, from your traffic.</>
            : state === 'unavailable' && calculations.ptuNeeded
              ? <><strong>{ptuCount.toLocaleString()} PTUs</strong> for {selectionLabel}. This scenario has no token price, so peak traffic is not loaded and the risk score covers the request shape only.</>
              : <>No traffic entered yet. The tools use an example of {EXAMPLE_PTUS} PTUs on {selectionLabel}, with no peak load.</>}
        </p>
        <Button variant="outline" size="sm" asChild><a href="#calculator">Edit traffic</a></Button>
      </div>

      <nav aria-label="Tools on this page" className="flex flex-wrap gap-x-5 gap-y-1">
        {TOOLS.map(([id, label]) => (
          <button key={id} type="button" className="link min-h-10 text-[15px]" onClick={() => document.getElementById(id)?.scrollIntoView()}>
            {label}
          </button>
        ))}
      </nav>

      <section aria-label="Workload configuration" className="optimization-section grid gap-5 border-t pt-6">
        <SectionTitle hint="Your request shape and setup. They feed the risk score and the spillover comparison.">Workload Configuration</SectionTitle>
        <div className="grid gap-4 sm:grid-cols-3">
          {tokenField('opt-max-tokens', 'maxTokens', 'max_tokens setting', 4096)}
          {tokenField('opt-output-tokens', 'actualOutputTokens', 'Actual avg output tokens', 200)}
          {tokenField('opt-prompt-tokens', 'promptTokens', 'Avg prompt tokens', 500)}
        </div>
        <div className="flex flex-wrap gap-x-8">
          {flag('hasRetryLogic', 'Has retry logic')}
          {flag('isStreamingWorkload', 'Streaming workload')}
          {flag('isLatencyCritical', 'Latency critical')}
          {flag('hasAPIM', 'Has APIM Gateway')}
        </div>
      </section>

      <div id="throttling">
        <ThrottlingAdvisor
          ptuCount={ptuCount}
          tokensPerPTU={throughput}
          avgTPM={calculations.normalizedAvgTPM || 0}
          p99TPM={calculations.normalizedP99TPM || 0}
          maxTokens={inputs.maxTokens}
          actualOutputTokens={inputs.actualOutputTokens}
          promptTokens={inputs.promptTokens}
          burstRatio={calculations.burstRatio || undefined}
          hasRetryLogic={inputs.hasRetryLogic}
          hasSpillover={basePTUs > 0}
          priorityAvailable={priorityPricing.available}
          usagePattern={calculations.usagePattern || 'Steady'}
        />
      </div>
      <div id="max-tokens">
        <MaxTokensOptimizer ptuCount={ptuCount} selectedModel={selectedModel} throughputPerPTU={throughput} />
      </div>
      <div id="leaky-bucket">
        <LeakyBucketVisualization ptuCount={ptuCount} tokensPerPTU={throughput} selectedModel={selectedModel} />
      </div>
      <div id="spillover-patterns">
        <SpilloverComparison
          burstRatio={calculations.burstRatio || 1.0}
          isStreamingWorkload={inputs.isStreamingWorkload}
          hasAPIM={inputs.hasAPIM}
          isLatencyCritical={inputs.isLatencyCritical}
          priorityAvailable={priorityPricing.available}
          priorityUnavailableReason={priorityPricing.reason}
        />
      </div>
      <div id="retry"><RetryCalculator /></div>
      <div id="right-size" className="grid gap-4">
        <RightSizeWizard
          selectedModel={selectedModel}
          selectedDeployment={selectedDeployment}
          ptuHourlyRate={ptuHourlyRate}
          onApply={(result) => {
            onApply(result);
            setApplied(result);
          }}
        />
        {applied?.ptuCount > 0 && (
          <div role="status" className="notice-info flex flex-wrap items-center justify-between gap-3" data-testid="applied-note">
            <p className="min-w-0 flex-1 basis-56">
              Applied to the calculator: {applied.ptuCount} recommended PTUs and {applied.basePTUs || 0} base PTUs for spillover.
            </p>
            <Button size="sm" asChild><a href="#calculator">See the result</a></Button>
          </div>
        )}
      </div>
    </div>
  );
}
