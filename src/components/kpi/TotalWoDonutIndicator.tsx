import { useMemo } from 'react';

export interface TotalWoBreakdown {
  approved: number;
  proses: number;
  belumAssign: number;
  lainnya: number;
}

interface TotalWoDonutIndicatorProps {
  breakdown: TotalWoBreakdown;
  size?: number;
  strokeWidth?: number;
  showLegend?: boolean;
}

interface Segment {
  key: 'approved' | 'proses' | 'belumAssign' | 'lainnya';
  label: string;
  count: number;
  pct: number;
  colorVar: string;
  dotClass: string;
}

/**
 * Largest-remainder rounding so integer percentages always sum strictly to 100% when total > 0.
 */
export function roundPercentagesTo100(counts: number[]): number[] {
  const total = counts.reduce((acc, n) => acc + n, 0);
  if (total <= 0) return counts.map(() => 0);

  const exact = counts.map((c) => (c / total) * 100);
  const floors = exact.map((e) => Math.floor(e));
  let remainder = 100 - floors.reduce((acc, f) => acc + f, 0);

  const indexed = exact
    .map((e, idx) => ({ idx, frac: e - floors[idx], count: counts[idx] }))
    .sort((a, b) => b.frac - a.frac || b.count - a.count);

  let i = 0;
  while (remainder > 0 && i < indexed.length) {
    floors[indexed[i].idx] += 1;
    remainder -= 1;
    i += 1;
  }

  return floors;
}

export function computeTotalWoSegments(breakdown: TotalWoBreakdown): {
  total: number;
  segments: Segment[];
} {
  const rawCounts = [
    Math.max(0, breakdown.approved),
    Math.max(0, breakdown.proses),
    Math.max(0, breakdown.belumAssign),
    Math.max(0, breakdown.lainnya),
  ];
  const sum = rawCounts.reduce((acc, n) => acc + n, 0);
  const pcts = roundPercentagesTo100(rawCounts);

  const list: Segment[] = [
    {
      key: 'approved',
      label: 'Approved',
      count: rawCounts[0],
      pct: pcts[0],
      colorVar: 'var(--color-status-done)',
      dotClass: 'bg-status-done',
    },
    {
      key: 'proses',
      label: 'Proses',
      count: rawCounts[1],
      pct: pcts[1],
      colorVar: 'var(--color-status-info)',
      dotClass: 'bg-status-info',
    },
    {
      key: 'belumAssign',
      label: 'Blm Assign',
      count: rawCounts[2],
      pct: pcts[2],
      colorVar: 'var(--color-status-pending)',
      dotClass: 'bg-status-pending',
    },
    {
      key: 'lainnya',
      label: 'Lainnya',
      count: rawCounts[3],
      pct: pcts[3],
      colorVar: 'var(--color-status-neutral)',
      dotClass: 'bg-status-neutral',
    },
  ];

  return { total: sum, segments: list };
}

export function TotalWoDonutIndicator({
  breakdown,
  size = 48,
  strokeWidth = 6,
  showLegend = false,
}: TotalWoDonutIndicatorProps) {
  const { total, segments } = useMemo(
    () => computeTotalWoSegments(breakdown),
    [breakdown],
  );

  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const center = size / 2;

  let cumulativeOffset = 0;

  return (
    <div className="flex flex-col gap-2">
      <div
        className="relative shrink-0"
        style={{ width: size, height: size }}
        role="img"
        aria-label={
          total > 0
            ? `Distribusi Total WO: ${segments.map((s) => `${s.label} ${s.pct}%`).join(', ')}`
            : 'Distribusi Total WO: belum ada data'
        }
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="none"
            stroke="var(--color-secondary)"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            segments.map((seg) => {
              if (seg.count <= 0) return null;
              const segLen = (seg.count / total) * circumference;
              const dashOffset = -cumulativeOffset;
              cumulativeOffset += segLen;
              return (
                <circle
                  key={seg.key}
                  cx={center}
                  cy={center}
                  r={radius}
                  fill="none"
                  stroke={seg.colorVar}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${segLen} ${circumference - segLen}`}
                  strokeDashoffset={dashOffset}
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>
        <span className="absolute inset-0 flex items-center justify-center font-code text-[9.5px] font-semibold text-ink tabular-nums">
          {total > 0 ? `${segments[0].pct}%` : '0%'}
        </span>
      </div>

      {showLegend && <TotalWoLegend breakdown={breakdown} />}
    </div>
  );
}

export function TotalWoLegend({ breakdown }: { breakdown: TotalWoBreakdown }) {
  const { segments } = useMemo(() => computeTotalWoSegments(breakdown), [breakdown]);
  return (
    <div className="grid grid-cols-2 gap-x-2.5 gap-y-0.5 w-full text-[10.5px] leading-4 text-ink-secondary">
      {segments.map((seg) => (
        <div key={seg.key} className="flex items-center justify-between gap-1 min-w-0">
          <span className="inline-flex items-center gap-1 min-w-0">
            <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full shrink-0 ${seg.dotClass}`} />
            <span className="truncate">{seg.label}</span>
          </span>
          <span className="font-code font-medium text-ink tabular-nums shrink-0">
            {seg.pct}%
          </span>
        </div>
      ))}
    </div>
  );
}
