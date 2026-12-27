import { Badge, resolveStatusBadge, type BadgeSize } from './ui';

interface StatusTextProps {
  status: string;
  size?: BadgeSize;
  dot?: boolean;
  labelOverride?: string;
  className?: string;
}

export function StatusText({
  status,
  size = 'compact',
  dot,
  labelOverride,
  className = '',
}: StatusTextProps) {
  const resolved = resolveStatusBadge(status);

  return (
    <Badge
      variant={resolved.variant}
      size={size}
      dot={dot ?? resolved.showDot}
      glossy
      className={className}
    >
      {labelOverride ?? resolved.label}
    </Badge>
  );
}
