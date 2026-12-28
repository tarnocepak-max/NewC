import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import { GlowButton } from '../components/ui';
import { MoraJawsBrand } from '../components/MoraJawsBrand';
import { useAuth } from '../context/AuthContext';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import {
  MIN_PASSWORD_LENGTH,
  isPasswordPairValid,
  validatePasswordPair,
} from '../lib/accountUtils';
import { PasswordPairFields } from '../components/AccountFormControls';

interface SetPasswordPageProps {
  onBackToLogin: () => void;
}

function parseTokenHashFromInput(raw: string): { tokenHash: string; type: 'recovery' } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith('http://') || trimmed.startsWith('https://') || trimmed.includes('?')) {
    try {
      const normalized = trimmed.startsWith('http') ? trimmed : `https://example.invalid/${trimmed.replace(/^\/+/, '')}`;
      const u = new URL(normalized);
      const tokenHash = u.searchParams.get('token_hash') || u.searchParams.get('token');
      if (tokenHash) {
        return { tokenHash: tokenHash.trim(), type: 'recovery' };
      }
    } catch {
      // Lanjut cek sebagai string token mentah
    }
  }

  return { tokenHash: trimmed, type: 'recovery' };
}

export function SetPasswordPage({ onBackToLogin }: SetPasswordPageProps) {
  const { refreshProfile } = useAuth();
  const [stage, setStage] = useState<'verifying' | 'token_input' | 'form' | 'done'>('verifying');
  const [tokenInput, setTokenInput] = useState('');
  const [verifyingToken, setVerifyingToken] = useState(false);
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function checkUrlRecovery() {
      if (!isSupabaseConfigured) {
        if (active) setStage('token_input');
        return;
      }
      const supabase = getSupabaseClient();
      if (!supabase) {
        if (active) setStage('token_input');
        return;
      }

      // 1) Cek token_hash pada query string (?token_hash=...&type=recovery)
      const params = new URLSearchParams(window.location.search);
      const tokenHash = params.get('token_hash');
      const linkType = params.get('type');
      if (tokenHash && (!linkType || linkType === 'recovery' || linkType === 'invite')) {
        const { error: otpErr } = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: 'recovery',
        });
        // Bersihkan query sensitif dari address bar
        window.history.replaceState({}, '', '/atur-password');
        if (!active) return;
        if (otpErr) {
          setError('Token aktivasi/reset tidak valid atau sudah pernah digunakan.');
          setStage('token_input');
          return;
        }
        setNotice(`Token berhasil diverifikasi. Silakan buat kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter tanpa spasi.`);
        setStage('form');
        return;
      }

      // 2) Cek hash (#access_token=...&refresh_token=...&type=recovery)
      if (window.location.hash && window.location.hash.includes('access_token=')) {
        const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''));
        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { error: sessionErr } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          window.history.replaceState({}, '', '/atur-password');
          if (!active) return;
          if (!sessionErr) {
            setNotice(`Tautan berhasil diverifikasi. Silakan buat kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter tanpa spasi.`);
            setStage('form');
            return;
          }
        }
      }

      // 3) Cek apakah sesi recovery sudah aktif otomatis
      const { data: sessionData } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionData.session?.access_token) {
        setStage('form');
        return;
      }

      setStage('token_input');
    }

    void checkUrlRecovery();
    return () => {
      active = false;
    };
  }, []);

  const handleVerifyManualToken = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const parsed = parseTokenHashFromInput(tokenInput);
    if (!parsed) {
      setError('Masukkan token atau tautan aktivasi/reset.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Supabase belum dikonfigurasi.');
      return;
    }

    setVerifyingToken(true);
    const { error: verifyErr } = await supabase.auth.verifyOtp({
      token_hash: parsed.tokenHash,
      type: parsed.type,
    });
    setVerifyingToken(false);

    if (verifyErr) {
      setError('Token tidak valid, kedaluwarsa, atau sudah digunakan.');
      return;
    }

    setTokenInput('');
    setNotice(`Token berhasil diverifikasi. Silakan buat kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter tanpa spasi.`);
    setStage('form');
  };

  const handleSetPassword = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const pwErr = validatePasswordPair(newPassword, confirmPassword);
    if (pwErr) {
      setError(pwErr);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setError('Supabase belum dikonfigurasi.');
      return;
    }

    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token;
    if (!token) {
      setError('Sesi verifikasi token telah berakhir. Silakan minta token reset baru dari leader/superadmin.');
      setStage('token_input');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          action: 'change_own_password',
          newPassword,
          confirmPassword,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(payload.error || 'Gagal menyimpan kata sandi baru.');
        return;
      }

      setNewPassword('');
      setConfirmPassword('');
      await supabase.auth.refreshSession().catch(() => undefined);
      await refreshProfile();
      setStage('done');
    } catch {
      setError('Tidak dapat terhubung ke server.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-[100dvh] mj-auth-wallpaper flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[440px] tactile-card rounded-[18px] p-6 space-y-4">
        <div>
          <MoraJawsBrand
            variant="horizontal"
            size="gate"
            tone="light"
            reflection={false}
            animated={false}
            className="mb-1.5"
          />
          <h1 className="mt-1 font-display text-[19px] font-semibold text-ink leading-6">
            Atur Kata Sandi
          </h1>
          <p className="mt-1 text-[13px] text-ink-secondary leading-5">
            Aktivasi akun installer atau atur ulang kata sandi menggunakan token sekali pakai.
          </p>
        </div>

        {stage === 'verifying' && (
          <div className="py-6 text-center text-[13px] text-ink-secondary">
            Memverifikasi token aktivasi/reset...
          </div>
        )}

        {stage === 'token_input' && (
          <form onSubmit={handleVerifyManualToken} className="space-y-3.5" noValidate>
            <div>
              <label
                htmlFor="recovery-token-input"
                className="block text-[13px] font-medium text-ink-secondary mb-1"
              >
                Token atau tautan aktivasi / reset
              </label>
              <textarea
                id="recovery-token-input"
                rows={3}
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                placeholder="Tempel token_hash atau tautan /atur-password dari leader / superadmin"
                className="w-full p-3 text-[12.5px] font-code bg-surface border border-border rounded-[10px] text-ink placeholder:text-ink-muted"
              />
            </div>

            {error && (
              <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[13px]">
                {error}
              </div>
            )}

            <GlowButton
              type="submit"
              disabled={verifyingToken || !isSupabaseConfigured}
              loading={verifyingToken}
              loadingText="Memverifikasi..."
              outerGlowColor="#7135B5"
              className="w-full h-10 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white text-[13px] font-medium rounded-[10px] inline-flex items-center justify-center cursor-pointer"
            >
              <KeyRound className="w-4 h-4" strokeWidth={1.75} />
              <span>Verifikasi Token</span>
            </GlowButton>
          </form>
        )}

        {stage === 'form' && (
          <form onSubmit={handleSetPassword} className="space-y-3.5" noValidate>
            {notice && (
              <div className="border border-status-done-border bg-status-done-bg text-status-done rounded-[10px] px-3 py-2 text-[13px]">
                {notice}
              </div>
            )}

            <PasswordPairFields
              idPrefix="set-password"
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
              <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[13px]">
                {error}
              </div>
            )}

            <GlowButton
              type="submit"
              disabled={submitting || !isPasswordPairValid(newPassword, confirmPassword)}
              loading={submitting}
              loadingText="Menyimpan..."
              outerGlowColor="#7135B5"
              className="w-full h-10 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white text-[13px] font-medium rounded-[10px] inline-flex items-center justify-center cursor-pointer"
            >
              Simpan Kata Sandi Baru
            </GlowButton>
          </form>
        )}

        {stage === 'done' && (
          <div className="space-y-4">
            <div className="border border-status-done-border bg-status-done-bg text-status-done rounded-[10px] px-3.5 py-3 text-[13px] flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
              <span>
                Kata sandi berhasil diperbarui. Anda dapat masuk atau melanjutkan ke aplikasi.
              </span>
            </div>
            <GlowButton
              type="button"
              onClick={onBackToLogin}
              outerGlowColor="#7135B5"
              className="w-full h-10 bg-primary hover:bg-primary-hover text-white text-[13px] font-medium rounded-[10px] inline-flex items-center justify-center cursor-pointer"
            >
              Buka MoraJaws
            </GlowButton>
          </div>
        )}

        {stage !== 'done' && (
          <div className="pt-3 border-t border-border">
            <button
              type="button"
              onClick={onBackToLogin}
              className="text-[12.5px] font-medium text-ink-secondary hover:text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kembali ke halaman Login</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
