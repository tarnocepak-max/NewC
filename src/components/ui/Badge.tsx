import type { HTMLAttributes, ReactNode } from 'react';

export type BadgeTone = 'done' | 'pending' | 'cancel' | 'info' | 'neutral' | 'primary';

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  icon?: ReactNode;
  children: ReactNode;
}

const TONE_CLASSES: Record<BadgeTone, string> = {
  done: 'bg-status-done-bg border-status-done-border text-status-done',
  pending: 'bg-status-pending-bg border-status-pending-border text-status-pending',
  cancel: 'bg-status-cancel-bg border-status-cancel-border text-status-cancel',
  info: 'bg-status-info-bg border-status-info-border text-status-info',
  neutral: 'bg-status-neutral-bg border-status-neutral-border text-status-neutral',
  primary: 'bg-primary-soft border-lilac-soft text-primary',
};

export function Badge({
  tone = 'neutral',
  icon,
  className = '',
  children,
  ...rest
}: BadgeProps) {
  return (
    <span
      className={`status-badge-tactile rounded-[8px] px-2.5 inline-flex items-center gap-1 font-semibold border whitespace-nowrap shrink-0 tabular-nums ${TONE_CLASSES[tone]} ${className}`}
      {...rest}
    >
      {icon && <span className="inline-flex shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}
