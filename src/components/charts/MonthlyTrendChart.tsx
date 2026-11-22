import { formatCompactINR } from '../../lib/calculations/finance.ts';

export interface MonthlyTrendPoint {
  monthLabel: string;
  income: number;
  expense: number;
}

export function MonthlyTrendChart({ data }: { data: MonthlyTrendPoint[] }) {
  const maxVal = Math.max(
    1,
    ...data.flatMap((d) => [d.income, d.expense])
  );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-end gap-5 text-xs text-[#10231C]/70 dark:text-[#F3F6F2]/75">
        <span className="inline-flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#0E7C66]" aria-hidden="true" />
          Income
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#E4572E]" aria-hidden="true" />
          Expenses
        </span>
      </div>

      <div className="grid grid-cols-3 sm:grid-cols-6 gap-4 items-end h-52 pt-4 border-b border-[#10231C]/10 dark:border-[#F3F6F2]/10">
        {data.map((point) => {
          const incomePct = Math.round((point.income / maxVal) * 100);
          const expensePct = Math.round((point.expense / maxVal) * 100);

          return (
            <div key={point.monthLabel} className="flex flex-col items-center h-full justify-end gap-2">
              <div className="w-full flex items-end justify-center gap-1.5 flex-1">
                <div className="w-5 sm:w-6 h-full flex items-end">
                  <div
                    className="w-full rounded-t bg-[#0E7C66] transition-transform duration-300 origin-bottom"
                    style={{ height: `${Math.max(4, incomePct)}%` }}
                    title={`Income (${point.monthLabel}): ${formatCompactINR(point.income)}`}
                  />
                </div>
                <div className="w-5 sm:w-6 h-full flex items-end">
                  <div
                    className="w-full rounded-t bg-[#E4572E] transition-transform duration-300 origin-bottom"
                    style={{ height: `${Math.max(4, expensePct)}%` }}
                    title={`Expenses (${point.monthLabel}): ${formatCompactINR(point.expense)}`}
                  />
                </div>
              </div>
              <div className="text-center pb-2">
                <p className="text-xs font-medium">{point.monthLabel}</p>
                <p className="text-[11px] font-mono tabular-nums text-[#10231C]/60 dark:text-[#F3F6F2]/60">
                  {formatCompactINR(point.expense)}
                </p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
