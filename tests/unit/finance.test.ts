import { describe, expect, it } from 'vitest';
import {
  calculateEmi,
  calculateSip,
  formatCompactINR,
  formatINR,
  paiseToRupees,
  rupeesToPaise,
  sanitizeCsvCell,
} from '../../src/lib/calculations/finance.ts';

describe('Financial Calculations (INR / en-IN)', () => {
  it('calculates standard monthly compounding SIP accurately', () => {
    const res = calculateSip(10000, 10, 12);
    expect(res.totalInvested).toBe(1_200_000);
    // Standard start-of-month SIP formula: 10000 * (((1.01^120 - 1)/0.01) * 1.01) ≈ 23,23,391
    expect(res.maturityAmount).toBe(2_323_391);
    expect(res.estimatedReturns).toBe(1_123_391);
    expect(res.yearlyBreakdown).toHaveLength(10);
  });

  it('handles zero-return SIP edge case cleanly', () => {
    const res = calculateSip(5000, 5, 0);
    expect(res.totalInvested).toBe(300_000);
    expect(res.estimatedReturns).toBe(0);
    expect(res.maturityAmount).toBe(300_000);
  });

  it('rejects invalid SIP inputs', () => {
    expect(() => calculateSip(0, 10, 12)).toThrow();
    expect(() => calculateSip(-500, 10, 12)).toThrow();
    expect(() => calculateSip(5000, 0, 12)).toThrow();
    expect(() => calculateSip(5000, 10, -2)).toThrow();
  });

  it('calculates reducing-balance loan EMI and amortization accurately', () => {
    const res = calculateEmi(1_000_000, 12, 12);
    // 10L at 12% p.a. for 12 months => EMI ≈ ₹88,849
    expect(res.monthlyEmi).toBe(88_849);
    expect(res.totalPayment).toBe(1_066_185);
    expect(res.totalInterest).toBe(66_185);
    expect(res.yearlySchedule).toHaveLength(1);
    expect(res.yearlySchedule[0].remainingBalance).toBe(0);
  });

  it('handles zero-interest loan EMI cleanly', () => {
    const res = calculateEmi(120_000, 0, 12);
    expect(res.monthlyEmi).toBe(10_000);
    expect(res.totalInterest).toBe(0);
    expect(res.totalPayment).toBe(120_000);
    expect(res.principalPercentage).toBe(100);
  });

  it('rejects invalid EMI inputs', () => {
    expect(() => calculateEmi(0, 8.5, 120)).toThrow();
    expect(() => calculateEmi(500_000, -1, 120)).toThrow();
    expect(() => calculateEmi(500_000, 8.5, 0)).toThrow();
  });

  it('formats INR amounts in en-IN locale and preserves paise precision', () => {
    expect(formatINR(125000)).toBe('₹1,25,000');
    expect(formatCompactINR(1_50_00_000)).toBe('₹1.50 Cr');
    expect(rupeesToPaise(199.99)).toBe(19999);
    expect(paiseToRupees(19999)).toBe(199.99);
  });

  it('neutralizes CSV formula injection payloads', () => {
    expect(sanitizeCsvCell('=CMD("calc")')).toBe('"\'=CMD(""calc"")"');
    expect(sanitizeCsvCell('+1234')).toBe('"\'+1234"');
    expect(sanitizeCsvCell('Swiggy Order')).toBe('"Swiggy Order"');
  });
});
