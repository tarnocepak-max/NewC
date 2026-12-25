import { CheckCircle2 } from 'lucide-react';

export interface SuccessMarkProps {
  label: string;
  description?: string;
  compact?: boolean;
  className?: string;
}

export function SuccessMark({
  label,
  description,
  compact = false,
  className = '',
}: SuccessMarkProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`success-mark-pop rounded-[12px] bg-status-done-bg border border-status-done-border text-status-done flex items-start gap-2 ${
        compact ? 'px-3 py-2 text-[12px]' : 'px-3.5 py-2.5 text-[12.5px]'
      } ${className}`}
    >
      <CheckCircle2
        className={`shrink-0 ${compact ? 'w-4 h-4 mt-px' : 'w-4.5 h-4.5 mt-0.5'}`}
        strokeWidth={2}
        aria-hidden="true"
      />
      <div className="min-w-0 space-y-0.5">
        <p className="font-semibold leading-snug">{label}</p>
        {description && (
          <p className="text-[11.5px] text-ink-secondary leading-snug">{description}</p>
        )}
      </div>
    </div>
  );
}
