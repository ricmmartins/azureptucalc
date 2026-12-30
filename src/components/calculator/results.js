// Presentation of values the calculator already computed. No pricing or sizing math here.
import { getPaygoLabel } from '../../processingRecommendation.js';
import { number, usd } from './format';

/** The recommendation as an instruction. */
export function getHeadline({ recommendationDetails, ptuNeeded, hybridBasePTU }) {
  const { strategy, label } = recommendationDetails;
  const yearly = /1-year/i.test(label);
  if (strategy === 'review') return 'Check latency before you choose';
  if (strategy === 'ptu') return `Reserve ${number(ptuNeeded)} PTUs for ${yearly ? '1 year' : 'a month'}`;
  if (strategy === 'spillover') return `Reserve ${number(hybridBasePTU)} PTUs${yearly ? ' for 1 year' : ''} and let peaks spill over`;
  return 'Stay on pay-as-you-go';
}

/** Every priced option, cheapest first. `best` marks the lowest modeled cost the recommendation used. */
export function getOptions(calculations, { priorityShare, spilloverPriorityShare }) {
  const c = calculations;
  const ptus = `${number(c.ptuNeeded)} PTUs`;
  const { costLeader } = c.recommendationDetails;
  const paygoLabel = getPaygoLabel(priorityShare);
  const overflow = `${number(c.hybridBasePTU)} PTUs plus overflow at ${spilloverPriorityShare}% Priority`;
  const options = [
    {
      id: 'paygo', name: paygoLabel, cost: c.monthlyPaygoCost,
      detail: `Input ${usd(c.paygoBreakdown.inputCost)}, output ${usd(c.paygoBreakdown.outputCost)}`,
      best: costLeader === paygoLabel
    },
    {
      id: 'ptu-hourly', name: 'PTU (On-Demand)', cost: c.monthlyPtuCost, detail: `${ptus} by the hour`
    },
    {
      id: 'ptu-monthly', name: 'PTU (Monthly)', cost: c.monthlyPtuReservationCost,
      detail: `${ptus}, ${c.monthlyReservationDiscount}% off hourly`, best: costLeader === 'PTU Monthly Reservation'
    },
    {
      id: 'ptu-yearly', name: 'PTU (1-Year)', cost: c.yearlyReservationMonthly,
      detail: `${ptus}, ${c.yearlyReservationDiscount}% off hourly`, best: costLeader === 'PTU 1-Year Reservation'
    }
  ];
  if (c.isPrioritySupported && priorityShare < 100) {
    const premium = c.monthlyStandardCost > 0
      ? `, ${Math.round(((c.monthlyPriorityCost / c.monthlyStandardCost) - 1) * 100)}% over Standard`
      : '';
    options.push({ id: 'priority', name: 'Priority (100%)', cost: c.monthlyPriorityCost, detail: `Reference${premium}` });
  }
  if (priorityShare > 0 && c.monthlyStandardCost != null) {
    options.push({ id: 'standard', name: 'Standard (0% Priority)', cost: c.monthlyStandardCost, detail: 'Baseline' });
  }
  if (c.hybridTotalCost != null) {
    options.push(
      { id: 'spillover-monthly', name: 'Spillover (monthly base)', cost: c.hybridTotalCost, detail: overflow, best: costLeader.startsWith('PTU (monthly) +') },
      { id: 'spillover-yearly', name: 'Spillover (1-year base)', cost: c.hybridYearlyTotalCost, detail: overflow, best: costLeader.startsWith('PTU (1-year) +') }
    );
  }
  return options.sort((a, b) => a.cost - b.cost);
}
