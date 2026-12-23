import { useState } from 'react';
import type { DailyUploadPoint } from '../types/recording';
import { formatFileSize, formatGb } from '../utils/format';

interface UploadIntensityChartProps {
  data: DailyUploadPoint[];
  total7DaysBytes: number;
}

export function UploadIntensityChart({
  data,
  total7DaysBytes,
}: UploadIntensityChartProps) {
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const width = 640;
  const height = 240;
  const padLeft = 56;
  const padRight = 24;
  const padTop = 28;
  const padBottom = 36;

  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxDataGb = Math.max(...data.map((d) => d.gb), 0);
  // Pick a clean y-axis max (at least 2.5 GB in demo, or clean ceiling)
  const rawMax = maxDataGb <= 0 ? 1 : maxDataGb * 1.22;
  const step = rawMax <= 1 ? 0.25 : rawMax <= 3 ? 0.5 : rawMax <= 6 ? 1 : Math.ceil(rawMax / 5);
  const yMax = Math.max(step * 5, Math.ceil(rawMax / step) * step);
  const yTicks = Array.from({ length: 6 }, (_, i) => Number((i * (yMax / 5)).toFixed(2)));

  const points = data.map((item, index) => {
    const x =
      data.length > 1
        ? padLeft + (index / (data.length - 1)) * plotW
        : padLeft + plotW / 2;
    const ratio = yMax > 0 ? Math.min(1, item.gb / yMax) : 0;
    const y = padTop + plotH - ratio * plotH;
    return { x, y, item };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const hoveredPoint = hoveredIndex !== null ? points[hoveredIndex] : null;

  return (
    <div className="flex h-full flex-col rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold text-slate-900">
          Intensitas Upload (7 Hari Terakhir)
        </h2>
        <span className="text-xs font-semibold text-[#2563EB]">
          Total 7 Hari: {formatGb(total7DaysBytes)}
        </span>
      </div>

      <div className="mb-1 text-[11px] font-medium text-slate-400">Upload (GB)</div>

      <div className="relative w-full flex-1">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-56 w-full overflow-visible sm:h-60"
          role="img"
          aria-label="Grafik Intensitas Upload 7 Hari Terakhir"
        >
          <defs>
            <linearGradient id="uploadAreaGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.02" />
            </linearGradient>
          </defs>

          {/* Horizontal Grid Lines + Y Labels */}
          {yTicks.map((tickVal, idx) => {
            const y = padTop + plotH - (tickVal / yMax) * plotH;
            return (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth="1"
                  strokeDasharray={idx === 0 ? undefined : '3 3'}
                />
                <text
                  x={padLeft - 10}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-400 text-[11px]"
                >
                  {tickVal === 0 ? '0 GB' : `${tickVal} GB`}
                </text>
              </g>
            );
          })}

          {/* Area Fill */}
          {areaPath && <path d={areaPath} fill="url(#uploadAreaGradient)" />}

          {/* Line Stroke */}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#2563EB"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Hover vertical guide */}
          {hoveredPoint && (
            <line
              x1={hoveredPoint.x}
              y1={padTop}
              x2={hoveredPoint.x}
              y2={padTop + plotH}
              stroke="#93C5FD"
              strokeWidth="1.5"
              strokeDasharray="3 3"
            />
          )}

          {/* Data Points & X Axis Labels */}
          {points.map((pt, idx) => {
            const isHovered = hoveredIndex === idx;
            return (
              <g key={pt.item.dateKey}>
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isHovered ? 6.5 : 4.5}
                  fill="#2563EB"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  className="transition-all"
                />
                <text
                  x={pt.x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[11px] ${
                    pt.item.isToday
                      ? 'fill-[#2563EB] font-semibold'
                      : 'fill-slate-500 font-normal'
                  }`}
                >
                  {pt.item.label}
                </text>
                {/* Invisible wider hit target */}
                <rect
                  x={pt.x - plotW / Math.max(points.length * 2, 2)}
                  y={padTop - 10}
                  width={plotW / Math.max(points.length, 1)}
                  height={plotH + 30}
                  fill="transparent"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoveredIndex(idx)}
                  onMouseLeave={() => setHoveredIndex(null)}
                />
              </g>
            );
          })}
        </svg>

        {/* Tooltip */}
        {hoveredPoint && (
          <div
            className="pointer-events-none absolute top-2 z-10 -translate-x-1/2 rounded-lg border border-slate-200 bg-slate-900 px-3 py-1.5 text-xs text-white shadow-lg"
            style={{
              left: `${(hoveredPoint.x / width) * 100}%`,
            }}
          >
            <div className="font-semibold">{hoveredPoint.item.label}</div>
            <div className="text-blue-300">
              {formatFileSize(hoveredPoint.item.bytes)} ({hoveredPoint.item.count} file)
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
