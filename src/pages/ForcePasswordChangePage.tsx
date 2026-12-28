import { useState, type FormEvent } from 'react';
import { LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';
import {
  MIN_PASSWORD_LENGTH,
  isPasswordPairValid,
  validatePasswordPair,
} from '../lib/accountUtils';
import { PasswordPairFields } from '../components/AccountFormControls';
import { MoraJawsBrand } from '../components/MoraJawsBrand';

export function ForcePasswordChangePage() {
  const { user, changeOwnPassword, signOut } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const pwErr = validatePasswordPair(newPassword, confirmPassword);
    if (pwErr) {
      setError(pwErr);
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
    <div className="min-h-[100dvh] mj-auth-wallpaper flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[420px] tactile-card rounded-[18px] p-6">
        <div className="mb-5">
          <div className="flex items-center gap-2 mb-1">
            <MoraJawsBrand
              variant="horizontal"
              size="header"
              tone="light"
              reflection={false}
              animated={false}
            />
            {user && (
              <p className="text-[12px] text-ink-muted truncate">
                · {ROLE_LABELS[user.role]}
              </p>
            )}
          </div>
          <h1 className="mt-1 font-display text-[18px] font-semibold text-ink leading-6">
            Wajib ganti kata sandi
          </h1>
          <p className="mt-1.5 text-[13px] text-ink-secondary leading-5">
            Ini adalah login pertama atau kata sandi Anda baru saja direset. Buat kata sandi baru
            minimal {MIN_PASSWORD_LENGTH} karakter tanpa spasi untuk melanjutkan ke ruang kerja.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5" noValidate>
          <PasswordPairFields
            idPrefix="force-change"
            layout="stack"
            inputHeightClass="h-10"
            password={newPassword}
            confirmPassword={confirmPassword}
            onPasswordChange={setNewPassword}
            onConfirmPasswordChange={setConfirmPassword}
            passwordLabel={`Kata sandi baru (min. ${MIN_PASSWORD_LENGTH} karakter, tanpa spasi)`}
            confirmLabel="Konfirmasi kata sandi baru"
            confirmPlaceholder="Ulangi kata sandi baru"
          />

          {error && (
            <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[13px] leading-5">
              {error}
            </div>
          )}

          <div className="pt-1 flex items-center gap-2">
            <button
              type="submit"
              disabled={submitting || !isPasswordPairValid(newPassword, confirmPassword)}
              className="flex-1 h-10 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white text-[13px] font-medium rounded-[10px] cursor-pointer"
            >
              {submitting ? 'Menyimpan...' : 'Simpan & Lanjutkan'}
            </button>
            <button
              type="button"
              onClick={() => void signOut()}
              className="h-10 px-3 tactile-control text-ink-secondary text-[13px] font-medium rounded-[10px] inline-flex items-center gap-1.5 cursor-pointer"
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
