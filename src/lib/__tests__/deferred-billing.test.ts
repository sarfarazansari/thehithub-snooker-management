import { calculateSessionCharge } from '../deferred-billing';

describe('calculateSessionCharge', () => {
  const start = new Date('2026-12-19T10:00:00.000Z');

  it('rounds hourly sessions up to a whole hour', () => {
    const result = calculateSessionCharge(
      start,
      new Date(start.getTime() + 61 * 60_000),
      { category: 'hourly', hourlyRate: '500', perMinuteRate: null }
    );
    expect(result.durationMinutes).toBe(61);
    expect(result.billableUnits).toBe(2);
    expect(result.tableCost).toBe(1000);
  });

  it('rounds per-minute sessions up only when remaining seconds exceed 30', () => {
    const down = calculateSessionCharge(
      start,
      new Date(start.getTime() + 90_000),
      { category: 'per_minute', hourlyRate: null, perMinuteRate: '8' }
    );
    const up = calculateSessionCharge(
      start,
      new Date(start.getTime() + 91_000),
      { category: 'per_minute', hourlyRate: null, perMinuteRate: '8' }
    );
    expect(down.billableUnits).toBe(1);
    expect(up.billableUnits).toBe(2);
    expect(up.tableCost).toBe(16);
  });

  it('allows sessions up to exactly six hours and rejects longer sessions', () => {
    const packageRate = { category: 'hourly', hourlyRate: '500', perMinuteRate: null };
    expect(() => calculateSessionCharge(start, new Date(start.getTime() + 360 * 60_000), packageRate)).not.toThrow();
    expect(() => calculateSessionCharge(start, new Date(start.getTime() + 360 * 60_000 + 1), packageRate))
      .toThrow('Session duration cannot exceed 6 hours');
  });

  it('rejects invalid time ranges and missing rates', () => {
    expect(() => calculateSessionCharge(
      start, start, { category: 'hourly', hourlyRate: '500', perMinuteRate: null }
    )).toThrow('End time must be after start time');
    expect(() => calculateSessionCharge(
      start, new Date(start.getTime() + 60_000),
      { category: 'hourly', hourlyRate: '0', perMinuteRate: null }
    )).toThrow('Pricing package has no valid rate');
  });
});
