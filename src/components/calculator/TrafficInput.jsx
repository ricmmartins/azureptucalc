import React from 'react';
import { Copy, Check, AlertCircle } from 'lucide-react';
import { Button } from '../ui/button';
import SmartNumberInput from '../SmartNumberInput';
import { Disclosure, ExternalLink, Field, SectionTitle, Segmented } from './Primitives';

const DIAGNOSTICS_URL = 'https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/monitor-models#configure-diagnostic-settings';

const PATHS = [
  { value: 'logs', label: 'Log Analytics' },
  { value: 'estimate', label: 'No Log Analytics' },
  { value: 'monthly', label: 'Monthly tokens' }
];

// Fields that belong to each path, used to flag values that count while their path is hidden
const PATH_FIELDS = {
  logs: ['avgTPM', 'p99TPM', 'maxTPM', 'avgInputTPM', 'avgOutputTPM', 'avgPTU', 'p99PTU', 'maxPTU', 'recommendedPTU'],
  estimate: ['avgInputTPM', 'avgOutputTPM', 'p99TPM'],
  monthly: ['inputTokensMonthly', 'outputTokensMonthly']
};
const FIELD_NAMES = {
  avgTPM: 'average TPM', p99TPM: 'P99 TPM', maxTPM: 'max TPM', avgInputTPM: 'input TPM', avgOutputTPM: 'output TPM',
  avgPTU: 'average PTU', p99PTU: 'P99 PTU', maxPTU: 'max PTU', recommendedPTU: 'recommended PTU',
  inputTokensMonthly: 'monthly input tokens', outputTokensMonthly: 'monthly output tokens'
};

export function TrafficInput({
  path, onPathChange, formData, onInputChange, onClearFields, kqlQuery, onCopyQuery, onShowThroughput,
  outputWeight, modelName, tpmSourceLabel, validationWarnings
}) {
  const [copied, setCopied] = React.useState(false);
  const numberField = (id, label, hint, extra = {}) => (
    <Field
      key={id}
      id={id}
      label={label}
      hint={hint}
      type="number"
      inputMode="decimal"
      min="0"
      placeholder="0"
      value={formData[id]}
      onChange={(event) => onInputChange(id, event.target.value)}
      {...extra}
    />
  );
  const tpmField = (id, label, hint, tooltip) => (
    <Field id={id} label={label} hint={hint} tooltip={tooltip}>
      <SmartNumberInput id={id} value={formData[id]} onChange={(value) => onInputChange(id, value)} placeholder="0" />
    </Field>
  );
  const hiddenFields = [...new Set(Object.values(PATH_FIELDS).flat())]
    .filter((field) => !PATH_FIELDS[path].includes(field) && formData[field] > 0);

  const copyQuery = async () => {
    if (!await onCopyQuery()) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  return (
    <section aria-label="Traffic" className="grid gap-5 border-t pt-6">
      <SectionTitle hint="Pick the source you have. You can combine them: monthly token counts win for pay-as-you-go cost.">
        Get Your Token Data
      </SectionTitle>
      <Segmented label="Where your traffic numbers come from" options={PATHS} value={path} onChange={onPathChange} />

      {path === 'logs' && (
        <div className="grid min-w-0 gap-5" data-testid="path-logs">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center justify-between gap-3">
              <h3 className="text-[15px] font-semibold">Query for {modelName}</h3>
              <Button variant="outline" size="sm" onClick={copyQuery}>
                {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                {copied ? 'Copied' : 'Copy query'}
              </Button>
            </div>
            <pre
              tabIndex={0}
              aria-label="KQL query"
              className="max-h-60 overflow-auto rounded-lg border bg-field p-3 text-[13px] leading-normal"
            ><code>{kqlQuery}</code></pre>
            <p className="hint">
              Run it in your Log Analytics workspace and copy the results into the fields below. New Foundry deployment?{' '}
              <ExternalLink href={DIAGNOSTICS_URL}>Turn on diagnostic settings first</ExternalLink>.
            </p>
          </div>
          <div>
            <Disclosure title="How to use this query">
              <ol className="prose-list list-decimal">
                <li>
                  First, configure diagnostic settings on your Foundry resource to send logs to a Log Analytics workspace.{' '}
                  <ExternalLink href={DIAGNOSTICS_URL}>Setup instructions on Microsoft Learn</ExternalLink>
                </li>
                <li>Open your Log Analytics workspace in the Azure portal.</li>
                <li>Paste and run the query above.</li>
                <li>Review the results: AvgTPM, P99TPM, MaxTPM, and RecommendedPTU, plus average input and output.</li>
                <li>Enter the RecommendedPTU value for your resource, and the other values, in the fields below.</li>
              </ol>
              <dl className="grid gap-3 text-[15px]">
                {[
                  ['Fine-grained binning', 'Aggregates token counts per minute to expose bursts and usage patterns.'],
                  ['Peak statistics', 'Captures max and P99 tokens per minute (TPM) to size for bursts effectively.'],
                  ['Dual PTU estimate', 'Computes PTUs from both average and peak, provisioning to the higher value.'],
                  ['RecommendedPTU', 'The optimal value to cover bursts without large over-allocation.']
                ].map(([term, text]) => (
                  <div key={term}><dt className="font-semibold">{term}</dt><dd className="text-muted-foreground">{text}</dd></div>
                ))}
              </dl>
            </Disclosure>
            <div className="border-t pt-3">
              <Button variant="outline" size="sm" onClick={onShowThroughput} className="h-auto whitespace-normal py-2 text-left">
                Learn more about throughput per PTU &amp; KQL Analysis
              </Button>
            </div>
          </div>
          <div className="usage-inputs-section grid gap-5">
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-3 min-[420px]:[&_label]:min-h-10 min-[420px]:[&_label]:items-end">
              {tpmField('avgTPM', 'Average TPM', 'AvgTPM, output-weighted', 'tpm')}
              {tpmField('p99TPM', 'P99 TPM', 'P99TPM, sets the PTU size', 'p99')}
              {numberField('maxTPM', 'Max TPM', 'MaxTPM, absolute peak')}
            </div>
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
              {numberField('avgInputTPM', 'Avg Input (Prompt) TPM', 'AvgInputTPM')}
              {numberField('avgOutputTPM', 'Avg Output (Completion) TPM', 'AvgOutputTPM')}
            </div>
            <WeightNote modelName={modelName} outputWeight={outputWeight} tpmSourceLabel={tpmSourceLabel} />
            {formData.avgTPM > 0 && formData.avgInputTPM === 0 && formData.avgOutputTPM === 0 && (
              <p className="notice">
                <strong>Using estimated split:</strong> AvgTPM from the KQL query already includes the {outputWeight}× output weight.
                Input and output are recovered from it with the input/output ratio ({Math.round(formData.inputOutputRatio * 100)}% input / {Math.round((1 - formData.inputOutputRatio) * 100)}% output)
                to price PAYGO. For a more accurate result, provide separate input and output TPM above or adjust the ratio below.
              </p>
            )}
            <div>
              <h3 className="text-[15px] font-semibold">PTU values from the query (optional)</h3>
              <p className="hint mb-3">A value here replaces the size calculated from TPM. Recommended wins, then max, P99 and average.</p>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {numberField('avgPTU', 'Average PTU', 'AvgPTU')}
                {numberField('p99PTU', 'P99 PTU', 'P99PTU, for bursts')}
                {numberField('maxPTU', 'Max PTU', 'MaxPTU')}
                {numberField('recommendedPTU', 'Recommended', 'RecommendedPTU', { tooltip: 'ptu' })}
              </div>
            </div>
          </div>
        </div>
      )}

      {path === 'estimate' && (
        <div className="grid min-w-0 gap-5" data-testid="path-estimate">
          <p className="text-[15px]">
            <strong>Minimum Information Needed:</strong> just your estimated monthly token usage or API call volume.
          </p>
          <div className="grid gap-5 sm:grid-cols-2">
            <div>
              <h3 className="font-semibold">Estimation methods</h3>
              <ul className="prose-list mt-2 list-disc">
                <li><strong>API Bills:</strong> check your current Azure OpenAI monthly costs</li>
                <li><strong>Usage Logs:</strong> review your application's API call frequency</li>
                <li><strong>Business Metrics:</strong> estimate based on users, requests, or documents processed</li>
                <li><strong>Conservative Estimate:</strong> start with lower numbers and adjust upward</li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold">Typical ranges</h3>
              <dl className="rows mt-2 text-[15px]">
                <div><dt>Light: small apps, prototypes</dt><dd>1,000-10,000 TPM</dd></div>
                <div><dt>Medium: production apps, moderate scale</dt><dd>10,000-50,000 TPM</dd></div>
                <div><dt>Heavy: enterprise, high volume</dt><dd>50,000+ TPM</dd></div>
              </dl>
            </div>
          </div>
          <div className="grid gap-4">
            <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-3 min-[420px]:[&_label]:min-h-10 min-[420px]:[&_label]:items-end">
              {numberField('avgInputTPM', 'Avg Input (Prompt) TPM', 'Estimated average')}
              {numberField('avgOutputTPM', 'Avg Output (Completion) TPM', 'Estimated average')}
              {tpmField('p99TPM', 'P99 TPM', 'Your peak, output-weighted', 'p99')}
            </div>
            <WeightNote modelName={modelName} outputWeight={outputWeight} tpmSourceLabel={tpmSourceLabel} />
          </div>
          <div>
            <h3 className="font-semibold">How to fill it in</h3>
            <ol className="prose-list mt-2 list-decimal">
              <li>Estimate your <strong>average input and output tokens per minute</strong> separately and enter them above. The calculator applies the output weight.</li>
              <li>For bursts, compute input + ({outputWeight} × output), multiply by 2-5x depending on your spikes, and enter it in P99 TPM.</li>
              <li>Leave the PTU fields under Log Analytics at 0: the calculator sizes for the higher of average and P99.</li>
              <li>Adjust Monthly Active Minutes based on your actual usage hours.</li>
            </ol>
            <p className="hint">Start conservative with your estimates. You can always scale up PTU reservations later, but it's harder to scale down.</p>
          </div>
        </div>
      )}

      {path === 'monthly' && (
        <div className="grid min-w-0 gap-5" data-testid="path-monthly">
          <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2">
            {numberField('inputTokensMonthly', 'Monthly Input Tokens', 'Total input tokens per month')}
            {numberField('outputTokensMonthly', 'Monthly Output Tokens', 'Total output tokens per month')}
          </div>
          <Disclosure title="When to use monthly counts, and what takes priority" className="border-b">
            <ul className="prose-list list-disc">
              <li>You don't have Azure Log Analytics data available</li>
              <li>You know exact input/output token consumption from your app</li>
              <li>You want precise PAYG cost calculations instead of TPM estimates, especially with uneven input/output patterns</li>
            </ul>
            <ol className="prose-list list-decimal">
              <li><strong>Monthly token counts:</strong> if you enter them, these exact values are used for the PAYG calculation, even when TPM is also filled in</li>
              <li><strong>TPM + ratio:</strong> if token counts are blank but you have TPM values, tokens are estimated with the input/output ratio</li>
              <li><strong>No data:</strong> if neither is provided, PAYG cost will be $0</li>
            </ol>
          </Disclosure>
        </div>
      )}

      {hiddenFields.length > 0 && (
        <div role="status" className="notice-info flex flex-wrap items-center justify-between gap-3" data-testid="hidden-inputs">
          <p className="min-w-0 flex-1 basis-56">
            Also counted from the other tabs: {hiddenFields.map((field) => `${FIELD_NAMES[field]} ${formData[field].toLocaleString()}`).join(', ')}.
          </p>
          <Button variant="outline" size="sm" onClick={() => onClearFields(hiddenFields)}>Clear them</Button>
        </div>
      )}

      <div className="grid gap-4">
        <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-3 min-[420px]:[&_label]:min-h-10 min-[420px]:[&_label]:items-end">
          {numberField('monthlyMinutes', 'Monthly Active Minutes', '43,800 is all month', { placeholder: '43800' })}
          {numberField('cacheRate', 'Prompt Cache Hit Rate', `0 to 1. Now ${Math.round(formData.cacheRate * 100)}% of input`, { step: '0.05', max: '1', tooltip: 'cache-rate' })}
          {numberField('inputOutputRatio', 'Input/Output Ratio', '0 to 1. Input share of all tokens', { step: '0.01', max: '1', placeholder: '0.5', tooltip: 'input-output-ratio' })}
        </div>
        <Disclosure title="Choosing the cache rate and ratio">
          <div className="grid gap-5 text-[15px] sm:grid-cols-2">
            <div>
              <h3 className="font-semibold">Prompt cache hit rate</h3>
              <p className="mt-1 text-muted-foreground">Fraction of input tokens served from cache. Lowers both PTU sizing and PAYGO cost.</p>
              <ul className="mt-2 grid gap-1">
                <li><strong>0</strong>: no caching (default)</li>
                <li><strong>0.5</strong>: 50% cache hits (typical with system prompts)</li>
                <li><strong>0.8</strong>: 80% cache hits (heavy prompt reuse)</li>
              </ul>
            </div>
            <div>
              <h3 className="font-semibold">Input/output ratio</h3>
              <p className="mt-1 text-muted-foreground">Input tokens as a share of all tokens. Used only when a combined TPM is all you have.</p>
              <ul className="mt-2 grid gap-1">
                <li><strong>0.5</strong>: 50/50 split (balanced chat)</li>
                <li><strong>0.7-0.9</strong>: document or data analysis, classification, summarization</li>
                <li><strong>0.2-0.4</strong>: content or code generation, creative writing</li>
              </ul>
              <p className="mt-2 text-muted-foreground">Input and output prices differ by model and deployment, so the split changes the PAYGO cost.</p>
            </div>
          </div>
        </Disclosure>
      </div>

      {validationWarnings.length > 0 && (
        <div role="alert" className="notice flex gap-3" data-testid="ptu-validation">
          <AlertCircle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0" />
          <div className="min-w-0">
            <strong>PTU Input Validation:</strong>
            <ul className="mt-1 list-disc pl-5">
              {validationWarnings.flatMap(({ field, warnings }) => warnings.map((message) => (
                <li key={`${field}-${message}`}><strong>{field}:</strong> {message}</li>
              )))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}

function WeightNote({ modelName, outputWeight, tpmSourceLabel }) {
  return (
    <p className="hint mt-0">
      <strong>Output weight:</strong> for {modelName}, 1 output token counts as {outputWeight} input tokens toward PTU utilization.
      {tpmSourceLabel}
    </p>
  );
}
