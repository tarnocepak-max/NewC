import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, KeyRound } from 'lucide-react';
import { GlowButton } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';
import type { AppRole } from '../types/app';

const PREVIEW_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader', 'installer'];

interface LoginPageProps {
  onNavigateSetPassword?: () => void;
}

export function LoginPage({ onNavigateSetPassword }: LoginPageProps) {
  const { signIn, authError, isConfigured, enterPreviewLayout } = useAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedPreviewRole, setSelectedPreviewRole] = useState<AppRole>('superadmin');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!identifier.trim() || !password) {
      setLocalError('Email/username dan kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    const result = await signIn(identifier, password);
    if (!result.ok) {
      setLocalError(result.error);
    }
    setSubmitting(false);
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-[100dvh] mj-auth-wallpaper flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[400px] tactile-card rounded-[18px] p-6">
        <div className="mb-5">
          <h1 className="sr-only">MoraJaws</h1>
          <img
            src="/brand/morajaws-logo-light.svg"
            alt="MoraJaws"
            className="h-10 w-auto object-contain"
          />
          <p className="mt-1.5 text-[13px] text-ink-muted">
            Operasional Work Order FTTH · Asia/Jakarta (WIB)
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="identifier" className="block text-[13px] font-medium text-ink-secondary mb-1">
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
              className="w-full h-10 px-3 text-[13px] bg-surface border border-border rounded-[10px] text-ink placeholder:text-ink-muted"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-[13px] font-medium text-ink-secondary mb-1">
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
                className="w-full h-10 pl-3 pr-10 text-[13px] bg-surface border border-border rounded-[10px] text-ink placeholder:text-ink-muted"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 px-3 text-ink-muted hover:text-ink cursor-pointer"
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
            <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[13px] leading-5">
              {displayError}
            </div>
          )}

          <GlowButton
            type="submit"
            disabled={submitting || !isConfigured}
            loading={submitting}
            loadingText="Memeriksa sesi..."
            outerGlowColor="#7135B5"
            className="w-full h-10 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white text-[13px] font-medium rounded-[10px] inline-flex items-center justify-center cursor-pointer"
          >
            Masuk
          </GlowButton>
        </form>

        {onNavigateSetPassword && (
          <div className="mt-4 pt-3.5 border-t border-border flex items-center justify-center">
            <button
              type="button"
              onClick={onNavigateSetPassword}
              className="text-[12.5px] font-medium text-primary hover:text-primary-hover inline-flex items-center gap-1.5 cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Punya token aktivasi / reset? Atur password</span>
            </button>
          </div>
        )}

        {!isConfigured && (
          <div className="mt-5 pt-4 border-t border-border space-y-3">
            <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[10px] px-3 py-2 text-[12px] leading-5">
              Koneksi Supabase belum dikonfigurasi. Tambahkan{' '}
              <span className="font-mono">VITE_SUPABASE_URL</span> dan{' '}
              <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> (serta{' '}
              <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> khusus server{' '}
              <span className="font-mono">/api/*</span>).
            </div>

            <div className="space-y-2">
              <label
                htmlFor="preview-role"
                className="block text-[12px] font-medium text-ink-secondary"
              >
                Pratinjau kerangka kosong (tanpa data dummy)
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="preview-role"
                  value={selectedPreviewRole}
                  onChange={(e) => setSelectedPreviewRole(e.target.value as AppRole)}
                  className="flex-1 h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px] text-ink"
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
                  className="h-9 px-3.5 tactile-control text-ink text-[13px] font-medium rounded-[10px] whitespace-nowrap cursor-pointer"
                >
                  Buka
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
