import {
  forwardRef,
  useRef,
  type ButtonHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { Loader2 } from 'lucide-react';
import {
  GLOW_TOUCH_ON_DARK,
  GLOW_TOUCH_ON_LIGHT,
  GLOW_WHITE_COLOR,
  GlowButton,
} from './GlowButton';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'soft'
  | 'ghost'
  | 'success'
  | 'danger'
  | 'dangerSoft'
  | 'warning';

export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  loadingText?: string;
  fullWidth?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  /** Override automatic glow behavior (defaults to true for md, lg, and sm + fullWidth). */
  glow?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-primary hover:bg-primary-hover text-surface border border-primary/20 shadow-[var(--shadow-tactile-primary)] disabled:bg-ink-muted disabled:border-ink-muted disabled:shadow-none',
  secondary:
    'tactile-control text-ink disabled:opacity-50',
  soft:
    'bg-secondary hover:bg-hover border border-lilac-soft text-primary shadow-[var(--shadow-tactile-control)] disabled:opacity-50',
  ghost:
    'bg-transparent hover:bg-hover border border-transparent text-ink-secondary hover:text-ink disabled:opacity-50',
  success:
    'bg-status-done hover:opacity-95 text-surface border border-status-done/40 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(21,128,61,0.32)] disabled:opacity-50 disabled:shadow-none',
  danger:
    'bg-status-cancel hover:opacity-95 text-surface border border-status-cancel/40 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(186,26,26,0.32)] disabled:opacity-50 disabled:shadow-none',
  dangerSoft:
    'bg-status-cancel-bg hover:opacity-90 border border-status-cancel-border text-status-cancel disabled:opacity-50',
  warning:
    'bg-status-pending hover:opacity-95 text-surface border border-status-pending/40 shadow-[0_1px_0_rgba(255,255,255,0.22)_inset,0_4px_12px_-2px_rgba(180,83,9,0.32)] disabled:opacity-50 disabled:shadow-none',
};

const VARIANT_GLOW: Record<ButtonVariant, { outer: string; touch: string }> = {
  primary: { outer: '#7135B5', touch: GLOW_TOUCH_ON_DARK },
  secondary: { outer: GLOW_WHITE_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  soft: { outer: GLOW_WHITE_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  ghost: { outer: GLOW_WHITE_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  success: { outer: '#15803D', touch: GLOW_TOUCH_ON_DARK },
  danger: { outer: '#BA1A1A', touch: GLOW_TOUCH_ON_DARK },
  dangerSoft: {
    outer: '#BA1A1A',
    touch:
      'radial-gradient(circle, rgba(186, 26, 26, 0.42) 0%, rgba(186, 26, 26, 0.18) 45%, rgba(186, 26, 26, 0) 72%)',
  },
  warning: { outer: '#B45309', touch: GLOW_TOUCH_ON_DARK },
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-[36px] px-3 text-[12px] rounded-[10px] gap-1.5',
  md: 'min-h-[44px] px-4 text-[13px] rounded-[10px] gap-2',
  lg: 'min-h-[48px] px-5 text-[14px] rounded-[12px] gap-2',
  icon: 'min-w-[44px] min-h-[44px] p-0 rounded-[10px] gap-0',
};

function isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    value !== null &&
    (typeof value === 'object' || typeof value === 'function') &&
    typeof (value as { then?: unknown }).then === 'function'
  );
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading = false,
    loadingText,
    fullWidth = false,
    leftIcon,
    rightIcon,
    glow,
    disabled,
    type = 'button',
    className = '',
    onClick,
    children,
    ...rest
  },
  ref,
) {
  const isDisabled = Boolean(disabled || loading);
  const resolvedLoadingLabel = loadingText ?? 'Menyimpan…';
  const defaultGlow = size === 'md' || size === 'lg' || (size === 'sm' && fullWidth);
  const useGlow = glow !== undefined ? glow && size !== 'icon' : defaultGlow;
  const inFlightRef = useRef(false);

  const innerContent = loading ? (
    <>
      <Loader2
        className="w-4 h-4 animate-spin motion-reduce:animate-none shrink-0"
        strokeWidth={2}
        aria-hidden="true"
      />
      {size !== 'icon' && <span>{resolvedLoadingLabel}</span>}
    </>
  ) : (
    <>
      {leftIcon && <span className="inline-flex shrink-0">{leftIcon}</span>}
      {children}
      {rightIcon && <span className="inline-flex shrink-0">{rightIcon}</span>}
    </>
  );

  const sharedClasses = `inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`;

  if (useGlow) {
    const glowTheme = VARIANT_GLOW[variant];
    const gapClass = size === 'sm' ? 'gap-1.5' : 'gap-2';
    return (
      <GlowButton
        ref={ref}
        type={type}
        disabled={isDisabled}
        loading={loading}
        outerGlowColor={glowTheme.outer}
        touchGlowGradient={glowTheme.touch}
        contentClassName={`relative z-[2] inline-flex items-center justify-center ${gapClass}`}
        className={sharedClasses}
        onClick={onClick}
        {...rest}
      >
        {innerContent}
      </GlowButton>
    );
  }

  const handleStandardClick = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (isDisabled || inFlightRef.current) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const result: unknown = onClick?.(e);
    if (isPromiseLike(result)) {
      inFlightRef.current = true;
      Promise.resolve(result).finally(() => {
        inFlightRef.current = false;
      });
    }
  };

  return (
    <button
      ref={ref}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      onClick={handleStandardClick}
      className={`btn-press ${sharedClasses}`}
      {...rest}
    >
      {innerContent}
    </button>
  );
});
