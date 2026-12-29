import { useEffect, useRef, useState } from 'react';
import {
  KPI_COUNT_DURATION_MS,
  easeOutCubic,
  formatAnimatedNumber,
  inferDecimalPlaces,
  prefersReducedMotion,
} from '../../lib/kpiMotion';

interface AnimatedCountProps {
  value: number;
  durationMs?: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  animateOnMount?: boolean;
  className?: string;
}

export function AnimatedCount({
  value,
  durationMs = KPI_COUNT_DURATION_MS,
  decimals,
  prefix = '',
  suffix = '',
  animateOnMount = true,
  className = '',
}: AnimatedCountProps) {
  const resolvedDecimals = decimals ?? inferDecimalPlaces(value);
  const reducedOnMount = prefersReducedMotion();
  const initialDisplay =
    !Number.isFinite(value) || !animateOnMount || reducedOnMount || durationMs <= 0 ? value : 0;

  const [displayValue, setDisplayValue] = useState<number>(initialDisplay);
  const displayedRef = useRef<number>(initialDisplay);
  const prevTargetRef = useRef<number>(
    animateOnMount && !reducedOnMount && durationMs > 0 ? 0 : value,
  );
  const hasMountedRef = useRef(false);

  useEffect(() => {
    if (!Number.isFinite(value)) {
      displayedRef.current = value;
      prevTargetRef.current = value;
      setDisplayValue(value);
      return;
    }

    const isFirstRun = !hasMountedRef.current;
    hasMountedRef.current = true;

    const end = value;
    const prevTarget = prevTargetRef.current;
    const start = displayedRef.current;

    // Refresh with identical value: skip animation.
    if (!isFirstRun && end === prevTarget) {
      return;
    }
    if (start === end) {
      prevTargetRef.current = end;
      displayedRef.current = end;
      setDisplayValue(end);
      return;
    }

    prevTargetRef.current = end;

    if (prefersReducedMotion() || durationMs <= 0) {
      displayedRef.current = end;
      setDisplayValue(end);
      return;
    }

    let frameId = 0;
    const startedAt = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startedAt;
      const progress = Math.min(1, elapsed / durationMs);
      const eased = easeOutCubic(progress);
      const current = start + (end - start) * eased;

      if (progress < 1) {
        displayedRef.current = current;
        setDisplayValue(current);
        frameId = window.requestAnimationFrame(tick);
      } else {
        displayedRef.current = end;
        setDisplayValue(end);
      }
    };

    frameId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frameId);
  }, [durationMs, value]);

  return (
    <span className={`font-display tabular-nums ${className}`}>
      {formatAnimatedNumber(displayValue, {
        decimals: resolvedDecimals,
        prefix,
        suffix,
      })}
    </span>
  );
}
