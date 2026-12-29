export type DeferredPricingPackage = {
  category: string;
  hourlyRate: string | null;
  perMinuteRate: string | null;
  minimumBillableMinutes?: number | null;
};

export type SessionCharge = {
  durationMinutes: number;
  billableDurationMinutes: number;
  minimumBillableMinutes: number;
  rateType: 'hourly' | 'per_minute';
  rate: number;
  billableUnits: number;
  tableCost: number;
};

export type BillingAdjustments = {
  discountAmount?: number | string | null;
  roundOffAmount?: number | string | null;
  manualOverrideAmount?: number | string | null;
  adjustmentReason?: string | null;
};

export type AdjustedBill = {
  calculatedAmount: number;
  discountAmount: number;
  roundOffAmount: number;
  manualOverrideAmount: number | null;
  adjustmentReason: string | null;
  totalAmount: number;
};

export const MAX_SESSION_DURATION_MINUTES = 6 * 60;
const MINIMUM_FRAME_CHARGE = 100;

const toAmount = (value: number | string | null | undefined, field: string): number => {
  if (value === null || value === undefined || value === '') return 0;
  const amount = Number(value);
  if (!Number.isFinite(amount)) throw new Error(`${field} must be a valid amount`);
  return Math.round((amount + Number.EPSILON) * 100) / 100;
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
  if (durationMinutes > MAX_SESSION_DURATION_MINUTES) {
    throw new Error('Session duration cannot exceed 6 hours');
  }
  const minimumBillableMinutes = Math.max(0, Math.floor(Number(pricingPackage.minimumBillableMinutes || 0)));
  const rateType = pricingPackage.category === 'per_minute' ? 'per_minute' : 'hourly';
  const rate = Number(rateType === 'per_minute' ? pricingPackage.perMinuteRate : pricingPackage.hourlyRate);
  if (!Number.isFinite(rate) || rate <= 0) throw new Error('Pricing package has no valid rate');

  const billableDurationMinutes = rateType === 'per_minute'
    ? Math.max(durationMinutes, minimumBillableMinutes)
    : durationMinutes;
  const billableUnits = rateType === 'per_minute'
    ? billableDurationMinutes
    : Math.ceil(durationMinutes / 60);

  // The first 30 minutes are a fixed frame charge, not 30 minutes at the
  // package rate. Once the frame exceeds the minimum, charge actual elapsed
  // minutes at the configured package rate.
  const tableCost = rateType === 'per_minute' &&
    minimumBillableMinutes > 0 &&
    durationMinutes <= minimumBillableMinutes
    ? MINIMUM_FRAME_CHARGE
    : Math.round((billableUnits * rate + Number.EPSILON) * 100) / 100;

  return {
    durationMinutes,
    billableDurationMinutes,
    minimumBillableMinutes,
    rateType,
    rate,
    billableUnits,
    tableCost,
  };
}

export function calculateAdjustedBill(
  calculatedAmountInput: number,
  adjustments: BillingAdjustments = {}
): AdjustedBill {
  const calculatedAmount = toAmount(calculatedAmountInput, 'Calculated amount');
  const discountAmount = toAmount(adjustments.discountAmount, 'Discount');
  const roundOffAmount = toAmount(adjustments.roundOffAmount, 'Round-off');
  const hasOverride = adjustments.manualOverrideAmount !== null &&
    adjustments.manualOverrideAmount !== undefined &&
    adjustments.manualOverrideAmount !== '';
  const manualOverrideAmount = hasOverride
    ? toAmount(adjustments.manualOverrideAmount, 'Manual override')
    : null;
  const adjustmentReason = String(adjustments.adjustmentReason || '').trim() || null;

  if (calculatedAmount < 0) throw new Error('Calculated amount cannot be negative');
  if (discountAmount < 0 || discountAmount > calculatedAmount) {
    throw new Error('Discount must be between zero and the calculated bill');
  }
  const hasAdjustment = discountAmount > 0 || roundOffAmount !== 0 || hasOverride;
  if (hasAdjustment && !adjustmentReason) {
    throw new Error('A reason is required when applying billing adjustments');
  }

  const adjusted = Math.round((calculatedAmount - discountAmount + roundOffAmount + Number.EPSILON) * 100) / 100;
  if (adjusted < 0) throw new Error('Adjustments cannot make the final bill negative');
  const totalAmount = manualOverrideAmount === null ? adjusted : manualOverrideAmount;
  if (totalAmount < 0) throw new Error('Final payable amount cannot be negative');

  return {
    calculatedAmount,
    discountAmount,
    roundOffAmount,
    manualOverrideAmount,
    adjustmentReason,
    totalAmount,
  };
}
