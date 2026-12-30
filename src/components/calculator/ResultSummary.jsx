import React from 'react';
import { AlertTriangle, Copy, Check, Download } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getPaygoLabel } from '../../processingRecommendation.js';
import { BreakEvenChart } from './BreakEvenChart';
import { yearlyCostAtScale } from './breakEven.js';
import { getHeadline, getOptions } from './results.js';
import { number, usd, usdShort } from './format';
import { Button } from '../ui/button';

const Panel = React.forwardRef(function Panel({ className, ...props }, ref) {
  return <div ref={ref} className={cn('on-panel rounded-[14px] bg-panel p-5 text-white sm:p-8', className)} {...props} />;
});

/** Keeps a panel taller than the window reachable: it sticks by its bottom edge instead of its top. */
function useStickyTop() {
  const ref = React.useRef(null);
  React.useEffect(() => {
    const element = ref.current;
    const update = () => {
      element.style.top = `${Math.min(16, window.innerHeight - element.offsetHeight - 16)}px`;
    };
    const observer = new ResizeObserver(update);
    observer.observe(element);
    window.addEventListener('resize', update);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', update);
    };
  }, []);
  return ref;
}

export function ResultSummary({
  state, calculations, scenarioReason, sizedPTU, processingInputs, selectionLabel,
  onUseSample, onExportCSV, onExportJSON, notice
}) {
  const ref = useStickyTop();
  return (
    <section id="results" ref={ref} aria-label="Results" className="grid min-w-0 gap-6 min-[861px]:sticky">
      {state === 'empty' && (
        <Panel>
          <h2 className="text-3xl font-bold leading-tight tracking-tight sm:text-4xl">Enter your traffic to see the answer</h2>
          <p className="mt-3 max-w-[56ch] text-[17px] text-white/85">
            You get a recommendation, the PTUs you need, the cost of every option, your usage pattern, and charts.
          </p>
          <Button variant="outline" className="mt-6 border-white/60 bg-transparent text-white hover:bg-white/10 hover:text-white" onClick={onUseSample}>
            Try sample traffic
          </Button>
        </Panel>
      )}
      {state === 'unavailable' && (
        <Panel>
          <h2 className="text-3xl font-bold leading-tight tracking-tight">Cost comparison unavailable</h2>
          <p role="alert" className="mt-3 text-[17px]">
            {scenarioReason} Adjust the selected Priority share or model/location. Missing Standard rates can be supplied through Custom Pricing.
          </p>
          <p className="mt-3 text-white/85">
            Savings, recommendations, charts and exports are withheld for this unavailable scenario. No unrelated price is substituted.
          </p>
          <p className="mt-3" data-testid="sizing-only">
            <strong>PTU sizing:</strong> {sizedPTU ?? 'Calculating...'} PTUs. Throughput sizing does not require token prices.
          </p>
        </Panel>
      )}
      {state === 'error' && (
        <Panel><p role="alert">{calculations.exportError || 'Calculation unavailable. Please check the workload inputs.'}</p></Panel>
      )}
      {state === 'loading' && (
        <Panel><h2 className="text-3xl font-bold tracking-tight" role="status">Calculating...</h2></Panel>
      )}
      {(state === 'ready' || state === 'updating') && (
        <Answer
          calculations={calculations}
          updating={state === 'updating'}
          processingInputs={processingInputs}
          selectionLabel={selectionLabel}
          onExportCSV={onExportCSV}
          onExportJSON={onExportJSON}
        />
      )}
      {notice && <p role="alert" className="notice">{notice}</p>}
    </section>
  );
}

function Answer({ calculations, updating, processingInputs, selectionLabel, onExportCSV, onExportJSON }) {
  const [copied, setCopied] = React.useState(false);
  const details = calculations.recommendationDetails;
  const yearlyCostAt = React.useCallback((scale) => yearlyCostAtScale(calculations, scale), [calculations]);
  const savings = calculations.monthlySavings || 0;
  const options = getOptions(calculations, processingInputs);
  const maxCost = Math.max(...options.map(({ cost }) => cost), 1);

  const copyResults = () => navigator.clipboard.writeText(JSON.stringify(calculations, null, 2)).then(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }).catch((error) => console.error('Failed to copy results:', error));

  const facts = [
    [details.monthlyCost == null ? 'Pending latency review' : usdShort(details.monthlyCost), 'Recommended cost a month'],
    [number(calculations.ptuNeeded), 'PTUs needed'],
    [`${((calculations.utilizationRate || 0) * 100).toFixed(1)}%`, 'PTU utilization'],
    [usdShort(Math.abs(savings)), savings >= 0 ? '1-Year PTU Savings vs Selected PAYGO' : 'Selected PAYGO Advantage vs 1-Year PTU']
  ];

  return (
    <div className="grid min-w-0 gap-6" aria-busy={updating}>
      <Panel className="recommendation-section">
        <p className="text-[15px] text-white/85">{selectionLabel}</p>
        <h2 className="mt-1 text-balance text-3xl font-bold leading-[1.08] tracking-tight sm:text-[40px]" aria-live="polite">
          {getHeadline(calculations)}
        </h2>
        <p className="mt-3 flex items-start gap-2 text-[17px] font-semibold" data-testid="recommendation">
          {details.requiresReview && <AlertTriangle aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[#ffd77a]" />}
          <span>Recommended: {calculations.recommendation}</span>
        </p>
        <p className="mt-1 max-w-[62ch] text-[15px] text-white/85" data-testid="recommendation-reason">{calculations.recommendationReason}</p>
        <dl className="mb-4 mt-5 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-[auto_auto_auto_1fr]">
          {facts.map(([value, label]) => (
            <div key={label} className="flex min-w-0 flex-col">
              <dt className="order-2 max-w-[22ch] text-sm leading-tight text-[color:var(--panel-mut)]">{label}</dt>
              <dd className={cn('font-bold tabular-nums tracking-tight', value.length > 12 ? 'text-lg' : 'text-2xl sm:text-[27px]')}>{value}</dd>
            </div>
          ))}
        </dl>
        {calculations.monthlyPaygoCost > 0
          ? <BreakEvenChart paygoCost={calculations.monthlyPaygoCost} yearlyCostAt={yearlyCostAt} />
          : calculations.monthlyTokens === 0 && (
            <p className="text-[15px]">Pay-as-you-go shows $0 because only PTU or peak values were entered. Add average TPM or monthly tokens for a fair comparison.</p>
          )}
      </Panel>

      <div className="cost-cards-section">
        <h2 className="text-xl font-bold tracking-tight">Every option, per month</h2>
        <ul className="mt-3 grid gap-3">
          {options.map((option) => (
            <li key={option.id} data-testid={`option-${option.id}`} className={cn('grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-1', option.best && 'font-bold')}>
              <span className="leading-snug">
                {option.name}{' '}
                <small className="text-sm font-normal text-muted-foreground">{option.detail}</small>
              </span>
              <span className="tabular-nums" data-testid={option.id === 'paygo' ? 'selected-paygo-cost' : undefined}>{usd(option.cost)}</span>
              <span aria-hidden="true" className="col-span-2 h-2.5 overflow-hidden rounded-[3px] bg-field">
                <span
                  className={cn('block h-full rounded-[3px]', option.best ? 'bg-primary' : 'bg-[hsl(var(--bar))]')}
                  style={{ width: `${Math.max(0.6, (option.cost / maxCost) * 100)}%` }}
                />
              </span>
            </li>
          ))}
        </ul>
        {calculations.hybridTotalCost == null && (
          <p className="hint">Spillover is not in this list because its overflow has no price. See the cost breakdown.</p>
        )}
      </div>

      <div className="export-section flex flex-wrap gap-3">
        <Button variant="outline" onClick={onExportCSV} disabled={updating}><Download aria-hidden="true" />Export as CSV</Button>
        <Button variant="outline" onClick={onExportJSON} disabled={updating}><Download aria-hidden="true" />Export as JSON</Button>
        <Button variant="outline" onClick={copyResults} disabled={updating}>
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}{copied ? 'Copied' : 'Copy Results'}
        </Button>
      </div>
    </div>
  );
}

/** Answer pinned to the bottom of small screens until the results are in view. */
export function ResultBar({ state, calculations, sizedPTU, processingInputs }) {
  const [resultsVisible, setResultsVisible] = React.useState(false);
  React.useEffect(() => {
    const target = document.getElementById('results');
    if (!target) return undefined;
    const observer = new IntersectionObserver(([entry]) => setResultsVisible(entry.isIntersecting || entry.boundingClientRect.top < 0), { rootMargin: '0px 0px -90px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, []);

  if (state === 'empty' || resultsVisible) return null;
  const ready = state === 'ready' || state === 'updating';
  const cost = ready ? calculations.recommendationDetails.monthlyCost : null;
  return (
    <a
      href="#results"
      onClick={(event) => {
        event.preventDefault();
        document.getElementById('results')?.scrollIntoView();
      }}
      data-testid="result-bar"
      className="on-panel fixed inset-x-0 bottom-0 z-30 flex items-center gap-3 bg-panel px-4 pb-[calc(10px+env(safe-area-inset-bottom,0px))] pt-2.5 text-white min-[861px]:hidden"
    >
      <span className="min-w-0 flex-1">
        <b className="block truncate leading-tight">
          {ready ? getHeadline(calculations) : state === 'unavailable' ? 'No price for this scenario' : 'Calculating...'}
        </b>
        <span className="block truncate text-sm text-white/85">
          {ready
            ? cost == null ? `Latency review. ${getPaygoLabel(processingInputs.priorityShare)}: ${usdShort(calculations.monthlyPaygoCost)}` : `${usdShort(cost)} a month`
            : state === 'unavailable' && sizedPTU != null ? `${sizedPTU} PTUs needed` : ''}
        </span>
      </span>
      <span className="whitespace-nowrap rounded-lg border border-white/50 px-3 py-2 font-semibold">See why</span>
    </a>
  );
}
