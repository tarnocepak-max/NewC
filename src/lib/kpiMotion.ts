export const KPI_COUNT_DURATION_MS = 900;

/**
 * Smooth cubic ease-out curve for KPI count-up animations.
 */
export function easeOutCubic(progress: number): number {
  const clamped = Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Safely clamps numerator/denominator into [0, 1].
 * Returns 0 when denominator <= 0 or any input is non-finite (never NaN/Infinity).
 */
export function clampProgressRatio(numerator: number, denominator: number): number {
  if (
    !Number.isFinite(numerator) ||
    !Number.isFinite(denominator) ||
    denominator <= 0 ||
    numerator <= 0
  ) {
    return 0;
  }
  return Math.min(1, numerator / denominator);
}

export interface ProgressState {
  ratio: number;
  percent: number;
  safeValue: number;
  safeTotal: number;
  isZeroDenominator: boolean;
}

export function computeProgressState(numerator: number, denominator: number): ProgressState {
  const isZeroDenominator = !Number.isFinite(denominator) || denominator <= 0;
  const safeTotal = isZeroDenominator ? 0 : denominator;
  const safeValue = Number.isFinite(numerator) ? Math.max(0, numerator) : 0;
  const ratio = clampProgressRatio(safeValue, safeTotal);
  const percent = Math.round(ratio * 100);
  return {
    ratio,
    percent,
    safeValue,
    safeTotal,
    isZeroDenominator,
  };
}

/**
 * Infers decimal precision of a numeric value so decimals/percentages keep their original precision.
 */
export function inferDecimalPlaces(value: number): number {
  if (!Number.isFinite(value)) return 0;
  const str = String(value);
  if (str.includes('e') || str.includes('E')) {
    const fixed = value.toFixed(10).replace(/0+$/, '');
    const dot = fixed.indexOf('.');
    return dot === -1 ? 0 : fixed.length - dot - 1;
  }
  const dot = str.indexOf('.');
  return dot === -1 ? 0 : str.length - dot - 1;
}

export interface FormatAnimatedNumberOptions {
  decimals?: number;
  prefix?: string;
  suffix?: string;
  locale?: string;
}

export function formatAnimatedNumber(
  value: number,
  options: FormatAnimatedNumberOptions = {},
): string {
  if (!Number.isFinite(value)) return '—';
  const { decimals = 0, prefix = '', suffix = '', locale = 'id-ID' } = options;
  const safeDecimals = Math.max(0, Math.min(10, Math.floor(decimals)));
  const factor = Math.pow(10, safeDecimals);
  const rounded = safeDecimals === 0 ? Math.round(value) : Math.round(value * factor) / factor;
  const normalized = Object.is(rounded, -0) ? 0 : rounded;
  const formatted = normalized.toLocaleString(locale, {
    minimumFractionDigits: safeDecimals,
    maximumFractionDigits: safeDecimals,
  });
  return `${prefix}${formatted}${suffix}`;
}

export function shouldShowKpiSkeleton(params: {
  loading: boolean;
  hasLoadedOnce: boolean;
}): boolean {
  return params.loading && !params.hasLoadedOnce;
}

export function shouldShowPeriodSkeleton(params: {
  loading: boolean;
  loadedPeriodKey: string | null;
  activePeriodKey: string;
}): boolean {
  return params.loading && params.loadedPeriodKey !== params.activePeriodKey;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}
