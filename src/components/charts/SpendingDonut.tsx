import { useState } from 'react';
import { formatINR } from '../../lib/calculations/finance.ts';

export interface SpendingSlice {
  category: string;
  amount: number;
  color: string;
}

const CATEGORY_COLORS: Record<string, string> = {
  Food: '#0E7C66',
  Bills: '#1E5245',
  Shopping: '#F2B632',
  Transport: '#3A9D89',
  Entertainment: '#E4572E',
  Other: '#6B8278',
};

export function getCategoryColor(category: string): string {
  return CATEGORY_COLORS[category] || '#6B8278';
}

export function SpendingDonut({
  slices,
  centerLabel = 'Total Spend',
}: {
  slices: SpendingSlice[];
  centerLabel?: string;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const total = slices.reduce((acc, s) => acc + s.amount, 0);

  const radius = 78;
  const circumference = 2 * Math.PI * radius;

  let cumulativeOffset = 0;
  const segments = slices
    .filter((s) => s.amount > 0)
    .map((slice) => {
      const pct = total > 0 ? slice.amount / total : 0;
      const dashLength = pct * circumference;
      const offset = cumulativeOffset;
      cumulativeOffset += dashLength;
      return {
        ...slice,
        pct: Math.round(pct * 1000) / 10,
        dashArray: `${dashLength} ${circumference - dashLength}`,
        dashOffset: -offset,
      };
    });

  const activeSlice = segments.find((s) => s.category === hovered);

  return (
    <div className="flex flex-col sm:flex-row items-center gap-8">
      <div className="relative w-52 h-52 shrink-0 flex items-center justify-center">
        <svg viewBox="0 0 200 200" className="w-full h-full -rotate-90" role="img" aria-label="Spending distribution chart">
          <circle
            cx="100"
            cy="100"
            r={radius}
            fill="none"
            stroke="currentColor"
            strokeWidth="22"
            className="text-[#10231C]/8 dark:text-[#F3F6F2]/10"
          />
          {segments.map((seg) => {
            const isDimmed = hovered !== null && hovered !== seg.category;
            return (
              <circle
                key={seg.category}
                cx="100"
                cy="100"
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={hovered === seg.category ? 26 : 22}
                strokeDasharray={seg.dashArray}
                strokeDashoffset={seg.dashOffset}
                className="transition-all duration-200 cursor-pointer"
                style={{ opacity: isDimmed ? 0.35 : 1 }}
                onMouseEnter={() => setHovered(seg.category)}
                onMouseLeave={() => setHovered(null)}
              />
            );
          })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-4 pointer-events-none">
          <span className="text-xs text-[#10231C]/65 dark:text-[#F3F6F2]/70">
            {activeSlice ? activeSlice.category : centerLabel}
          </span>
          <span className="font-mono tabular-nums text-lg font-semibold mt-0.5">
            {formatINR(activeSlice ? activeSlice.amount : total)}
          </span>
          {activeSlice && (
            <span className="font-mono tabular-nums text-xs text-[#0E7C66] dark:text-[#F2B632]">
              {activeSlice.pct}%
            </span>
          )}
        </div>
      </div>

      <div className="flex-1 w-full space-y-2.5">
        {slices.map((slice) => {
          const pct = total > 0 ? ((slice.amount / total) * 100).toFixed(1) : '0.0';
          return (
            <div
              key={slice.category}
              onMouseEnter={() => setHovered(slice.category)}
              onMouseLeave={() => setHovered(null)}
              className="flex items-center justify-between gap-4 py-1.5 px-2 rounded-md hover:bg-[#10231C]/5 dark:hover:bg-[#F3F6F2]/5 transition-colors cursor-default"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="w-2.5 h-2.5 rounded-sm shrink-0"
                  style={{ backgroundColor: slice.color }}
                  aria-hidden="true"
                />
                <span className="text-sm font-medium truncate">{slice.category}</span>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-sm shrink-0">
                <span className="text-xs text-[#10231C]/60 dark:text-[#F3F6F2]/65">{pct}%</span>
                <span className="font-medium w-24 text-right">{formatINR(slice.amount)}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
