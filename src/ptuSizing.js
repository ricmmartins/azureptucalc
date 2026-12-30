// PTU sizing math shared by the calculator and the optimization tools.
// Capacity is measured in input-token equivalents per minute (normalized TPM).

/** Input-token equivalents consumed by raw input and output TPM. */
export function normalizeTPM({ inputTPM, outputTPM, outputWeight, cacheRate = 0, cachedInputWeight = 0 }) {
  const cachedDiscount = cacheRate * (1 - cachedInputWeight);
  return inputTPM * (1 - cachedDiscount) + outputWeight * outputTPM;
}

/**
 * Raw input/output TPM behind a combined value that already carries the output
 * weight, as the generated KQL reports AvgTPM, P99TPM and MaxTPM. Splitting that
 * value by ratio and weighting it again would count output tokens twice.
 */
export function splitWeightedTPM(weightedTPM, inputFraction, outputWeight) {
  const perRawToken = inputFraction + outputWeight * (1 - inputFraction);
  const rawTPM = perRawToken > 0 ? weightedTPM / perRawToken : 0;
  return { inputTPM: rawTPM * inputFraction, outputTPM: rawTPM * (1 - inputFraction) };
}

/** Round a PTU count up to what can be deployed: the minimum, then whole increments above it. */
export function toDeployablePTU(ptu, { min_ptu: minPTU, increment }) {
  if (ptu <= minPTU) return minPTU;
  return minPTU + Math.ceil((ptu - minPTU) / increment) * increment;
}

/** Tokens a request reserves on admission, in input-token equivalents. */
export function requestWeight(promptTokens, outputTokens, outputWeight) {
  return promptTokens + outputWeight * outputTokens;
}

/** Input TPM per PTU. A deployment type can have its own value, as GLM-5.3 does. */
export function getThroughputPerPTU(modelConfig, deployment) {
  return modelConfig?.deployments?.[deployment]?.throughput_per_ptu ?? modelConfig?.throughput_per_ptu ?? 2500;
}
