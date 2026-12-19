export type DeferredPricingPackage = {
  category: string;
  hourlyRate: string | null;
  perMinuteRate: string | null;
};

export type SessionCharge = {
  durationMinutes: number;
  rateType: 'hourly' | 'per_minute';
  rate: number;
  billableUnits: number;
  tableCost: number;
};

export function calculateSessionCharge(
  startTime: Date,
  endTime: Date,
  pricingPackage: DeferredPricingPackage
): SessionCharge {
  const elapsedMs = endTime.getTime() - startTime.getTime();
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) {
    throw new Error('End time must be after start time');
  }

  const durationMinutes = Math.max(1, Math.ceil(elapsedMs / 60000));
  const rateType = pricingPackage.category === 'per_minute' ? 'per_minute' : 'hourly';
  const rate = Number(rateType === 'per_minute' ? pricingPackage.perMinuteRate : pricingPackage.hourlyRate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Pricing package has no valid rate');

  const billableUnits = rateType === 'per_minute'
    ? Math.floor(elapsedMs / 60000) + (elapsedMs % 60000 > 30000 ? 1 : 0)
    : Math.ceil(durationMinutes / 60);

  return {
    durationMinutes,
    rateType,
    rate,
    billableUnits,
    tableCost: billableUnits * rate,
  };
}
