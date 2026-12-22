import { useState, type FormEvent } from 'react';
import { Eye, EyeOff, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';

export function ProfilePage() {
  const { user, changeOwnPassword, refreshProfile, isPreviewMode } = useAuth();
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  if (!user) return null;

  const handleRefresh = async () => {
    setRefreshing(true);
    await refreshProfile();
    setRefreshing(false);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    if (newPassword.length < 8) {
      setError('Kata sandi baru minimal 8 karakter.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.');
      return;
    }

    setSaving(true);
    const result = await changeOwnPassword(newPassword, confirmPassword);
    setSaving(false);

    if (!result.ok) {
      setError(result.error || 'Gagal mengganti kata sandi.');
      return;
    }

    setNewPassword('');
    setConfirmPassword('');
    setSuccess('Kata sandi berhasil diperbarui.');
  };

  return (
    <div className="max-w-4xl space-y-4">
      <section className="bg-white border border-border rounded-[6px] p-5">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-border">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Profil Saya</h2>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              Informasi akun operasional dan cakupan tugas Anda.
            </p>
          </div>
          {!isPreviewMode && (
            <button
              type="button"
              disabled={refreshing}
              onClick={() => void handleRefresh()}
              className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              <span>Muat ulang</span>
            </button>
          )}
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4 pt-4 text-[13px]">
          <div>
            <dt className="text-ink-muted">Nama lengkap</dt>
            <dd className="mt-0.5 font-medium text-ink">{user.fullName || '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Email</dt>
            <dd className="mt-0.5 font-medium text-ink">{user.email || '—'}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Peran</dt>
            <dd className="mt-0.5 font-medium text-ink">{ROLE_LABELS[user.role]}</dd>
          </div>
          <div>
            <dt className="text-ink-muted">Status akun</dt>
            <dd
              className={`mt-0.5 font-medium ${user.active ? 'text-status-done' : 'text-status-pending'}`}
            >
              {user.active ? 'Aktif' : 'Menunggu aktivasi'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Kontraktor</dt>
            <dd className="mt-0.5 font-medium text-ink">
              {user.contractorName || user.contractorId || '—'}
            </dd>
          </div>
          <div>
            <dt className="text-ink-muted">Kuota harian</dt>
            <dd className="mt-0.5 font-medium text-ink tabular-nums">
              {user.quota !== null && user.quota !== undefined ? user.quota : '—'}
            </dd>
          </div>
        </dl>

        {user.role === 'leader' && (
          <div className="mt-5 pt-4 border-t border-border">
            <h3 className="text-[13px] font-semibold text-ink">Cakupan Leader (leader_scopes)</h3>
            {user.leaderScopes && user.leaderScopes.length > 0 ? (
              <div className="mt-2 overflow-x-auto border border-border rounded-[6px]">
                <table className="w-full text-left text-[13px]">
                  <thead className="bg-secondary border-b border-border text-ink-secondary">
                    <tr>
                      <th className="py-2 px-3 font-medium">Kontraktor</th>
                      <th className="py-2 px-3 font-medium">Area</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {user.leaderScopes.map((scope) => (
                      <tr key={`${scope.contractorId}-${scope.area}`}>
                        <td className="py-2 px-3 text-ink">
                          {scope.contractorName || scope.contractorId}
                        </td>
                        <td className="py-2 px-3 text-ink-secondary">{scope.area}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="mt-1.5 text-[13px] text-ink-muted">
                Belum ada kombinasi kontraktor dan area yang ditugaskan.
              </p>
            )}
          </div>
        )}
      </section>

      <section className="bg-white border border-border rounded-[6px] p-5">
        <div className="pb-4 border-b border-border">
          <h2 className="text-[16px] font-semibold text-ink">Ganti Kata Sandi</h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">
            Kata sandi diperbarui melalui server aman dan sesi Anda akan disegarkan otomatis.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="pt-4 max-w-md space-y-3.5" noValidate>
          <div>
            <label
              htmlFor="profile-new-password"
              className="block text-[13px] font-medium text-ink-secondary mb-1"
            >
              Kata sandi baru
            </label>
            <div className="relative">
              <input
                id="profile-new-password"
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
              htmlFor="profile-confirm-password"
              className="block text-[13px] font-medium text-ink-secondary mb-1"
            >
              Konfirmasi kata sandi baru
            </label>
            <input
              id="profile-confirm-password"
              type={showPassword ? 'text' : 'password'}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Ulangi kata sandi baru"
              className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
            />
          </div>

          {error && (
            <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px]">
              {error}
            </div>
          )}

          {success && (
            <div className="border border-status-done-border bg-status-done-bg text-status-done rounded-[6px] px-3 py-2 text-[13px]">
              {success}
            </div>
          )}

          <button
            type="submit"
            disabled={saving || isPreviewMode}
            className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white text-[13px] font-medium rounded-[6px] cursor-pointer"
          >
            {saving ? 'Menyimpan...' : 'Perbarui Kata Sandi'}
          </button>
        </form>
      </section>
    </div>
  );
}
