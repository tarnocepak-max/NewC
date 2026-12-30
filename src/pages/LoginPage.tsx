import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { GlowButton } from '../components/ui';
import { MoraJawsBrand } from '../components/MoraJawsBrand';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';
import type { AppRole } from '../types/app';
import './login-glass.css';

const PREVIEW_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader', 'installer'];
const SHAKE_DURATION_MS = 430;
const ERROR_VIBRATION_PATTERN: number[] = [28, 55, 28];

interface LoginPageProps {
  onNavigateSetPassword?: () => void;
}

function triggerAndroidHapticFeedback() {
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') {
    return;
  }
  try {
    navigator.vibrate(ERROR_VIBRATION_PATTERN);
  } catch {
    // Best-effort only: silently ignore browsers that block vibration
  }
}

export function LoginPage({ onNavigateSetPassword }: LoginPageProps) {
  const { signIn, authError, isConfigured, enterPreviewLayout } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedPreviewRole, setSelectedPreviewRole] = useState<AppRole>('superadmin');
  const [isShaking, setIsShaking] = useState(false);
  const shakeTimerRef = useRef<number | null>(null);
  const shakeRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (shakeTimerRef.current !== null) {
        window.clearTimeout(shakeTimerRef.current);
        shakeTimerRef.current = null;
      }
      if (shakeRafRef.current !== null) {
        window.cancelAnimationFrame(shakeRafRef.current);
        shakeRafRef.current = null;
      }
    };
  }, []);

  const triggerErrorFeedback = useCallback(() => {
    triggerAndroidHapticFeedback();

    if (shakeTimerRef.current !== null) {
      window.clearTimeout(shakeTimerRef.current);
      shakeTimerRef.current = null;
    }
    if (shakeRafRef.current !== null) {
      window.cancelAnimationFrame(shakeRafRef.current);
      shakeRafRef.current = null;
    }

    const reducedMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      setIsShaking(false);
      return;
    }

    // Clear then re-apply on next frame to restart CSS keyframes without remounting inputs
    setIsShaking(false);
    shakeRafRef.current = window.requestAnimationFrame(() => {
      shakeRafRef.current = window.requestAnimationFrame(() => {
        shakeRafRef.current = null;
        setIsShaking(true);
        shakeTimerRef.current = window.setTimeout(() => {
          shakeTimerRef.current = null;
          setIsShaking(false);
        }, SHAKE_DURATION_MS);
      });
    });
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!identifier.trim() || !password) {
      setLocalError('Email/username dan kata sandi wajib diisi.');
      triggerErrorFeedback();
      return;
    }

    setSubmitting(true);
    const result = await signIn(identifier, password);
    if (!result.ok) {
      setLocalError(result.error);
      triggerErrorFeedback();
    }
    setSubmitting(false);
  };

  const displayError = localError || authError;
  const hasError = Boolean(displayError);

  return (
    <div className="morajaws-login-page flex flex-col justify-center items-center px-4 py-8">
      <div className="login-background" aria-hidden="true" />
      <div className="login-liquid-overlay" aria-hidden="true">
        <div className="login-liquid-blob login-liquid-blob-cyan" />
        <div className="login-liquid-blob login-liquid-blob-violet" />
        <div className="login-liquid-blob login-liquid-blob-orange" />
        <div className="login-liquid-blob login-liquid-blob-teal" />
      </div>

      <div
        className={`login-glass-panel ${isShaking ? 'login-error-shake' : ''}`}
      >
        <div className="login-glass-content">
          <div className="mb-3 flex justify-center">
            <MoraJawsBrand
              variant="stacked"
              size="login"
              tone="light"
              reflection
              animated
              asHeading
              className="w-full"
            />
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label htmlFor="identifier" className="login-glass-label block text-[13px] mb-1.5">
                Email atau Username
              </label>
              <input
                id="identifier"
                type="text"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="nama.pengguna atau email@morajaws.id"
                aria-invalid={hasError || undefined}
                className={`login-glass-input w-full h-11 px-3.5 text-[13px] rounded-[12px] ${
                  hasError ? 'login-glass-input-error' : ''
                } ${isShaking ? 'login-input-shake' : ''}`}
              />
            </div>

            <div>
              <label htmlFor="password" className="login-glass-label block text-[13px] mb-1.5">
                Kata sandi
              </label>
              <div className="relative">
                <input
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Masukkan kata sandi"
                  aria-invalid={hasError || undefined}
                  className={`login-glass-input w-full h-11 pl-3.5 pr-11 text-[13px] rounded-[12px] ${
                    hasError ? 'login-glass-input-error' : ''
                  } ${isShaking ? 'login-input-shake' : ''}`}
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                  onClick={() => setShowPassword((prev) => !prev)}
                  className="login-eye-btn absolute inset-y-0 right-0 px-3.5 inline-flex items-center justify-center cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                  ) : (
                    <Eye className="w-4 h-4" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>

            {displayError && (
              <div role="alert" className="login-error-banner rounded-[12px] px-3.5 py-2.5 text-[13px] leading-5">
                {displayError}
              </div>
            )}

            <GlowButton
              type="submit"
              disabled={submitting || !isConfigured}
              loading={submitting}
              loadingText="Memeriksa sesi..."
              outerGlowColor="#7135B5"
              className="login-submit-button w-full h-11 disabled:cursor-not-allowed text-[13.5px] rounded-[12px] inline-flex items-center justify-center cursor-pointer"
            >
              Masuk
            </GlowButton>
          </form>

          {onNavigateSetPassword && (
            <div className="login-glass-divider mt-5 pt-4 border-t flex items-center justify-center">
              <button
                type="button"
                onClick={onNavigateSetPassword}
                className="login-glass-link text-[12.5px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Punya token aktivasi / reset? Atur password</span>
              </button>
            </div>
          )}

          {!isConfigured && (
            <div className="login-glass-divider mt-5 pt-4 border-t space-y-3">
              <div className="login-preview-box rounded-[12px] px-3.5 py-2.5 text-[12px] leading-5">
                Koneksi Supabase belum dikonfigurasi. Tambahkan{' '}
                <span className="font-mono">VITE_SUPABASE_URL</span> dan{' '}
                <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> (serta{' '}
                <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> khusus server{' '}
                <span className="font-mono">/api/*</span>).
              </div>

              <div className="space-y-2">
                <label
                  htmlFor="preview-role"
                  className="login-glass-label block text-[12px]"
                >
                  Pratinjau kerangka kosong (tanpa data dummy)
                </label>
                <div className="flex items-center gap-2">
                  <select
                    id="preview-role"
                    value={selectedPreviewRole}
                    onChange={(e) => setSelectedPreviewRole(e.target.value as AppRole)}
                    className="login-preview-select flex-1 h-10 px-2.5 text-[13px] rounded-[11px]"
                  >
                    {PREVIEW_ROLES.map((role) => (
                      <option key={role} value={role}>
                        {ROLE_LABELS[role]}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() => enterPreviewLayout(selectedPreviewRole)}
                    className="login-preview-btn h-10 px-4 text-[13px] font-medium rounded-[11px] whitespace-nowrap cursor-pointer"
                  >
                    Buka
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
