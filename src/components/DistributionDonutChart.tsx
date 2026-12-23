import { useState } from 'react';
import type { FormatDistributionItem } from '../types/recording';
import { formatNumberID } from '../utils/format';

interface DistributionDonutChartProps {
  distribution: FormatDistributionItem[];
  totalCount: number;
}

export function DistributionDonutChart({
  distribution,
  totalCount,
}: DistributionDonutChartProps) {
  const [hoveredFormat, setHoveredFormat] = useState<string | null>(null);

  const size = 180;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 64;
  const strokeWidth = 24;
  const circumference = 2 * Math.PI * radius;

  const segments = distribution.map((item, idx) => {
    const priorFraction =
      totalCount > 0
        ? distribution
            .slice(0, idx)
            .reduce((sum, prev) => sum + prev.count / totalCount, 0)
        : 0;
    const fraction = totalCount > 0 ? item.count / totalCount : 0;
    const dashLength = fraction * circumference;
    const dashOffset = -priorFraction * circumference;
    return {
      ...item,
      fraction,
      dashLength,
      dashOffset,
    };
  });

  const hoveredItem = distribution.find((d) => d.format === hoveredFormat);

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <h2 className="mb-4 text-[15px] font-bold text-slate-900">
        Distribusi Format Rekaman
      </h2>

      <div className="flex flex-1 flex-col items-center justify-center gap-6 sm:flex-row sm:justify-around">
        {/* Donut SVG */}
        <div className="relative flex items-center justify-center">
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            className="-rotate-90"
            role="img"
            aria-label="Diagram Distribusi Format Rekaman"
          >
            <circle
              cx={cx}
              cy={cy}
              r={radius}
              fill="none"
              stroke="#F1F5F9"
              strokeWidth={strokeWidth}
            />

            {totalCount > 0 &&
              segments.map((seg) => {
                if (seg.count <= 0) return null;
                const isHovered = hoveredFormat === seg.format;
                return (
                  <circle
                    key={seg.format}
                    cx={cx}
                    cy={cy}
                    r={radius}
                    fill="none"
                    stroke={seg.color}
                    strokeWidth={isHovered ? strokeWidth + 4 : strokeWidth}
                    strokeDasharray={`${seg.dashLength} ${circumference}`}
                    strokeDashoffset={seg.dashOffset}
                    className="cursor-pointer transition-all duration-200"
                    onMouseEnter={() => setHoveredFormat(seg.format)}
                    onMouseLeave={() => setHoveredFormat(null)}
                  />
                );
              })}
          </svg>

          {/* Center total */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
            <span className="text-xl font-extrabold tracking-tight text-slate-900">
              {hoveredItem
                ? formatNumberID(hoveredItem.count)
                : formatNumberID(totalCount)}
            </span>
            <span className="text-xs font-medium text-slate-500">
              {hoveredItem ? hoveredItem.format : 'Total File'}
            </span>
          </div>
        </div>

        {/* Legend */}
        <div className="w-full max-w-[240px] space-y-3">
          {distribution.map((item) => {
            const isHovered = hoveredFormat === item.format;
            return (
              <div
                key={item.format}
                onMouseEnter={() => setHoveredFormat(item.format)}
                onMouseLeave={() => setHoveredFormat(null)}
                className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg px-2 py-1 text-sm transition ${
                  isHovered ? 'bg-slate-50' : ''
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: item.color }}
                  />
                  <span className="font-medium text-slate-700">{item.format}</span>
                </div>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {formatNumberID(item.count)}{' '}
                  <span className="font-normal text-slate-500">
                    ({item.percentage.toFixed(1)}%)
                  </span>
                </span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
