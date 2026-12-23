import { calculateAdjustedBill, calculateSessionCharge } from './deferred-billing';

describe('calculateSessionCharge', () => {
  const start = new Date('2026-12-23T10:00:00.000Z');

  it('applies the configured minimum to short per-minute sessions', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 20 * 60_000),
      { category: 'per_minute', hourlyRate: null, perMinuteRate: '10', minimumBillableMinutes: 30 }
    );

    expect(charge.durationMinutes).toBe(20);
    expect(charge.billableDurationMinutes).toBe(30);
    expect(charge.billableUnits).toBe(30);
    expect(charge.tableCost).toBe(300);
  });

  it('charges exact minimum duration without adding another minute', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 30 * 60_000),
      { category: 'per_minute', hourlyRate: null, perMinuteRate: '10', minimumBillableMinutes: 30 }
    );

    expect(charge.billableDurationMinutes).toBe(30);
    expect(charge.tableCost).toBe(300);
  });

  it('rounds partial elapsed minutes up', () => {
    const charge = calculateSessionCharge(
      start,
      new Date(start.getTime() + 30 * 60_000 + 1_000),
      { category: 'per_minute', hourlyRate: null, perMinuteRate: '10', minimumBillableMinutes: 30 }
    );

    expect(charge.durationMinutes).toBe(31);
    expect(charge.billableDurationMinutes).toBe(31);
    expect(charge.tableCost).toBe(310);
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
