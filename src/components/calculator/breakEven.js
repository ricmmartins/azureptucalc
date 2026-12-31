import { toDeployablePTU } from '../../ptuSizing.js';

/**
 * Lowest traffic multiple from which the 1-year PTU cost stays below PAYGO, or null
 * when that doesn't happen up to 40 times the current traffic. PTU cost moves in
 * steps, so the last crossing counts, not the first.
 */
export function getBreakEven(paygoCost, yearlyCostAt) {
  let crossing = null;
  for (let scale = 0.05; scale <= 40; scale *= 1.02) {
    if (yearlyCostAt(scale) < paygoCost * scale) crossing ??= scale;
    else crossing = null;
  }
  return crossing;
}

/** Monthly cost of a 1-year reservation if traffic were `scale` times the calculated one. */
export function yearlyCostAtScale(calculations, scale) {
  const { manualPTU, normalizedP99TPM, enhancedPTUData, pricing } = calculations;
  const required = manualPTU > 0
    ? manualPTU * scale
    : Math.ceil((normalizedP99TPM * scale) / enhancedPTUData.throughput);
  const limits = { min_ptu: enhancedPTUData.minPTU, increment: enhancedPTUData.increment };
  return (toDeployablePTU(required, limits) * pricing.ptu_yearly) / 12;
}
