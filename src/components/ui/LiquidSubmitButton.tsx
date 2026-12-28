import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type ReactNode,
} from 'react';

const HAPTIC = {
  success: 60,
  error: [60, 60, 60],
};

const MIN_LOADING_MS = 600;
const RESULT_HOLD_MS = 1500;

const wait = (ms: number) => new Promise<void>((resolve) => window.setTimeout(resolve, ms));

const vibrate = (pattern: number | number[]) => {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* tidak didukung */
  }
};

export type LiquidSubmitVariant =
  | 'primary'
  | 'clear'
  | 'success'
  | 'danger'
  | 'warning'
  | 'revision';

export type LiquidSubmitState = 'idle' | 'loading' | 'success' | 'error';

export interface LiquidSubmitButtonHandle {
  trigger: () => Promise<boolean | undefined>;
}

export interface LiquidSubmitButtonProps {
  children: ReactNode;
  onSubmit: () => Promise<boolean> | boolean;
  /** Runs before loading starts; return false to abort (e.g. validation or confirm dialog). */
  beforeSubmit?: () => boolean | Promise<boolean>;
  /** Runs after the success/error morph animation finishes (close modal, reset form, navigate). */
  onDone?: (ok: boolean) => void;
  /** Optional callback fired whenever morph state changes. */
  onStateChange?: (state: LiquidSubmitState) => void;
  variant?: LiquidSubmitVariant;
  type?: 'button' | 'submit';
  /** When true on type="submit", clicks delegate solely to the parent form's onSubmit handler. */
  submitViaForm?: boolean;
  disabled?: boolean;
  retryLabel?: string;
  loadingLabel?: string;
  successLabel?: string;
  errorLabel?: string;
  className?: string;
  wrapperClassName?: string;
  /** Changing this key clears the "Coba lagi" label back to the default children label. */
  resetRetryKey?: string | number;
  /** Automatically starts the submit sequence once after mount. */
  autoStart?: boolean;
  /** Force the button to display an external label while showing no retry text override. */
  'data-testid'?: string;
  'aria-label'?: string;
  id?: string;
}

const VARIANT_CLASS: Record<LiquidSubmitVariant, string> = {
  primary: '',
  clear: 'lg-btn--clear',
  success: 'lg-btn--success',
  danger: 'lg-btn--danger',
  warning: 'lg-btn--warning',
  revision: 'lg-btn--revision',
};

export const LiquidSubmitButton = forwardRef<LiquidSubmitButtonHandle, LiquidSubmitButtonProps>(
  function LiquidSubmitButton(
    {
      children,
      onSubmit,
      beforeSubmit,
      onDone,
      onStateChange,
      variant = 'primary',
      type = 'button',
      submitViaForm = false,
      disabled = false,
      retryLabel = 'Coba lagi',
      loadingLabel = 'Mengirim',
      successLabel = 'Berhasil',
      errorLabel = 'Gagal',
      className = '',
      wrapperClassName = '',
      resetRetryKey,
      autoStart = false,
      'data-testid': dataTestId,
      'aria-label': ariaLabelProp,
      id,
    },
    ref,
  ) {
    const [morphState, setMorphState] = useState<LiquidSubmitState>('idle');
    const [showRetry, setShowRetry] = useState(false);

    const stateRef = useRef<LiquidSubmitState>('idle');
    const inFlightRef = useRef(false);
    const mountedRef = useRef(true);
    const autoStartedRef = useRef(false);
    const onSubmitRef = useRef(onSubmit);
    const beforeSubmitRef = useRef(beforeSubmit);
    const onDoneRef = useRef(onDone);
    const onStateChangeRef = useRef(onStateChange);
    const disabledRef = useRef(disabled);

    onSubmitRef.current = onSubmit;
    beforeSubmitRef.current = beforeSubmit;
    onDoneRef.current = onDone;
    onStateChangeRef.current = onStateChange;
    disabledRef.current = disabled;

    useEffect(() => {
      mountedRef.current = true;
      return () => {
        mountedRef.current = false;
      };
    }, []);

    useEffect(() => {
      setShowRetry(false);
    }, [resetRetryKey]);

    const applyState = useCallback((next: LiquidSubmitState) => {
      stateRef.current = next;
      if (mountedRef.current) {
        setMorphState(next);
      }
      onStateChangeRef.current?.(next);
    }, []);

    const run = useCallback(async (): Promise<boolean | undefined> => {
      if (inFlightRef.current || stateRef.current !== 'idle' || disabledRef.current) {
        return undefined;
      }

      if (beforeSubmitRef.current) {
        let allowed = false;
        try {
          allowed = Boolean(await beforeSubmitRef.current());
        } catch (err) {
          console.error(err);
          allowed = false;
        }
        if (!allowed || !mountedRef.current) return undefined;
      }

      inFlightRef.current = true;
      applyState('loading');

      let ok = false;
      try {
        const [result] = await Promise.all([
          Promise.resolve().then(() => onSubmitRef.current()),
          wait(MIN_LOADING_MS),
        ]);
        ok = Boolean(result);
      } catch (err) {
        console.error(err);
        ok = false;
      }

      applyState(ok ? 'success' : 'error');
      vibrate(ok ? HAPTIC.success : HAPTIC.error);

      await wait(RESULT_HOLD_MS);

      inFlightRef.current = false;
      if (mountedRef.current) {
        setShowRetry(!ok);
        applyState('idle');
        onDoneRef.current?.(ok);
      } else {
        stateRef.current = 'idle';
      }
      return ok;
    }, [applyState]);

    useImperativeHandle(ref, () => ({ trigger: run }), [run]);

    useEffect(() => {
      if (!autoStart || autoStartedRef.current) return;
      autoStartedRef.current = true;
      void run();
    }, [autoStart, run]);

    const computedAriaLabel =
      morphState === 'loading'
        ? loadingLabel
        : morphState === 'success'
          ? successLabel
          : morphState === 'error'
            ? errorLabel
            : showRetry
              ? retryLabel
              : ariaLabelProp;

    const variantClass = VARIANT_CLASS[variant];
    const buttonClasses = ['lg-btn', variantClass, className].filter(Boolean).join(' ');
    const wrapClasses = ['lg-wrap', wrapperClassName].filter(Boolean).join(' ');

    return (
      <div className={wrapClasses}>
        <button
          id={id}
          type={type}
          className={buttonClasses}
          data-state={morphState}
          data-testid={dataTestId}
          disabled={disabled}
          aria-disabled={morphState !== 'idle' || disabled}
          aria-label={computedAriaLabel}
          onClick={
            submitViaForm && type === 'submit'
              ? undefined
              : () => {
                  void run();
                }
          }
        >
          <span className="lg-label">{showRetry ? retryLabel : children}</span>
          <span className="lg-spin" aria-hidden="true" />
          <svg className="lg-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path className="lg-ok" d="M5 12.5l4.5 4.5L19 7.5" />
            <path className="lg-no" d="M7 7l10 10M17 7L7 17" />
          </svg>
        </button>
      </div>
    );
  },
);
