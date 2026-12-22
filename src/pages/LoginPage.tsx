import { useState, type FormEvent } from 'react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';
import type { AppRole } from '../types/app';

const PREVIEW_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader', 'installer'];

export function LoginPage() {
  const { signIn, authError, isConfigured, enterPreviewLayout } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [selectedPreviewRole, setSelectedPreviewRole] = useState<AppRole>('superadmin');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (!email.trim() || !password) {
      setLocalError('Email dan kata sandi wajib diisi.');
      return;
    }

    setSubmitting(true);
    const result = await signIn(email, password);
    if (!result.ok) {
      setLocalError(result.error);
    }
    setSubmitting(false);
  };

  const displayError = localError || authError;

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[380px] bg-white border border-border rounded-[6px] p-6">
        <div className="mb-5">
          <h1 className="text-[18px] font-semibold text-ink leading-6">MoraJaws</h1>
          <p className="mt-1 text-[13px] text-ink-muted">
            Operasional Work Order FTTH · Asia/Jakarta (WIB)
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div>
            <label htmlFor="email" className="block text-[13px] font-medium text-ink-secondary mb-1">
              Email
            </label>
            <input
              id="email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="nama@perusahaan.co.id"
              className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
            />
          </div>

          <div>
            <label htmlFor="password" className="block text-[13px] font-medium text-ink-secondary mb-1">
              Kata sandi
            </label>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Masukkan kata sandi"
              className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
            />
          </div>

          {displayError && (
            <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px] leading-5">
              {displayError}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !isConfigured}
            className="w-full h-9 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white text-[13px] font-medium rounded-[6px] cursor-pointer"
          >
            {submitting ? 'Memeriksa sesi...' : 'Masuk'}
          </button>
        </form>

        {!isConfigured && (
          <div className="mt-5 pt-4 border-t border-border space-y-3">
            <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[6px] px-3 py-2 text-[12px] leading-5">
              Koneksi Supabase belum dikonfigurasi. Tambahkan{' '}
              <span className="font-mono">VITE_SUPABASE_URL</span> dan{' '}
              <span className="font-mono">VITE_SUPABASE_ANON_KEY</span> (serta{' '}
              <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> khusus server{' '}
              <span className="font-mono">/api/*</span>), lalu kirim skema SQL Anda.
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
                  className="flex-1 h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink"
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
                  className="h-9 px-3 border border-border bg-white hover:bg-hover text-ink text-[13px] font-medium rounded-[6px] whitespace-nowrap cursor-pointer"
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
