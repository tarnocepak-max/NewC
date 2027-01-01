import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  CheckCircle2,
  Clock,
  ImagePlus,
  LogOut,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { useAuth } from '../context/AuthContext';
import { useThemePreference } from '../context/ThemePreferenceContext';
import { ROLE_LABELS } from '../config/navigation';
import {
  MIN_PASSWORD_LENGTH,
  isPasswordPairValid,
  validatePasswordPair,
} from '../lib/accountUtils';
import {
  createAvatarSignedUrl,
  deleteOwnAvatar,
  fetchOwnAvatarPath,
  uploadAndSaveOwnAvatar,
  validateAvatarFile,
} from '../lib/profileAvatar';
import { PasswordPairFields } from '../components/AccountFormControls';
import { ThemePreferenceToggle } from '../components/ThemePreferenceToggle';
import { LogoutConfirmModal } from '../components/LogoutConfirmModal';
import './profile-glass.css';

function getInitials(fullName: string | null | undefined, fallback: string): string {
  const source = (fullName || fallback || 'MJ').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return source.slice(0, 2).toUpperCase();
}

export function ProfilePage() {
  const { user, signOut, changeOwnPassword, refreshProfile, isPreviewMode } = useAuth();
  const { isDark } = useThemePreference();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [avatarPath, setAvatarPath] = useState<string | null>(null);
  const [avatarSignedUrl, setAvatarSignedUrl] = useState<string | null>(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoSuccess, setPhotoSuccess] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const logoutBtnRef = useRef<HTMLButtonElement | null>(null);
  const avatarReqSeqRef = useRef(0);
  const mountedRef = useRef(true);
  const [logoutModalOpen, setLogoutModalOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const signingOutRef = useRef(false);
  const photoBtnDisabled = photoBusy || photoLoading;
  const passwordBtnDisabled = saving || isPreviewMode || !isPasswordPairValid(newPassword, confirmPassword);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      avatarReqSeqRef.current += 1;
    };
  }, []);

  const userId = user?.id ?? null;

  const loadAvatar = useCallback(
    async (targetUserId: string) => {
      const seq = ++avatarReqSeqRef.current;
      if (isPreviewMode) {
        setAvatarPath(null);
        setAvatarSignedUrl(null);
        setPhotoLoading(false);
        setPhotoError(null);
        return;
      }

      setPhotoLoading(true);
      setPhotoError(null);

      const pathRes = await fetchOwnAvatarPath(targetUserId);
      if (!mountedRef.current || seq !== avatarReqSeqRef.current) return;

      if (pathRes.error) {
        setAvatarPath(null);
        setAvatarSignedUrl(null);
        setPhotoLoading(false);
        setPhotoError(pathRes.error);
        return;
      }

      if (!pathRes.avatarPath) {
        setAvatarPath(null);
        setAvatarSignedUrl(null);
        setPhotoLoading(false);
        return;
      }

      setAvatarPath(pathRes.avatarPath);
      const signedRes = await createAvatarSignedUrl(pathRes.avatarPath);
      if (!mountedRef.current || seq !== avatarReqSeqRef.current) return;

      setPhotoLoading(false);
      if (signedRes.error || !signedRes.signedUrl) {
        setAvatarSignedUrl(null);
        setPhotoError(signedRes.error || 'Gagal memuat tautan foto profil.');
        return;
      }

      setAvatarSignedUrl(signedRes.signedUrl);
    },
    [isPreviewMode],
  );

  useEffect(() => {
    if (!userId) {
      avatarReqSeqRef.current += 1;
      setAvatarPath(null);
      setAvatarSignedUrl(null);
      setPhotoLoading(false);
      setPhotoError(null);
      setPhotoSuccess(null);
      return;
    }

    setPhotoSuccess(null);
    void loadAvatar(userId);
  }, [loadAvatar, userId]);

  const initials = useMemo(
    () => getInitials(user?.fullName, user?.username || user?.email || ''),
    [user?.fullName, user?.username, user?.email],
  );

  if (!user) return null;

  const displayName = user.fullName || user.username || 'Pengguna';

  const handleRefresh = async () => {
    if (refreshing || photoBusy) return;
    setRefreshing(true);
    try {
      await Promise.all([refreshProfile(), loadAvatar(user.id)]);
    } catch (err) {
      if (mountedRef.current) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Gagal memuat ulang profil. Silakan coba lagi.';
        setPhotoError(msg);
      }
    } finally {
      if (mountedRef.current) {
        setRefreshing(false);
      }
    }
  };

  const handlePickPhoto = () => {
    if (photoBusy || photoLoading) return;
    setPhotoError(null);
    setPhotoSuccess(null);
    fileInputRef.current?.click();
  };

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setPhotoError(null);
    setPhotoSuccess(null);

    const validation = validateAvatarFile(file);
    if ('error' in validation) {
      setPhotoError(validation.error);
      return;
    }

    if (isPreviewMode) {
      setPhotoError('Mode pratinjau tidak terhubung ke server Supabase. Foto belum tersimpan.');
      return;
    }

    const seq = ++avatarReqSeqRef.current;
    setPhotoLoading(false);
    setPhotoBusy(true);
    try {
      const result = await uploadAndSaveOwnAvatar({
        userId: user.id,
        file,
        previousPath: avatarPath,
      });
      if (!mountedRef.current || seq !== avatarReqSeqRef.current) return;

      if (!result.ok) {
        setPhotoError(result.error || 'Gagal menyimpan foto profil ke server.');
        return;
      }

      setAvatarPath(result.avatarPath);
      setAvatarSignedUrl(result.signedUrl);
      if (result.warning) {
        setPhotoError(result.warning);
        setPhotoSuccess('Foto profil baru tersimpan ke server.');
      } else {
        setPhotoSuccess('Foto profil berhasil disimpan.');
      }
    } catch (err) {
      if (mountedRef.current && seq === avatarReqSeqRef.current) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Gagal menyimpan foto profil ke server.';
        setPhotoError(msg);
      }
    } finally {
      if (mountedRef.current && seq === avatarReqSeqRef.current) {
        setPhotoBusy(false);
      }
    }
  };

  const handleRemovePhoto = async () => {
    if (photoBusy || photoLoading) return;
    setPhotoError(null);
    setPhotoSuccess(null);

    if (isPreviewMode) {
      setPhotoError('Mode pratinjau tidak terhubung ke server Supabase.');
      return;
    }

    const seq = ++avatarReqSeqRef.current;
    setPhotoLoading(false);
    setPhotoBusy(true);
    try {
      const result = await deleteOwnAvatar({
        userId: user.id,
        currentPath: avatarPath,
      });
      if (!mountedRef.current || seq !== avatarReqSeqRef.current) return;

      if (!result.ok) {
        setPhotoError(result.error || 'Gagal menghapus foto profil dari server.');
        return;
      }

      setAvatarPath(null);
      setAvatarSignedUrl(null);
      if (result.warning) {
        setPhotoError(result.warning);
      } else {
        setPhotoSuccess('Foto profil berhasil dihapus.');
      }
    } catch (err) {
      if (mountedRef.current && seq === avatarReqSeqRef.current) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Gagal menghapus foto profil dari server.';
        setPhotoError(msg);
      }
    } finally {
      if (mountedRef.current && seq === avatarReqSeqRef.current) {
        setPhotoBusy(false);
      }
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (saving || isPreviewMode) return;
    setError(null);
    setSuccess(null);

    const pwErr = validatePasswordPair(newPassword, confirmPassword);
    if (pwErr) {
      setError(pwErr);
      return;
    }

    setSaving(true);
    try {
      const result = await changeOwnPassword(newPassword, confirmPassword);
      if (!mountedRef.current) return;

      if (!result.ok) {
        setError(result.error || 'Gagal mengganti kata sandi.');
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      setSuccess('Kata sandi berhasil diperbarui.');
    } catch (err) {
      if (mountedRef.current) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Gagal mengganti kata sandi.';
        setError(msg);
      }
    } finally {
      if (mountedRef.current) {
        setSaving(false);
      }
    }
  };

  const handleOpenLogoutModal = () => {
    setLogoutError(null);
    setLogoutModalOpen(true);
  };

  const handleCloseLogoutModal = () => {
    if (signingOutRef.current) return;
    setLogoutModalOpen(false);
    setLogoutError(null);
    window.requestAnimationFrame(() => {
      logoutBtnRef.current?.focus({ preventScroll: true });
    });
  };

  const handleConfirmLogout = async () => {
    if (signingOutRef.current) return;
    signingOutRef.current = true;
    setSigningOut(true);
    setLogoutError(null);
    try {
      await signOut();
      if (mountedRef.current) {
        setLogoutModalOpen(false);
      }
    } catch (err) {
      if (mountedRef.current) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'Gagal keluar dari akun. Silakan coba lagi.';
        setLogoutError(msg);
      }
    } finally {
      signingOutRef.current = false;
      if (mountedRef.current) {
        setSigningOut(false);
      }
    }
  };

  const hasSavedPhoto = Boolean(avatarPath || avatarSignedUrl);

  return (
    <div
      className="mj-profile-glass-page max-w-5xl mx-auto w-full"
      data-profile-theme={isDark ? 'dark' : 'light'}
    >
      {/* Static ambient Midnight backdrop */}
      <div className="pg-backdrop" aria-hidden="true">
        <div className="pg-pool-orb pg-pool-orb-a" />
        <div className="pg-pool-orb pg-pool-orb-b" />
        <div className="pg-pool-orb pg-pool-orb-c" />
      </div>

      <div className="pg-content space-y-4 sm:space-y-5">
        <section className="pg-glass-panel p-4 sm:p-6 lg:p-7">
          <div className="pg-glass-inner">
            {/* Profile Identity Hero + Photo Upload */}
            <div className="pb-5 sm:pb-6 flex flex-col md:flex-row md:items-center gap-5 sm:gap-6 border-b pg-divider">
              <div className="pg-avatar-ring w-20 h-20 sm:w-24 sm:h-24 shrink-0 mx-auto md:mx-0">
                <div className="w-full h-full rounded-full overflow-hidden pg-avatar-fallback flex items-center justify-center">
                  {avatarSignedUrl ? (
                    <img
                      src={avatarSignedUrl}
                      alt={`Foto profil ${displayName}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                      onError={() => {
                        setAvatarSignedUrl(null);
                        setPhotoError('Foto profil tidak dapat ditampilkan. Silakan muat ulang atau unggah ulang.');
                      }}
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="font-display text-[24px] sm:text-[28px] font-semibold tracking-[-0.02em] select-none"
                    >
                      {initials}
                    </span>
                  )}
                </div>
              </div>

              <div className="min-w-0 flex-1 text-center md:text-left">
                <h2 className="font-display text-[22px] sm:text-[26px] font-semibold tracking-[-0.02em] leading-tight text-balance break-words">
                  {displayName}
                </h2>

                <div className="mt-1.5 flex flex-wrap items-center justify-center md:justify-start gap-x-2 gap-y-1 text-[14px]">
                  <span className="font-medium pg-meta-val">
                    {ROLE_LABELS[user.role]}
                  </span>
                  <span className="pg-meta-key" aria-hidden="true">
                    ·
                  </span>
                  <span
                    className={`inline-flex items-center gap-1.5 font-medium ${
                      user.active ? 'pg-status-active' : 'pg-status-pending'
                    }`}
                  >
                    {user.active ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    ) : (
                      <Clock className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    )}
                    <span>{user.active ? 'Aktif' : 'Menunggu aktivasi'}</span>
                  </span>
                </div>

                <p className="mt-1 text-[13px] pg-meta-key break-words [overflow-wrap:anywhere]">
                  {user.email || '—'}
                </p>

                <p id="profile-photo-hint" className="mt-1 text-[12px] pg-meta-key">
                  JPG, PNG, atau WebP · maks. 2 MB
                </p>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(event) => void handlePhotoSelected(event)}
                  className="sr-only"
                  tabIndex={-1}
                  aria-label="Pilih foto profil dari galeri perangkat"
                />

                <div className="mt-4 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center justify-center md:justify-start gap-2.5">
                  <button
                    type="button"
                    disabled={photoBtnDisabled}
                    aria-busy={photoBusy || photoLoading}
                    aria-describedby="profile-photo-hint"
                    onClick={handlePickPhoto}
                    className="pg-pill-primary"
                  >
                    <ImagePlus className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                    <span>
                      {photoBusy
                        ? 'Menyimpan...'
                        : photoLoading
                          ? 'Memuat...'
                          : hasSavedPhoto
                            ? 'Ganti Foto'
                            : 'Pilih Foto'}
                    </span>
                  </button>

                  {!isPreviewMode && (
                    <button
                      type="button"
                      disabled={refreshing || photoBusy}
                      aria-busy={refreshing}
                      onClick={() => void handleRefresh()}
                      className="pg-pill-secondary"
                    >
                      <RefreshCw
                        className={`w-4 h-4 shrink-0 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`}
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <span>{refreshing ? 'Memuat...' : 'Muat Ulang'}</span>
                    </button>
                  )}

                  {hasSavedPhoto && (
                    <button
                      type="button"
                      disabled={photoBusy || photoLoading}
                      aria-busy={photoBusy}
                      onClick={() => void handleRemovePhoto()}
                      className="pg-pill-danger-ghost"
                    >
                      <Trash2 className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
                      <span>Hapus Foto</span>
                    </button>
                  )}
                </div>

                {photoError && (
                  <p role="alert" className="mt-3 text-[13px] pg-notice-error px-3 py-2 text-left">
                    {photoError}
                  </p>
                )}

                {photoSuccess && (
                  <p role="status" className="mt-3 text-[13px] pg-notice-success px-3 py-2 text-left">
                    {photoSuccess}
                  </p>
                )}
              </div>
            </div>

            {/* Account Details Grid */}
            <div className="pt-5 sm:pt-6">
              <h2 className="font-display text-[15px] font-semibold tracking-[-0.01em] mb-4">
                Informasi Akun
              </h2>
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)] gap-x-6 gap-y-4 text-[14px]">
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Username</dt>
                  <dd className="mt-1 font-mono font-medium pg-meta-val break-words">
                    {user.username || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Telepon / WhatsApp</dt>
                  <dd className="mt-1 font-medium pg-meta-val tabular-nums break-words">
                    {user.phone || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Kontraktor / Area</dt>
                  <dd className="mt-1 font-medium pg-meta-val break-words">
                    {user.contractorName || user.contractorId || '—'}
                    {user.area ? ` · ${user.area}` : ''}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Email alternatif</dt>
                  <dd className="mt-1 font-medium pg-meta-val break-words [overflow-wrap:anywhere]">
                    {user.altEmail || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Kuota harian</dt>
                  <dd className="mt-1 font-medium pg-meta-val tabular-nums">
                    {user.quota !== null && user.quota !== undefined ? user.quota : '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Nama lengkap</dt>
                  <dd className="mt-1 font-medium pg-meta-val break-words">
                    {user.fullName || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Email</dt>
                  <dd className="mt-1 font-medium pg-meta-val break-words [overflow-wrap:anywhere]">
                    {user.email || '—'}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Peran</dt>
                  <dd className="mt-1 font-medium pg-meta-val">
                    {ROLE_LABELS[user.role]}
                  </dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-[12px] pg-meta-key">Status akun</dt>
                  <dd
                    className={`mt-1 font-medium ${
                      user.active ? 'pg-status-active' : 'pg-status-pending'
                    }`}
                  >
                    {user.active ? 'Aktif' : 'Menunggu aktivasi'}
                  </dd>
                </div>
              </dl>
            </div>

            {/* Conditional Leader Scopes */}
            {user.role === 'leader' && (
              <div className="mt-6 pt-5 border-t pg-divider">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="font-display text-[15px] font-semibold tracking-[-0.01em]">
                    Cakupan Leader
                  </h3>
                  {user.leaderScopes && user.leaderScopes.length > 0 && (
                    <span className="text-[12px] font-mono tabular-nums pg-meta-key">
                      {user.leaderScopes.length} area
                    </span>
                  )}
                </div>
                {user.leaderScopes && user.leaderScopes.length > 0 ? (
                  <>
                    <div className={`mt-3 ${TABLE_MOBILE_BLOCK} divide-y pg-divider`}>
                      {user.leaderScopes.map((scope) => (
                        <div
                          key={`${scope.contractorId}-${scope.area}`}
                          className="py-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-[13px]"
                        >
                          <span className="min-w-0 font-medium pg-meta-val break-words">
                            {scope.contractorName || scope.contractorId}
                          </span>
                          <span className="pg-meta-key shrink-0 break-words">{scope.area}</span>
                        </div>
                      ))}
                    </div>
                    <div className={`${TABLE_DESKTOP_BLOCK} mt-3 overflow-x-auto`}>
                      <table className="w-full text-left text-[13px]" aria-label="Daftar cakupan leader">
                        <thead className="pg-table-head pg-meta-key">
                          <tr>
                            <th scope="col" className="py-2.5 px-3 font-medium">Kontraktor</th>
                            <th scope="col" className="py-2.5 px-3 font-medium">Area</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y pg-divider">
                          {user.leaderScopes.map((scope) => (
                            <tr key={`${scope.contractorId}-${scope.area}`}>
                              <td className="py-2.5 px-3 pg-meta-val">
                                {scope.contractorName || scope.contractorId}
                              </td>
                              <td className="py-2.5 px-3 pg-meta-key">{scope.area}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <p className="mt-2 text-[13px] pg-meta-key">
                    Belum ada kombinasi kontraktor dan area yang ditugaskan
                  </p>
                )}
              </div>
            )}
          </div>
        </section>

        {/* Secondary balanced row: Theme Preference + Password Change */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-stretch">
          <section className="pg-glass-panel p-4 sm:p-6 lg:col-span-5 flex flex-col justify-between">
            <div className="pg-glass-inner">
              <ThemePreferenceToggle idPrefix="profile" />
              <p className="mt-4 pt-4 border-t pg-divider text-[13px] leading-relaxed pg-meta-key">
                Preferensi tampilan tersinkronisasi per akun dan langsung diterapkan pada Profil Saya, Live Chat, serta layar muat ulang.
              </p>
            </div>
          </section>

          <section className="pg-glass-panel p-4 sm:p-6 lg:col-span-7">
            <div className="pg-glass-inner">
              <div className="pb-4 border-b pg-divider">
                <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em]">
                  Ganti Kata Sandi
                </h2>
                <p className="mt-1 text-[13px] pg-meta-key">
                  Diperbarui lewat server aman dan sesi disegarkan otomatis
                </p>
              </div>

              <form onSubmit={handleSubmit} className="pt-4 sm:pt-5 space-y-4" noValidate>
                <PasswordPairFields
                  idPrefix="profile"
                  layout="stack"
                  inputHeightClass="h-[44px]"
                  touchTarget="comfortable"
                  password={newPassword}
                  confirmPassword={confirmPassword}
                  onPasswordChange={setNewPassword}
                  onConfirmPasswordChange={setConfirmPassword}
                  passwordLabel="Kata sandi baru"
                  passwordPlaceholder={`Min. ${MIN_PASSWORD_LENGTH} karakter, tanpa spasi`}
                  confirmLabel="Konfirmasi kata sandi baru"
                  confirmPlaceholder="Ulangi kata sandi baru"
                />

                {isPreviewMode && (
                  <p id="profile-password-preview-note" className="text-[12px] pg-meta-key">
                    Mode pratinjau tidak terhubung ke server Supabase. Perubahan kata sandi dinonaktifkan.
                  </p>
                )}

                {error && (
                  <div role="alert" className="pg-notice-error px-3 py-2.5 text-[13px]">
                    {error}
                  </div>
                )}

                {success && (
                  <div role="status" className="pg-notice-success px-3 py-2.5 text-[13px]">
                    {success}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={passwordBtnDisabled}
                  aria-busy={saving}
                  aria-describedby={isPreviewMode ? 'profile-password-preview-note' : undefined}
                  className="pg-pill-primary w-full sm:w-auto"
                >
                  <span>{saving ? 'Menyimpan...' : 'Perbarui Kata Sandi'}</span>
                </button>
              </form>
            </div>
          </section>
        </div>

        {/* Account session sign-out action */}
        <section className="pg-glass-panel p-4 sm:p-6">
          <div className="pg-glass-inner flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-[16px] font-semibold tracking-[-0.015em]">
                Sesi Akun
              </h2>
              <p className="mt-1 text-[13px] pg-meta-key">
                Keluar dari sesi MoraJaws pada perangkat ini
              </p>
            </div>
            <button
              ref={logoutBtnRef}
              type="button"
              disabled={signingOut}
              aria-busy={signingOut}
              onClick={handleOpenLogoutModal}
              className="pg-pill-danger w-full sm:w-auto shrink-0"
            >
              <LogOut className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span>{signingOut ? 'Memproses...' : 'Keluar dari Akun'}</span>
            </button>
          </div>
        </section>
      </div>

      <LogoutConfirmModal
        open={logoutModalOpen}
        submitting={signingOut}
        error={logoutError}
        onCancel={handleCloseLogoutModal}
        onConfirm={() => void handleConfirmLogout()}
      />
    </div>
  );
}
