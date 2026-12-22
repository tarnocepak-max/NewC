import { formatClockWIB } from '../../lib/date';

interface KpiFreshnessBadgeProps {
  updatedAtIso: string | null;
  loading?: boolean;
  labelOverride?: string;
}

export function KpiFreshnessBadge({
  updatedAtIso,
  loading = false,
  labelOverride,
}: KpiFreshnessBadgeProps) {
  if (loading && !updatedAtIso) {
    return (
      <span
        aria-hidden="true"
        className="inline-block h-3.5 w-24 rounded-md skeleton-shimmer"
      />
    );
  }

  let text = labelOverride ?? 'Menunggu data';
  if (!labelOverride && updatedAtIso) {
    const parsed = new Date(updatedAtIso);
    if (!Number.isNaN(parsed.getTime())) {
      text = `Diperbarui ${formatClockWIB(parsed)}`;
    }
  }

  return (
    <span className="inline-flex items-center gap-1 text-[11px] leading-4 text-ink-muted whitespace-nowrap truncate">
      <span className="font-code tabular-nums">{text}</span>
    </span>
  );
}
