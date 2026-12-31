import React from 'react';
import { getPaygoLabel, SPILLOVER_ASSUMPTION } from '../../processingRecommendation.js';
import InteractiveCharts from '../InteractiveCharts';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import { number, usd, usdShort } from './format';

const PATTERN_TEXT = {
  Steady: 'Consistent usage with minimal spikes',
  Bursty: 'Moderate spikes in usage patterns',
  Spiky: 'High variability with significant peaks'
};

function Rows({ rows }) {
  return (
    <dl className="rows text-[15px]">
      {rows.filter(Boolean).map(([label, value]) => (
        <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

function Block({ title, children, ...props }) {
  return (
    <section className="min-w-0" {...props}>
      <h3 className="mb-2 text-lg font-bold tracking-tight">{title}</h3>
      {children}
    </section>
  );
}

function savingsBadge({ recommendationDetails, monthlySavings = 0 }) {
  if (recommendationDetails.requiresReview) return 'Latency review required';
  const amount = Math.abs(monthlySavings);
  if (recommendationDetails.strategy === 'paygo') {
    return amount > 1000 ? 'PAYGO Best Value' : amount > 100 ? 'PAYGO Recommended' : 'Near Break-Even';
  }
  if (recommendationDetails.strategy === 'ptu') {
    return monthlySavings > 1000 ? 'Significant PTU Savings' : monthlySavings > 100 ? 'PTU Cost-Effective' : 'Moderate Savings';
  }
  return 'Spillover Recommended';
}

export function ResultDetails({ tab, onTabChange, calculations: c, formData, processingInputs, selectedModel, selectedRegion }) {
  const details = c.recommendationDetails;
  const savings = c.monthlySavings || 0;
  const limits = c.enhancedPTUData;
  const { priorityShare, spilloverPriorityShare } = processingInputs;
  const averageTPM = formData.avgTPM > 0 ? formData.avgTPM : c.weightedAvgTPM;

  return (
    <section aria-label="Result details" className="border-t pt-8">
      <h2 className="mb-4 text-2xl font-bold tracking-tight">Behind the answer</h2>
      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList aria-label="Result details" className="grid w-full grid-cols-2 sm:flex sm:w-fit">
          <TabsTrigger value="costs">Cost Analysis</TabsTrigger>
          <TabsTrigger value="advice">Next Steps</TabsTrigger>
          <TabsTrigger value="patterns">Usage Patterns</TabsTrigger>
          <TabsTrigger value="charts">Charts</TabsTrigger>
        </TabsList>

        <TabsContent value="costs" className="pt-5">
          <div className="grid gap-x-14 gap-y-9 min-[861px]:grid-cols-2">
            <Block title="Cost breakdown">
              <Rows rows={[
                [`${getPaygoLabel(priorityShare)}, input`, usd(c.paygoBreakdown.inputCost)],
                [`${getPaygoLabel(priorityShare)}, output`, usd(c.paygoBreakdown.outputCost)],
                ['Effective input and output rates, per 1M', `$${number(c.paygoBreakdown.pricing.input, 4)} and $${number(c.paygoBreakdown.pricing.output, 4)}`],
                [`${getPaygoLabel(priorityShare)}, total`, usd(c.monthlyPaygoCost)],
                priorityShare > 0 && c.monthlyStandardCost != null && ['Standard-only baseline', usd(c.monthlyStandardCost)],
                c.isPrioritySupported && ['Priority (100%) input and output', `${usd(c.priorityBreakdown.inputCost)} and ${usd(c.priorityBreakdown.outputCost)}`],
                c.isPrioritySupported && ['Priority (100%) rates, per 1M', `$${number(c.priorityBreakdown.pricing.input, 4)} and $${number(c.priorityBreakdown.pricing.output, 4)}`],
                c.isPrioritySupported && ['Priority (100%), total', usd(c.monthlyPriorityCost)],
                ['PTU on-demand', usd(c.monthlyPtuCost)],
                ['PTU monthly reservation', usd(c.monthlyPtuReservationCost)],
                ['PTU 1-year reservation, a month', usd(c.yearlyReservationMonthly)]
              ]} />
              {c.isPrioritySupported && <p className="hint">Priority (100%) puts all tokens at Priority rates. Eligibility conditions apply.</p>}
            </Block>

            <div className="grid content-start gap-9">
              <Block title="Selected spillover scenario">
                <p className="mb-2 text-[15px] text-muted-foreground">{spilloverPriorityShare}% of overflow tokens use Priority</p>
                {c.hybridTotalCost == null ? (
                  <p role="alert" className="notice">Spillover cost unavailable: {c.spilloverUnavailableReason} Adjust its Priority share or the selected model/location. This option is excluded from the recommendation and charts.</p>
                ) : (
                  <div className="grid gap-1.5 text-[15px]">
                    <p>Base: {c.hybridBasePTU} PTUs at monthly reservation rates = {usd(c.hybridBaseCost)}/month.</p>
                    <p>Overflow: {usd(c.hybridOverflowCost)}/month.</p>
                    <p data-testid="spillover-cost" className="font-semibold">Total: ${c.hybridTotalCost.toFixed(2)}/month.</p>
                    <p data-testid="spillover-yearly-cost">With a 1-year base reservation: {usd(c.hybridYearlyTotalCost)}/month equivalent, including the same overflow.</p>
                  </div>
                )}
                <p className="hint">{SPILLOVER_ASSUMPTION}</p>
              </Block>

              <Block title="How the PTUs were sized">
                <Rows rows={[
                  ['Average load, in input tokens a minute', number(c.normalizedAvgTPM)],
                  ['Load used for sizing (higher of average and P99)', number(c.normalizedP99TPM)],
                  ['Input tokens a minute per PTU', number(limits.throughput)],
                  c.manualPTU > 0 && [`Taken from ${c.manualPTUSource}`, number(c.manualPTU)],
                  ['Calculated PTUs', number(c.calculatedPTU)],
                  [`Rounded to a minimum of ${limits.minPTU}, in steps of ${limits.increment}`, `${number(c.ptuNeeded)} PTUs`],
                  ['Break-even PTUs (monthly reservation)', number(c.breakEvenAnalysis.breakEvenPTUs)],
                  c.breakEvenAnalysis.breakEvenUtilization > 0 && ['Break-even utilization (monthly reservation)', `${(c.breakEvenAnalysis.breakEvenUtilization * 100).toFixed(1)}%`]
                ]} />
                {c.isUsingMinimum && <p className="hint" data-testid="minimum-note">You pay for the model's minimum of {limits.minPTU} PTUs, more than this traffic needs.</p>}
              </Block>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="advice" className="pt-5">
          <div className="grid gap-x-14 gap-y-9 min-[861px]:grid-cols-2">
            <Block title="Next Steps">
              <ol className="prose-list list-decimal">{details.nextSteps.map((step) => <li key={step}>{step}</li>)}</ol>
            </Block>
            <Block title="Considerations">
              <ul className="prose-list list-disc">{details.considerations.map((item) => <li key={item}>{item}</li>)}</ul>
            </Block>
            <Block title="Summary">
              <Rows rows={[
                ['Assessment', savingsBadge(c)],
                ['Lowest modeled cost', details.costLeader],
                [savings >= 0 ? '1-year PTU savings a month vs selected PAYGO' : 'Selected PAYGO advantage a month vs 1-year PTU', usd(Math.abs(savings))],
                [savings >= 0 ? '1-year PTU savings a year vs selected PAYGO' : 'Selected PAYGO advantage a year vs 1-year PTU', usdShort(Math.abs(savings) * 12)],
                ['PAYGO mix', `${priorityShare}% Priority`],
                ['Spillover mix', `${spilloverPriorityShare}% Priority`]
              ]} />
              <p className="hint">Cost ranking does not certify latency compliance. Savings compare the selected PAYGO mix with a 1-year PTU reservation.</p>
            </Block>
          </div>
        </TabsContent>

        <TabsContent value="patterns" className="pt-5">
          <div className="grid gap-x-14 gap-y-9 min-[861px]:grid-cols-2">
            <Block title="Burst Pattern Analysis">
              <Rows rows={[
                ['Usage pattern', c.usagePattern],
                ['Burst ratio (P99 vs average TPM)', `${c.burstRatio.toFixed(2)}x`],
                ['Peak ratio (max vs average TPM)', `${c.peakRatio.toFixed(2)}x`]
              ]} />
              <p className="hint">{PATTERN_TEXT[c.usagePattern]}.</p>
            </Block>
            <Block title="Reservation Savings Opportunity">
              <Rows rows={[
                [`Monthly reservation, ${c.monthlyReservationDiscount}% off on-demand`, `${usd(c.monthlyPtuReservationCost)}/mo`],
                ['Saved a month, no long-term commitment', usd(c.monthlySavingsVsOnDemand)],
                [`1-year reservation, ${c.yearlyReservationDiscount}% off on-demand`, `${usd(c.yearlyReservationMonthly)}/mo`],
                ['Saved a month with 1 year', usd(c.oneYearSavings)],
                ['1-Year Total Savings vs On-Demand, full term', usd((c.oneYearSavings || 0) * 12)]
              ]} />
            </Block>
            <Block title="Usage Metrics">
              <Rows rows={[
                ['Average TPM, output-weighted', number(averageTPM)],
                ['Average input and output TPM', `${number(c.effectiveInputTPM)} and ${number(c.effectiveOutputTPM)}`],
                ['Calculated PTUs', number(c.calculatedPTU)],
                ['PTUs needed', number(c.ptuNeeded)],
                ['Monthly tokens', `${(c.monthlyTokens ?? 0).toFixed(1)}M`]
              ]} />
            </Block>
            <Block title="Cost Efficiency">
              <Rows rows={[
                ['Cost per 1M tokens', usd(c.costPer1MTokens)],
                ['Utilization', `${((c.utilizationRate || 0) * 100).toFixed(1)}%`]
              ]} />
            </Block>
          </div>
        </TabsContent>

        <TabsContent value="charts" className="pt-5">
          <InteractiveCharts
            costData={{
              paygo: c.monthlyPaygoCost || 0,
              ptuHourly: c.monthlyPtuHourlyCost || 0,
              ptuMonthly: c.monthlyPtuReservationCost || 0,
              ptuYearly: c.yearlyReservationMonthly || 0,
              savings,
              priority: c.isPrioritySupported ? c.monthlyPriorityCost : null,
              paygoLabel: getPaygoLabel(priorityShare),
              standard: c.monthlyStandardCost,
              spillover: c.hybridTotalCost,
              spilloverLabel: `Spillover monthly (${spilloverPriorityShare}% Priority)`,
              spilloverYearly: c.hybridYearlyTotalCost,
              spilloverYearlyLabel: `Spillover 1-year (${spilloverPriorityShare}% Priority)`
            }}
            utilizationData={{ utilization: c.utilizationRate || 0, burstRatio: c.burstRatio || 1, peakRatio: c.peakRatio || 1 }}
            projectionData={{ monthly: c.monthlyPaygoCost || 0, yearly: (c.monthlyPaygoCost * 12) || 0 }}
            burstData={{ pattern: c.usagePattern || 'Steady', efficiency: c.utilizationRate || 0 }}
            calculations={c}
            selectedModel={selectedModel}
            selectedRegion={selectedRegion}
          />
        </TabsContent>
      </Tabs>
    </section>
  );
}
