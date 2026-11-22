import type { ExpenseCategory } from '../types.ts';

export function mapCategoryToBudgetGroup(category: string): ExpenseCategory {
  const c = category.toLowerCase();
  if (c === 'food' || c === 'food & dining' || c === 'groceries') return 'Food';
  if (c === 'shopping') return 'Shopping';
  if (c === 'transport' || c === 'transportation' || c === 'fuel' || c === 'travel') return 'Transport';
  if (c === 'bills' || c === 'rent & housing' || c === 'utilities & bills' || c === 'subscriptions') return 'Bills';
  if (c === 'entertainment') return 'Entertainment';
  return 'Other';
}

export interface SipYearlyPoint {
  year: number;
  invested: number;
  returns: number;
  totalValue: number;
}

export interface SipCalculationResult {
  monthlyInvestment: number;
  years: number;
  annualRate: number;
  totalMonths: number;
  totalInvested: number;
  estimatedReturns: number;
  maturityAmount: number;
  yearlyBreakdown: SipYearlyPoint[];
}

export interface EmiYearlyPoint {
  year: number;
  principalPaid: number;
  interestPaid: number;
  remainingBalance: number;
}

export interface EmiCalculationResult {
  principal: number;
  annualRate: number;
  tenureMonths: number;
  monthlyEmi: number;
  totalPayment: number;
  totalInterest: number;
  principalPercentage: number;
  interestPercentage: number;
  yearlySchedule: EmiYearlyPoint[];
}

export function roundRupees(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

export function rupeesToPaise(rupees: number): number {
  if (!Number.isFinite(rupees)) {
    throw new Error('Invalid currency amount');
  }
  return Math.round(rupees * 100);
}

export function paiseToRupees(paise: number): number {
  if (!Number.isFinite(paise)) return 0;
  return Math.round(paise) / 100;
}

export function formatINR(amount: number, decimals = 0): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(safe);
}

export function formatCompactINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(safe);
  const sign = safe < 0 ? '-' : '';
  if (abs >= 1_00_00_000) {
    return `${sign}₹${(abs / 1_00_00_000).toFixed(2)} Cr`;
  }
  if (abs >= 1_00_000) {
    return `${sign}₹${(abs / 1_00_000).toFixed(2)} L`;
  }
  if (abs >= 1_000) {
    return `${sign}₹${(abs / 1_000).toFixed(1)}K`;
  }
  return formatINR(safe, 0);
}

/**
 * Standard Indian Mutual Fund SIP Future Value formula (installment at start of month).
 * Handles annualRate === 0 cleanly.
 */
export function calculateSip(
  monthlyInvestment: number,
  years: number,
  annualRate: number
): SipCalculationResult {
  if (!Number.isFinite(monthlyInvestment) || monthlyInvestment <= 0) {
    throw new Error('Monthly investment must be greater than zero.');
  }
  if (!Number.isFinite(years) || years < 1 || years > 50 || !Number.isInteger(years)) {
    throw new Error('Investment duration must be an integer between 1 and 50 years.');
  }
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 40) {
    throw new Error('Expected annual return must be between 0% and 40%.');
  }

  const totalMonths = years * 12;
  const monthlyRate = annualRate / 12 / 100;
  const yearlyBreakdown: SipYearlyPoint[] = [];

  const valueAtMonth = (months: number): number => {
    if (monthlyRate === 0) {
      return monthlyInvestment * months;
    }
    const factor = (Math.pow(1 + monthlyRate, months) - 1) / monthlyRate;
    return monthlyInvestment * factor * (1 + monthlyRate);
  };

  for (let y = 1; y <= years; y++) {
    const months = y * 12;
    const invested = roundRupees(monthlyInvestment * months);
    const totalValue = Math.round(valueAtMonth(months));
    const returns = Math.max(0, roundRupees(totalValue - invested));
    yearlyBreakdown.push({
      year: y,
      invested,
      returns,
      totalValue,
    });
  }

  const totalInvested = roundRupees(monthlyInvestment * totalMonths);
  const maturityAmount = Math.round(valueAtMonth(totalMonths));
  const estimatedReturns = Math.max(0, roundRupees(maturityAmount - totalInvested));

  return {
    monthlyInvestment: roundRupees(monthlyInvestment),
    years,
    annualRate: roundRupees(annualRate),
    totalMonths,
    totalInvested,
    estimatedReturns,
    maturityAmount,
    yearlyBreakdown,
  };
}

/**
 * Standard Reducing-Balance Loan EMI formula.
 * Handles annualRate === 0 cleanly.
 */
export function calculateEmi(
  principal: number,
  annualRate: number,
  tenureMonths: number
): EmiCalculationResult {
  if (!Number.isFinite(principal) || principal <= 0) {
    throw new Error('Loan principal must be greater than zero.');
  }
  if (!Number.isFinite(annualRate) || annualRate < 0 || annualRate > 40) {
    throw new Error('Annual interest rate must be between 0% and 40%.');
  }
  if (!Number.isFinite(tenureMonths) || tenureMonths < 1 || tenureMonths > 480 || !Number.isInteger(tenureMonths)) {
    throw new Error('Loan tenure must be an integer between 1 and 480 months.');
  }

  const monthlyRate = annualRate / 12 / 100;
  let exactEmi = 0;

  if (monthlyRate === 0) {
    exactEmi = principal / tenureMonths;
  } else {
    const compound = Math.pow(1 + monthlyRate, tenureMonths);
    exactEmi = (principal * monthlyRate * compound) / (compound - 1);
  }

  const monthlyEmi = Math.round(exactEmi);
  const totalPayment = Math.round(exactEmi * tenureMonths);
  const totalInterest = Math.max(0, Math.round(totalPayment - principal));

  const principalPercentage =
    totalPayment > 0 ? roundRupees((principal / totalPayment) * 100) : 100;
  const interestPercentage = roundRupees(Math.max(0, 100 - principalPercentage));

  // Build yearly amortization schedule using exact monthly simulation
  const yearlySchedule: EmiYearlyPoint[] = [];
  let balance = principal;
  let yearPrincipal = 0;
  let yearInterest = 0;

  for (let m = 1; m <= tenureMonths; m++) {
    const interestForMonth = monthlyRate === 0 ? 0 : balance * monthlyRate;
    const principalForMonth = Math.min(balance, exactEmi - interestForMonth);
    balance = Math.max(0, balance - principalForMonth);
    yearPrincipal += principalForMonth;
    yearInterest += interestForMonth;

    if (m % 12 === 0 || m === tenureMonths) {
      yearlySchedule.push({
        year: Math.ceil(m / 12),
        principalPaid: Math.round(yearPrincipal),
        interestPaid: Math.round(yearInterest),
        remainingBalance: Math.round(balance),
      });
      yearPrincipal = 0;
      yearInterest = 0;
    }
  }

  return {
    principal: Math.round(principal),
    annualRate: roundRupees(annualRate),
    tenureMonths,
    monthlyEmi,
    totalPayment,
    totalInterest,
    principalPercentage,
    interestPercentage,
    yearlySchedule,
  };
}

/**
 * Prevents CSV formula injection when exporting financial transactions.
 */
export function sanitizeCsvCell(value: string | number): string {
  const str = String(value ?? '');
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  return `"${formulaSafe.replace(/"/g, '""')}"`;
}
