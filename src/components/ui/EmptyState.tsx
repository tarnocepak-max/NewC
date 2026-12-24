import type { ReactNode } from 'react';
import { Card } from './Card';

export interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  className = '',
}: EmptyStateProps) {
  return (
    <Card
      padding="lg"
      radius="sm"
      className={`text-center flex flex-col items-center justify-center gap-2 ${className}`}
    >
      {icon && (
        <div className="w-11 h-11 rounded-[12px] bg-secondary border border-border text-primary flex items-center justify-center mb-1">
          {icon}
        </div>
      )}
      <p className="font-display text-[14px] font-semibold text-ink">{title}</p>
      {description && (
        <p className="text-[12px] text-ink-muted max-w-sm leading-relaxed">{description}</p>
      )}
      {action && <div className="pt-2">{action}</div>}
    </Card>
  );
}
