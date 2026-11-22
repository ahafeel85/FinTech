import { useMemo, useState } from 'react';
import { calculateEmi, formatINR } from '../../lib/calculations/finance.ts';
import { AnimatedRupee } from '../ui/AnimatedRupee.tsx';

export function EmiCalculator({
  compact = false,
  onAskAi,
}: {
  compact?: boolean;
  onAskAi?: (params: { principal: number; annualRate: number; tenureMonths: number }) => void;
}) {
  const [principal, setPrincipal] = useState(2500000);
  const [annualRate, setAnnualRate] = useState(8.5);
  const [tenureYears, setTenureYears] = useState(15);

  const safePrincipal = Math.max(10000, Math.min(100000000, Number(principal) || 10000));
  const safeRate = Math.max(0, Math.min(30, Number(annualRate) || 0));
  const safeYears = Math.max(1, Math.min(30, Math.round(Number(tenureYears) || 1)));
  const tenureMonths = safeYears * 12;

  const result = useMemo(
    () => calculateEmi(safePrincipal, safeRate, tenureMonths),
    [safePrincipal, safeRate, tenureMonths]
  );

  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const principalDash = (result.principalPercentage / 100) * circumference;

  return (
    <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 sm:p-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 pb-5">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">
            Reducing-Balance Loan EMI Calculator
          </h2>
          <p className="text-sm text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
            Calculate monthly Equated Monthly Installments, total interest cost, and yearly principal payoff.
          </p>
        </div>
        {onAskAi && (
          <button
            type="button"
            onClick={() => onAskAi({ principal: safePrincipal, annualRate: safeRate, tenureMonths })}
            className="px-4 py-2 min-h-[40px] rounded-lg border border-[#0E7C66] text-[#0E7C66] dark:text-[#6EE7B7] dark:border-[#6EE7B7]/40 text-sm font-medium hover:bg-[#0E7C66]/8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Explain with AI
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="emi-principal" className="text-sm font-medium">
                Loan Principal (₹)
              </label>
              <input
                id="emi-principal-num"
                type="number"
                min={10000}
                max={100000000}
                step={25000}
                value={principal}
                onChange={(e) => setPrincipal(Number(e.target.value))}
                aria-label="Loan principal in rupees"
                className="w-36 px-3 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono tabular-nums text-sm text-right focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>
            <input
              id="emi-principal"
              type="range"
              min={50000}
              max={10000000}
              step={50000}
              value={Math.min(10000000, safePrincipal)}
              onChange={(e) => setPrincipal(Number(e.target.value))}
              className="w-full accent-[#0E7C66] cursor-pointer"
            />
            <div className="flex justify-between text-xs text-[#10231C]/55 dark:text-[#F3F6F2]/55 font-mono tabular-nums">
              <span>₹50,000</span>
              <span>₹1 Cr+</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="emi-rate" className="text-sm font-medium">
                Annual Interest Rate (% p.a.)
              </label>
              <input
                id="emi-rate-num"
                type="number"
                min={0}
                max={30}
                step={0.1}
                value={annualRate}
                onChange={(e) => setAnnualRate(Number(e.target.value))}
                aria-label="Annual interest rate percentage"
                className="w-24 px-3 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono tabular-nums text-sm text-right focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>
            <input
              id="emi-rate"
              type="range"
              min={0}
              max={24}
              step={0.25}
              value={Math.min(24, safeRate)}
              onChange={(e) => setAnnualRate(Number(e.target.value))}
              className="w-full accent-[#0E7C66] cursor-pointer"
            />
            <div className="flex justify-between text-xs text-[#10231C]/55 dark:text-[#F3F6F2]/55 font-mono tabular-nums">
              <span>0% (No-cost EMI)</span>
              <span>24%</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="emi-tenure" className="text-sm font-medium">
                Loan Tenure (Years)
              </label>
              <input
                id="emi-tenure-num"
                type="number"
                min={1}
                max={30}
                step={1}
                value={tenureYears}
                onChange={(e) => setTenureYears(Number(e.target.value))}
                aria-label="Loan tenure in years"
                className="w-24 px-3 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono tabular-nums text-sm text-right focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>
            <input
              id="emi-tenure"
              type="range"
              min={1}
              max={30}
              step={1}
              value={safeYears}
              onChange={(e) => setTenureYears(Number(e.target.value))}
              className="w-full accent-[#0E7C66] cursor-pointer"
            />
            <div className="flex justify-between text-xs text-[#10231C]/55 dark:text-[#F3F6F2]/55 font-mono tabular-nums">
              <span>1 Yr (12 mo)</span>
              <span>30 Yrs (360 mo)</span>
            </div>
          </div>
        </div>

        <div className="lg:col-span-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
            <div>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Monthly EMI</p>
              <p className="text-2xl font-bold text-[#0E7C66] dark:text-[#F2B632] mt-1">
                <AnimatedRupee value={result.monthlyEmi} />
              </p>
            </div>
            <div>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Total Interest</p>
              <p className="text-xl font-semibold text-[#E4572E] mt-1">
                <AnimatedRupee value={result.totalInterest} />
              </p>
            </div>
            <div>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Total Repayment</p>
              <p className="text-xl font-semibold mt-1">
                <AnimatedRupee value={result.totalPayment} />
              </p>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-8">
            <div className="relative w-40 h-40 shrink-0">
              <svg viewBox="0 0 160 160" className="w-full h-full -rotate-90" role="img" aria-label="Principal vs interest breakdown">
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#E4572E"
                  strokeWidth="18"
                />
                <circle
                  cx="80"
                  cy="80"
                  r={radius}
                  fill="none"
                  stroke="#0E7C66"
                  strokeWidth="18"
                  strokeDasharray={`${principalDash} ${circumference - principalDash}`}
                  className="transition-all duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-[11px] text-[#10231C]/60 dark:text-[#F3F6F2]/60">Principal Share</span>
                <span className="font-mono tabular-nums text-base font-bold">
                  {result.principalPercentage.toFixed(1)}%
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-3">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0E7C66]" />
                  Principal Amount
                </span>
                <span className="font-mono tabular-nums font-medium">{formatINR(result.principal)}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#E4572E]" />
                  Interest Payable ({result.interestPercentage.toFixed(1)}%)
                </span>
                <span className="font-mono tabular-nums font-medium">{formatINR(result.totalInterest)}</span>
              </div>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65 pt-2">
                Calculated for {tenureMonths} monthly installments using the standard reducing-balance method. Processing fees or insurance charges from lenders are excluded.
              </p>
            </div>
          </div>
        </div>
      </div>

      {!compact && (
        <div className="pt-4 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 overflow-x-auto">
          <h3 className="font-display text-sm font-semibold mb-3">Annual Amortization Summary</h3>
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                <th className="py-2 pr-4 font-medium">Year</th>
                <th className="py-2 px-4 font-medium text-right">Principal Paid</th>
                <th className="py-2 px-4 font-medium text-right">Interest Paid</th>
                <th className="py-2 pl-4 font-medium text-right">Ending Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8 font-mono tabular-nums">
              {result.yearlySchedule.map((row) => (
                <tr key={row.year} className="hover:bg-[#10231C]/3 dark:hover:bg-[#F3F6F2]/5">
                  <td className="py-2 pr-4">Year {row.year}</td>
                  <td className="py-2 px-4 text-right text-[#0E7C66] dark:text-[#6EE7B7]">
                    {formatINR(row.principalPaid)}
                  </td>
                  <td className="py-2 px-4 text-right text-[#E4572E]">
                    {formatINR(row.interestPaid)}
                  </td>
                  <td className="py-2 pl-4 text-right font-medium">{formatINR(row.remainingBalance)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
