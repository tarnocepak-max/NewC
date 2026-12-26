import { useId, type ReactNode } from 'react';

export interface TooltipProps {
  label: string;
  placement?: 'top' | 'bottom';
  align?: 'center' | 'start' | 'end';
  className?: string;
  children: ReactNode;
}

/**
 * Tooltip ringan berbasis CSS (tanpa library eksternal).
 * Hanya tampil pada hover desktop (`@media (hover: hover)`) atau fokus keyboard,
 * sehingga tidak pernah menempel di layar sentuh.
 */
export function Tooltip({
  label,
  placement = 'bottom',
  align = 'center',
  className = '',
  children,
}: TooltipProps) {
  const id = useId();
  if (!label) return <>{children}</>;

  return (
    <span
      className={`tooltip-trigger ${className}`}
      aria-describedby={id}
    >
      {children}
      <span
        id={id}
        role="tooltip"
        data-placement={placement}
        data-align={align}
        className="tooltip-bubble"
      >
        {label}
      </span>
    </span>
  );
}
