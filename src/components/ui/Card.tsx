import type { HTMLAttributes, ReactNode } from 'react';

export type CardVariant = 'default' | 'interactive' | 'selected' | 'subtle';
export type CardPadding = 'none' | 'sm' | 'md' | 'lg';
export type CardRadius = 'sm' | 'md';

export interface CardProps extends HTMLAttributes<HTMLDivElement> {
  as?: 'div' | 'section' | 'article';
  variant?: CardVariant;
  padding?: CardPadding;
  radius?: CardRadius;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<CardVariant, string> = {
  default: 'tactile-card',
  interactive: 'tactile-card-interactive',
  selected: 'tactile-card-selected',
  subtle: 'bg-secondary/50 border border-border',
};

const PADDING_CLASSES: Record<CardPadding, string> = {
  none: '',
  sm: 'p-3',
  md: 'p-4',
  lg: 'p-4 sm:p-5',
};

const RADIUS_CLASSES: Record<CardRadius, string> = {
  sm: 'rounded-[14px]',
  md: 'rounded-[18px]',
};

export function Card({
  as = 'div',
  variant = 'default',
  padding = 'md',
  radius = 'md',
  className = '',
  children,
  ...rest
}: CardProps) {
  const Tag = as;
  return (
    <Tag
      className={`${VARIANT_CLASSES[variant]} ${RADIUS_CLASSES[radius]} ${PADDING_CLASSES[padding]} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}
