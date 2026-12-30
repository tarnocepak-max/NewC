import {
  forwardRef,
  useCallback,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from 'react';
import { Loader2 } from 'lucide-react';
import { useOptionalThemePreference } from '../../context/ThemePreferenceCore';
import { attachLiquidGlass } from '../installer/liquidGlass';
import {
  GLOW_DANGER_COLOR,
  GLOW_NEUTRAL_COLOR,
  GLOW_PRIMARY_COLOR,
  GLOW_SUCCESS_COLOR,
  GLOW_TOUCH_ON_DARK,
  GLOW_TOUCH_ON_LIGHT,
  GLOW_WARNING_COLOR,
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
  /** Override automatic glow behavior (defaults to true for primary md/lg or explicit glow=true). */
  glow?: boolean;
  /** Attach full Chromium liquid glass refraction on standalone primary buttons in light mode. */
  liquidGlass?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary: 'mj-btn-glass mj-btn-glass-primary disabled:bg-ink-muted disabled:border-ink-muted disabled:opacity-65',
  secondary: 'mj-btn-glass mj-btn-glass-secondary disabled:opacity-50',
  soft: 'mj-btn-glass mj-btn-glass-soft disabled:opacity-50',
  ghost:
    'mj-btn-glass mj-btn-glass-ghost bg-transparent border border-transparent text-ink-secondary hover:text-ink disabled:opacity-50',
  success: 'mj-btn-glass mj-btn-glass-success disabled:opacity-50',
  danger: 'mj-btn-glass mj-btn-glass-danger disabled:opacity-50',
  dangerSoft: 'mj-btn-glass mj-btn-glass-danger-soft disabled:opacity-50',
  warning: 'mj-btn-glass mj-btn-glass-warning disabled:opacity-50',
};

const VARIANT_GLOW: Record<ButtonVariant, { outer: string; touch: string }> = {
  primary: { outer: GLOW_PRIMARY_COLOR, touch: GLOW_TOUCH_ON_DARK },
  secondary: { outer: GLOW_NEUTRAL_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  soft: { outer: GLOW_NEUTRAL_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  ghost: { outer: GLOW_NEUTRAL_COLOR, touch: GLOW_TOUCH_ON_LIGHT },
  success: { outer: GLOW_SUCCESS_COLOR, touch: GLOW_TOUCH_ON_DARK },
  danger: { outer: GLOW_DANGER_COLOR, touch: GLOW_TOUCH_ON_DARK },
  dangerSoft: {
    outer: GLOW_DANGER_COLOR,
    touch:
      'radial-gradient(circle, rgba(186, 26, 26, 0.34) 0%, rgba(186, 26, 26, 0.14) 45%, rgba(186, 26, 26, 0) 72%)',
  },
  warning: { outer: GLOW_WARNING_COLOR, touch: GLOW_TOUCH_ON_DARK },
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-[36px] px-4 text-[12px] rounded-full gap-1.5',
  md: 'min-h-[44px] px-5 text-[13px] rounded-full gap-2',
  lg: 'min-h-[48px] px-6 text-[14px] rounded-full gap-2',
  icon: 'min-w-[44px] min-h-[44px] sm:min-w-[40px] sm:min-h-[40px] p-0 rounded-full gap-0',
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
    liquidGlass = false,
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
  // Restrained glow by default: primary emphasis actions or explicit glow={true}.
  const defaultGlow =
    variant === 'primary' && (size === 'md' || size === 'lg' || (size === 'sm' && fullWidth));
  const useGlow = glow !== undefined ? glow && size !== 'icon' : defaultGlow;
  const inFlightRef = useRef(false);
  const elRef = useRef<HTMLButtonElement | null>(null);
  const mergedRef = useCallback(
    (node: HTMLButtonElement | null) => {
      elRef.current = node;
      if (typeof ref === 'function') {
        ref(node);
      } else if (ref) {
        ref.current = node;
      }
    },
    [ref],
  );
  const themePref = useOptionalThemePreference();
  const [domDark, setDomDark] = useState<boolean>(false);
  const enableLiquid = liquidGlass && variant === 'primary';
  const isDark = Boolean(themePref?.isDark) || domDark;

  useEffect(() => {
    const el = elRef.current;
    if (!enableLiquid || typeof document === 'undefined' || !el) return;
    const sync = () => {
      const root = document.documentElement;
      const dark =
        root.classList.contains('dark') ||
        root.getAttribute('data-theme') === 'dark' ||
        Boolean(el.closest('.dark, [data-theme="dark"]'));
      setDomDark(dark);
    };
    sync();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    return () => observer.disconnect();
  }, [enableLiquid]);

  useEffect(() => {
    const el = elRef.current;
    if (!enableLiquid || !el || isDark || isDisabled) return;
    const computedRadius =
      typeof window !== 'undefined'
        ? Number.parseFloat(window.getComputedStyle(el).borderTopLeftRadius)
        : Number.NaN;
    const radius = Number.isFinite(computedRadius) ? computedRadius : undefined;
    return attachLiquidGlass(el, { bezel: 16, strength: 30, radius });
  }, [enableLiquid, isDark, isDisabled]);

  const liquidOverlay =
    enableLiquid && !isDark && !isDisabled ? (
      <span className="mj-btn-liquid-fx" aria-hidden="true">
        <span className="mj-btn-liquid-glow" />
      </span>
    ) : undefined;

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

  const sharedClasses = `inline-flex items-center justify-center font-semibold whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${fullWidth ? 'w-full' : ''} ${className}`;

  if (useGlow) {
    const glowTheme = VARIANT_GLOW[variant];
    const gapClass = size === 'sm' ? 'gap-1.5' : 'gap-2';
    return (
      <GlowButton
        ref={mergedRef}
        type={type}
        disabled={isDisabled}
        loading={loading}
        data-btn-theme={isDark ? 'dark' : 'light'}
        outerGlowColor={glowTheme.outer}
        touchGlowGradient={glowTheme.touch}
        contentClassName={`relative z-[2] inline-flex items-center justify-center ${gapClass}`}
        overlay={liquidOverlay}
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
      ref={mergedRef}
      type={type}
      disabled={isDisabled}
      aria-busy={loading || undefined}
      data-btn-theme={isDark ? 'dark' : 'light'}
      onClick={handleStandardClick}
      className={`btn-press ${sharedClasses}`}
      {...rest}
    >
      {liquidOverlay}
      <span
        className={`relative z-[2] inline-flex items-center justify-center ${
          size === 'sm' ? 'gap-1.5' : size === 'icon' ? 'gap-0' : 'gap-2'
        }`}
      >
        {innerContent}
      </span>
    </button>
  );
});
