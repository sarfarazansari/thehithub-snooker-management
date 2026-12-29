import { calculateAdjustedBill, calculateSessionCharge } from './deferred-billing';

describe('calculateSessionCharge', () => {
  const start = new Date('2026-12-23T10:00:00.000Z');
  const packageRate = {
    category: 'per_minute',
    hourlyRate: null,
    perMinuteRate: '4.16',
    minimumBillableMinutes: 30,
  };

  it('charges the configured 30-minute minimum at the package rate for shorter sessions', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 20 * 60_000),
      packageRate
    );

    expect(charge.durationMinutes).toBe(20);
    expect(charge.billableDurationMinutes).toBe(30);
    expect(charge.tableCost).toBe(124.8);
  });

  it('charges the configured minimum at the package rate at exactly 30 minutes', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 30 * 60_000),
      packageRate
    );

    expect(charge.durationMinutes).toBe(30);
    expect(charge.billableDurationMinutes).toBe(30);
    expect(charge.tableCost).toBe(124.8);
  });

  it('uses the package per-minute rate for the full actual duration after 30 minutes', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 31 * 60_000),
      packageRate
    );

    expect(charge.durationMinutes).toBe(31);
    expect(charge.billableDurationMinutes).toBe(31);
    expect(charge.tableCost).toBe(128.96);
  });

  it('does not carry the 30-minute minimum into the calculation after the threshold', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 35 * 60_000),
      packageRate
    );

    expect(charge.billableDurationMinutes).toBe(35);
    expect(charge.tableCost).toBe(145.6);
  });

  it('rounds partial elapsed minutes up', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 30 * 60_000 + 1_000),
      packageRate
    );

    expect(charge.durationMinutes).toBe(31);
    expect(charge.tableCost).toBe(128.96);
  });

  it('keeps hourly whole-hour charging unchanged', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 61 * 60_000),
      { category: 'hourly', hourlyRate: '500', perMinuteRate: null, minimumBillableMinutes: 30 }
    );

    expect(charge.billableUnits).toBe(2);
    expect(charge.tableCost).toBe(1000);
  });
});

describe('calculateAdjustedBill', () => {
  it('applies discount and signed round-off before final payable', () => {
    expect(calculateAdjustedBill(380, { discountAmount: 30, roundOffAmount: -0.5, adjustmentReason: 'Customer discount and round-off' }).totalAmount).toBe(349.5);
  });

  it('uses a manual override as the final payable and retains adjustment metadata', () => {
    expect(calculateAdjustedBill(380, {
      discountAmount: 20,
      roundOffAmount: 0,
      manualOverrideAmount: 300,
      adjustmentReason: 'Customer settlement adjustment',
    })).toMatchObject({
      calculatedAmount: 380,
      discountAmount: 20,
      manualOverrideAmount: 300,
      totalAmount: 300,
      adjustmentReason: 'Customer settlement adjustment',
    });
  });

  it('requires a reason for a manual override', () => {
    expect(() => calculateAdjustedBill(380, { manualOverrideAmount: 300 })).toThrow('reason is required');
  });

  it('rejects discounts greater than the calculated bill', () => {
    expect(() => calculateAdjustedBill(380, { discountAmount: 381 })).toThrow('Discount');
  });

  it('rejects a negative final amount', () => {
    expect(() => calculateAdjustedBill(380, { roundOffAmount: -400 })).toThrow('negative');
  });
});
