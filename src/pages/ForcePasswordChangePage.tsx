import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';

export function ForcePasswordChangePage() {
  const { user, changeOwnPassword, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (newPassword.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSubmitting(true);
    const result = await changeOwnPassword(newPassword, confirmPassword);
    setSubmitting(false);

    if (!result.ok) {
      setError(result.error || 'Gagal memperbarui kata sandi.');
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[420px] bg-white border border-border rounded-[6px] p-6">
        <div className="mb-5">
          <p className="text-[12px] text-ink-muted">
            MoraJaws · {user ? ROLE_LABELS[user.role] : ''}
          </p>
          <h1 className="mt-1 text-[18px] font-semibold text-ink leading-6">
            Wajib ganti kata sandi
          </h1>
          <p className="mt-1.5 text-[13px] text-ink-secondary leading-5">
            Ini adalah login pertama atau kata sandi Anda baru saja direset. Buat kata sandi baru
            untuk melanjutkan ke ruang kerja.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <div>
            <label
              htmlFor="force-new-password"
              className="block text-[13px] font-medium text-ink-secondary mb-1"
            >
              Kata sandi baru
            </label>
            <div className="relative">
              <input
                id="force-new-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                className="w-full h-9 pl-3 pr-10 text-[13px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
              />
              <button
                type="button"
                aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 px-2.5 text-ink-muted hover:text-ink cursor-pointer"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" strokeWidth={1.75} />
                ) : (
                  <Eye className="w-4 h-4" strokeWidth={1.75} />
                )}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="force-confirm-password"
              className="block text-[13px] font-medium text-ink-secondary mb-1"
            >
              Konfirmasi kata sandi baru
            </label>
            <input
              id="force-confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi kata sandi baru"
              className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
            />
          </div>

          {error && (
            <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px] leading-5">
              {error}
            </div>
          )}

          <div className="pt-1 flex items-center gap-2">
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 h-9 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white text-[13px] font-medium rounded-[6px] cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan & Lanjutkan'}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="h-9 px-3 border border-border bg-white hover:bg-hover text-ink-secondary text-[13px] font-medium rounded-[6px] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Keluar</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
