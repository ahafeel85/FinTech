import { describe, expect, it } from 'vitest';
import {
  buildTransactionFingerprint,
  containsSensitiveSecret,
  parseAndroidFinancialMessage,
  parseCsvStatement,
  parsePdfStatement,
} from '../../src/server/ingestion.ts';
import { mapCategoryToBudgetGroup } from '../../src/lib/calculations/finance.ts';

describe('ArthaRise Automatic Transaction Ingestion & Privacy Engine', () => {
  it('blocks OTP, UPI PIN, ATM PIN, CVV, and password messages strictly', () => {
    expect(containsSensitiveSecret('481920 is your OTP for HDFC transaction')).toBe(true);
    expect(containsSensitiveSecret('Do not share this code 991201 with anyone')).toBe(true);
    expect(containsSensitiveSecret('Your UPI PIN reset verification code is 123456')).toBe(true);
    expect(containsSensitiveSecret('Never enter CVV on untrusted sites')).toBe(true);

    expect(() =>
      parseAndroidFinancialMessage('HDFCBK', '481920 is your OTP for Rs. 2,500 at Amazon. Do not share.')
    ).toThrow('SENSITIVE_MESSAGE_BLOCKED');
  });

  it('extracts Indian bank debit and credit UPI notifications accurately', () => {
    const debit = parseAndroidFinancialMessage(
      'HDFCBK',
      'Rs. 640.50 debited from A/c **4219 via UPI to Swiggy on 2026-10-14. Ref No 429811045.'
    );
    expect(debit).not.toBeNull();
    expect(debit?.amount).toBe(640.5);
    expect(debit?.transactionType).toBe('expense');
    expect(debit?.paymentMethod).toBe('UPI');
    expect(debit?.externalRefId).toBe('429811045');
    expect(debit?.merchant).toContain('Swiggy');
    expect(debit?.transactionDate).toBe('2026-10-14');

    const credit = parseAndroidFinancialMessage(
      'ICICIB',
      'INR 85,000 credited to Acct XX1102 from Employer Payroll on 01/10/2026 UTR ICIC991827.'
    );
    expect(credit).not.toBeNull();
    expect(credit?.amount).toBe(85000);
    expect(credit?.transactionType).toBe('income');
    expect(credit?.externalRefId).toBe('ICIC991827');
    expect(credit?.transactionDate).toBe('2026-10-01');
  });

  it('parses Indian CSV and selectable-text PDF statements safely and skips OTP lines', () => {
    const csv = [
      'Date,Narration,Debit,Credit,Reference',
      '2026-10-12,UPI/BIGBASKET/GROCERIES,1450.00,,UTR100201',
      '2026-10-12,OTP Verification 441200,,100.00,BAD1',
      '2026-10-15,NEFT/ACME TECH SALARY,,92000.00,NEFT7781',
    ].join('\n');

    const csvRows = parseCsvStatement(csv);
    expect(csvRows).toHaveLength(2);
    expect(csvRows[0].transactionType).toBe('expense');
    expect(csvRows[0].amount).toBe(1450);
    expect(csvRows[0].paymentMethod).toBe('UPI');
    expect(csvRows[1].transactionType).toBe('income');
    expect(csvRows[1].amount).toBe(92000);

    const pdfText = [
      '2026-10-10 UPI/ZOMATO ORDER DR Rs. 420.00',
      '2026-10-11 SALARY CREDIT CR INR 75,000',
    ].join('\n');
    const pdfRows = parsePdfStatement(pdfText);
    expect(pdfRows).toHaveLength(2);
    expect(pdfRows[0].transactionType).toBe('expense');
    expect(pdfRows[0].amount).toBe(420);
    expect(pdfRows[1].transactionType).toBe('income');
    expect(pdfRows[1].amount).toBe(75000);
  });

  it('generates deterministic SHA-256 fingerprints and maps smart categories to budget groups', () => {
    const fp1 = buildTransactionFingerprint({
      transactionDate: '2026-10-14',
      transactionType: 'expense',
      amount: 640.5,
      merchant: 'Swiggy',
      externalRefId: 'utr429811',
    });
    const fp2 = buildTransactionFingerprint({
      transactionDate: '2026-10-14',
      transactionType: 'expense',
      amount: 640.5,
      merchant: 'SWIGGY INDIA',
      externalRefId: 'UTR429811',
    });
    expect(fp1).toBe(fp2);

    expect(mapCategoryToBudgetGroup('Food & Dining')).toBe('Food');
    expect(mapCategoryToBudgetGroup('Groceries')).toBe('Food');
    expect(mapCategoryToBudgetGroup('Fuel')).toBe('Transport');
    expect(mapCategoryToBudgetGroup('Subscriptions')).toBe('Bills');
    expect(mapCategoryToBudgetGroup('Healthcare')).toBe('Other');
  });
});
