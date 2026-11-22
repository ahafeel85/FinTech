import { useMemo, useState } from 'react';
import { calculateSip, formatCompactINR, formatINR } from '../../lib/calculations/finance.ts';
import { AnimatedRupee } from '../ui/AnimatedRupee.tsx';

export function SipCalculator({
  compact = false,
  onAskAi,
}: {
  compact?: boolean;
  onAskAi?: (params: { monthlyInvestment: number; years: number; annualRate: number }) => void;
}) {
  const [monthlyInvestment, setMonthlyInvestment] = useState(10000);
  const [years, setYears] = useState(12);
  const [annualRate, setAnnualRate] = useState(12);
  const [hoverYear, setHoverYear] = useState<number | null>(null);

  const safeMonthly = Math.max(500, Math.min(500000, Number(monthlyInvestment) || 500));
  const safeYears = Math.max(1, Math.min(40, Math.round(Number(years) || 1)));
  const safeRate = Math.max(0, Math.min(30, Number(annualRate) || 0));

  const result = useMemo(
    () => calculateSip(safeMonthly, safeYears, safeRate),
    [safeMonthly, safeYears, safeRate]
  );

  const maxChartValue = Math.max(1, result.maturityAmount);
  const activePoint =
    hoverYear !== null
      ? result.yearlyBreakdown.find((p) => p.year === hoverYear)
      : result.yearlyBreakdown[result.yearlyBreakdown.length - 1];

  return (
    <div className="bg-white dark:bg-[#14251D] border border-[#10231C]/10 dark:border-[#F3F6F2]/10 rounded-xl p-6 sm:p-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 pb-5">
        <div>
          <h2 className="font-display text-xl sm:text-2xl font-semibold tracking-tight">
            Systematic Investment Plan (SIP) Calculator
          </h2>
          <p className="text-sm text-[#10231C]/70 dark:text-[#F3F6F2]/75 mt-1">
            Model disciplined monthly mutual fund investments with compounding across Indian market horizons.
          </p>
        </div>
        {onAskAi && (
          <button
            type="button"
            onClick={() => onAskAi({ monthlyInvestment: safeMonthly, years: safeYears, annualRate: safeRate })}
            className="px-4 py-2 min-h-[40px] rounded-lg border border-[#0E7C66] text-[#0E7C66] dark:text-[#6EE7B7] dark:border-[#6EE7B7]/40 text-sm font-medium hover:bg-[#0E7C66]/8 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Explain with AI
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Controls */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="sip-monthly" className="text-sm font-medium">
                Monthly Investment (₹)
              </label>
              <input
                id="sip-monthly-num"
                type="number"
                min={500}
                max={500000}
                step={500}
                value={monthlyInvestment}
                onChange={(e) => setMonthlyInvestment(Number(e.target.value))}
                aria-label="Monthly SIP amount in rupees"
                className="w-32 px-3 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono tabular-nums text-sm text-right focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>
            <input
              id="sip-monthly"
              type="range"
              min={500}
              max={100000}
              step={500}
              value={Math.min(100000, safeMonthly)}
              onChange={(e) => setMonthlyInvestment(Number(e.target.value))}
              className="w-full accent-[#0E7C66] cursor-pointer"
            />
            <div className="flex justify-between text-xs text-[#10231C]/55 dark:text-[#F3F6F2]/55 font-mono tabular-nums">
              <span>₹500</span>
              <span>₹1,00,000+</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="sip-years" className="text-sm font-medium">
                Investment Duration (Years)
              </label>
              <input
                id="sip-years-num"
                type="number"
                min={1}
                max={40}
                step={1}
                value={years}
                onChange={(e) => setYears(Number(e.target.value))}
                aria-label="SIP duration in years"
                className="w-24 px-3 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono tabular-nums text-sm text-right focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>
            <input
              id="sip-years"
              type="range"
              min={1}
              max={40}
              step={1}
              value={safeYears}
              onChange={(e) => setYears(Number(e.target.value))}
              className="w-full accent-[#0E7C66] cursor-pointer"
            />
            <div className="flex justify-between text-xs text-[#10231C]/55 dark:text-[#F3F6F2]/55 font-mono tabular-nums">
              <span>1 Yr</span>
              <span>40 Yrs</span>
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="sip-rate" className="text-sm font-medium">
                Expected Annual Return (% p.a.)
              </label>
              <input
                id="sip-rate-num"
                type="number"
                min={0}
                max={30}
                step={0.5}
                value={annualRate}
                onChange={(e) => setAnnualRate(Number(e.target.value))}
                aria-label="Expected annual return percentage"
                className="w-24 px-3 py-1.5 rounded-lg border border-[#10231C]/15 dark:border-[#F3F6F2]/15 bg-[#F3F6F2] dark:bg-[#0B1712] font-mono tabular-nums text-sm text-right focus-visible:outline-2 focus-visible:outline-[#0E7C66]"
              />
            </div>
            <input
              id="sip-rate"
              type="range"
              min={0}
              max={30}
              step={0.5}
              value={safeRate}
              onChange={(e) => setAnnualRate(Number(e.target.value))}
              className="w-full accent-[#0E7C66] cursor-pointer"
            />
            <div className="flex justify-between text-xs text-[#10231C]/55 dark:text-[#F3F6F2]/55 font-mono tabular-nums">
              <span>0% (Zero-return)</span>
              <span>30%</span>
            </div>
          </div>
        </div>

        {/* Outputs & Visualization */}
        <div className="lg:col-span-7 space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-5 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
            <div>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Total Invested</p>
              <p className="text-xl font-semibold mt-1">
                <AnimatedRupee value={result.totalInvested} />
              </p>
            </div>
            <div>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Estimated Returns</p>
              <p className="text-xl font-semibold text-[#0E7C66] dark:text-[#6EE7B7] mt-1">
                <AnimatedRupee value={result.estimatedReturns} />
              </p>
            </div>
            <div>
              <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">Estimated Maturity</p>
              <p className="text-2xl font-bold text-[#10231C] dark:text-[#F2B632] mt-1">
                <AnimatedRupee value={result.maturityAmount} />
              </p>
            </div>
          </div>

          {/* Interactive SVG Growth Chart */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75">
              <span>
                {activePoint
                  ? `Year ${activePoint.year}: Invested ${formatCompactINR(activePoint.invested)} · Total ${formatCompactINR(activePoint.totalValue)}`
                  : 'Yearly Wealth Projection'}
              </span>
              <div className="flex items-center gap-4">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#10231C]/30 dark:bg-[#F3F6F2]/30" />
                  Invested
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-sm bg-[#0E7C66]" />
                  Returns
                </span>
              </div>
            </div>

            <div className="h-48 flex items-end gap-1 pt-2 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
              {result.yearlyBreakdown.map((pt) => {
                const totalHeightPct = Math.max(3, Math.round((pt.totalValue / maxChartValue) * 100));
                const investedRatio = pt.totalValue > 0 ? (pt.invested / pt.totalValue) * 100 : 100;
                const isSelected = hoverYear === pt.year;

                return (
                  <button
                    key={pt.year}
                    type="button"
                    onMouseEnter={() => setHoverYear(pt.year)}
                    onMouseLeave={() => setHoverYear(null)}
                    onFocus={() => setHoverYear(pt.year)}
                    aria-label={`Year ${pt.year}: Total ${formatINR(pt.totalValue)}`}
                    className="flex-1 h-full flex flex-col justify-end group cursor-pointer focus-visible:outline-none"
                  >
                    <div
                      className={`w-full rounded-t overflow-hidden flex flex-col justify-end transition-opacity ${
                        hoverYear !== null && !isSelected ? 'opacity-55' : 'opacity-100'
                      }`}
                      style={{ height: `${totalHeightPct}%` }}
                    >
                      <div
                        className="w-full bg-[#0E7C66]"
                        style={{ height: `${Math.max(0, 100 - investedRatio)}%` }}
                      />
                      <div
                        className="w-full bg-[#10231C]/25 dark:bg-[#F3F6F2]/25"
                        style={{ height: `${investedRatio}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-[#10231C]/55 dark:text-[#F3F6F2]/55">
              <span>Yr 1</span>
              {safeYears > 2 && <span>Yr {Math.ceil(safeYears / 2)}</span>}
              <span>Yr {safeYears}</span>
            </div>
          </div>

          <p className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65 leading-relaxed">
            Disclaimer: Projected maturity amounts are mathematical estimates assuming constant monthly compounding at {safeRate}% p.a. Mutual fund and market-linked returns are subject to market risk and are not guaranteed.
          </p>
        </div>
      </div>

      {!compact && (
        <div className="pt-4 border-t border-[#10231C]/10 dark:border-[#F3F6F2]/10 overflow-x-auto">
          <h3 className="font-display text-sm font-semibold mb-3">Year-by-Year Compounding Schedule</h3>
          <table className="w-full text-sm text-left border-collapse">
            <thead>
              <tr className="border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10 text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/65">
                <th className="py-2 pr-4 font-medium">Year</th>
                <th className="py-2 px-4 font-medium text-right">Amount Invested</th>
                <th className="py-2 px-4 font-medium text-right">Estimated Returns</th>
                <th className="py-2 pl-4 font-medium text-right">Projected Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#10231C]/8 dark:divide-[#F3F6F2]/8 font-mono tabular-nums">
              {result.yearlyBreakdown.map((row) => (
                <tr key={row.year} className="hover:bg-[#10231C]/3 dark:hover:bg-[#F3F6F2]/5">
                  <td className="py-2 pr-4">Year {row.year}</td>
                  <td className="py-2 px-4 text-right">{formatINR(row.invested)}</td>
                  <td className="py-2 px-4 text-right text-[#0E7C66] dark:text-[#6EE7B7]">
                    {formatINR(row.returns)}
                  </td>
                  <td className="py-2 pl-4 text-right font-semibold">{formatINR(row.totalValue)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
