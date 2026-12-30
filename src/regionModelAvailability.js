// Provisioned (PTU) availability by region, model, and deployment type.
// provisioned_availability.json mirrors the "Provisioned" tables on Microsoft Learn;
// Standard (PAYGO) availability is different and isn't recorded here.
import provisionedAvailability from './provisioned_availability.json';

export const REGION_MODEL_AVAILABILITY = provisionedAvailability.regions;
export const AVAILABILITY_SOURCE = provisionedAvailability.source;
export const AVAILABILITY_REVIEWED_AT = provisionedAvailability.reviewedAt;

export const isGovernmentRegion = (regionCode) =>
  REGION_MODEL_AVAILABILITY[regionCode]?.isGovernment === true;

export const getProvisionedDeployments = (regionCode, modelId) =>
  REGION_MODEL_AVAILABILITY[regionCode]?.available_models[modelId] ?? [];

export const getRegionsForDeployment = (modelId, deployment) =>
  Object.entries(REGION_MODEL_AVAILABILITY)
    .filter(([, region]) => region.available_models[modelId]?.includes(deployment))
    .map(([, region]) => region.displayName);

export const getRegionsByZone = () => {
  const zones = {};
  for (const [code, region] of Object.entries(REGION_MODEL_AVAILABILITY)) {
    (zones[region.zone] ??= []).push({ code, ...region });
  }
  return zones;
};
