/** US dollars with cents and thousands separators. */
export const usd = (value) => `$${(value ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** US dollars, cents only for small amounts. */
export const usdShort = (value) => `$${(value ?? 0).toLocaleString('en-US', { maximumFractionDigits: Math.abs(value ?? 0) < 100 ? 2 : 0 })}`;

export const number = (value, digits = 0) => (value ?? 0).toLocaleString('en-US', { maximumFractionDigits: digits });

export const DEPLOYMENT_LABELS = { global: 'Global', dataZone: 'Data Zone', regional: 'Regional' };
