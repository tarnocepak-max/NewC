import { useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Link2,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { ROLE_LABELS } from '../config/navigation';
import { downloadCsvFile } from '../lib/csv';
import { formatDateTimeWIB } from '../lib/date';
import {
  MIN_PASSWORD_LENGTH,
  isPasswordPairValid,
  validatePasswordPair,
} from '../lib/accountUtils';
import { PasswordPairFields } from './AccountFormControls';
import type { RecoveryTokenOnce, StaffMember, TemporaryCredential } from '../types/app';

function CopyButton({ text, label = 'Salin' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard mungkin diblokir di iframe
    }
  };

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="h-8 px-2.5 tactile-control rounded-[8px] inline-flex items-center gap-1.5 text-[12px] font-medium text-ink-secondary whitespace-nowrap shrink-0 cursor-pointer"
    >
      {copied ? (
        <>
          <Check className="w-3.5 h-3.5 text-status-done" strokeWidth={1.75} />
          <span className="text-status-done">Tersalin</span>
        </>
      ) : (
        <>
          <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>{label}</span>
        </>
      )}
    </button>
  );
}

export function OnceCredentialsModal({
  title,
  credentials,
  failed = [],
  onClose,
}: {
  title: string;
  credentials: TemporaryCredential[];
  failed?: Array<{ email: string; reason: string }>;
  onClose: () => void;
}) {
  const handleDownloadCsv = () => {
    if (credentials.length === 0) return;
    downloadCsvFile(
      ['Nama', 'Username', 'Email', 'Peran', 'Password Sementara'],
      credentials.map((c) => [
        c.fullName || '',
        c.username || '',
        c.email,
        ROLE_LABELS[c.role],
        c.temporaryPassword,
      ]),
      'MoraJaws_PasswordSementara',
    );
  };

  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
      <div className="w-full max-w-[700px] tactile-menu rounded-[18px] p-5 space-y-4 max-h-[88dvh] flex flex-col">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-ink">{title}</h3>
            <p className="mt-1 text-[12.5px] text-status-pending leading-5">
              Kata sandi ini hanya ditampilkan sekali dan tidak disimpan di database atau log.
              Salin atau unduh sebelum menutup jendela ini.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="p-1 text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="overflow-y-auto border border-border rounded-[12px]">
          <table className="w-full text-left text-[13px] border-collapse">
            <thead className="bg-secondary border-b border-border text-ink-secondary">
              <tr>
                <th className="py-2.5 px-3 font-medium">Akun</th>
                <th className="py-2.5 px-3 font-medium">Peran</th>
                <th className="py-2.5 px-3 font-medium">Password Sementara</th>
                <th className="py-2.5 px-3 w-24 text-right font-medium">Salin</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {credentials.map((cred) => (
                <tr key={cred.userId}>
                  <td className="py-2.5 px-3">
                    <div className="font-medium text-ink">{cred.fullName || '—'}</div>
                    <div className="text-[12px] text-ink-muted">
                      {cred.username ? `${cred.username} · ` : ''}
                      {cred.email}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                    {ROLE_LABELS[cred.role]}
                  </td>
                  <td className="py-2.5 px-3 font-code text-[12.5px] text-ink select-all">
                    {cred.temporaryPassword}
                  </td>
                  <td className="py-2.5 px-3 text-right">
                    <CopyButton text={cred.temporaryPassword} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {failed.length > 0 && (
          <div className="border border-status-cancel-border bg-status-cancel-bg rounded-[10px] p-3 text-[12px] text-status-cancel">
            <div className="font-medium mb-1">Sebagian akun gagal diproses ({failed.length}):</div>
            <ul className="list-disc pl-4 space-y-0.5">
              {failed.map((f, idx) => (
                <li key={`${f.email}-${idx}`}>
                  {f.email || 'Akun'}: {f.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
          {credentials.length > 1 ? (
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="h-9 px-3.5 tactile-control rounded-[10px] text-[13px] font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" strokeWidth={1.75} />
              <span>Unduh CSV (Sekali)</span>
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 bg-primary hover:bg-primary-hover text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
          >
            Saya Sudah Menyimpan
          </button>
        </div>
      </div>
    </div>
  );
}

export function OnceRecoveryTokenModal({
  title,
  token,
  onClose,
}: {
  title: string;
  token: RecoveryTokenOnce;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
      <div className="w-full max-w-[600px] tactile-menu rounded-[18px] p-5 space-y-4 max-h-[88dvh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-ink">{title}</h3>
            <p className="mt-1 text-[12.5px] text-status-pending leading-5">
              Token / tautan ini hanya ditampilkan sekali, <strong>berlaku {token.expiresInHours ?? 24} jam</strong>
              {token.expiresAt ? ` (hingga ${formatDateTimeWIB(token.expiresAt)} WIB)` : ''}, dan
              tidak disimpan di database maupun log. Kirimkan ke pengguna agar dapat membuka halaman{' '}
              <span className="font-code">/atur-password</span>.
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="p-1 text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="bg-secondary/60 border border-border rounded-[12px] p-3 text-[13px] grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <div className="text-[11.5px] text-ink-muted">Akun</div>
            <div className="font-medium text-ink">{token.fullName || '—'}</div>
          </div>
          <div>
            <div className="text-[11.5px] text-ink-muted">Username / Email</div>
            <div className="font-code text-[12px] text-ink break-all">
              {token.username ? `${token.username} · ` : ''}
              {token.email}
            </div>
          </div>
        </div>

        {token.setPasswordUrl && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12.5px] font-medium text-ink-secondary inline-flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
                <span>Tautan Halaman Atur Password (Disarankan)</span>
              </label>
              <CopyButton text={token.setPasswordUrl} label="Salin Tautan" />
            </div>
            <div className="p-2.5 bg-surface border border-border rounded-[10px] font-code text-[12px] text-ink break-all select-all">
              {token.setPasswordUrl}
            </div>
          </div>
        )}

        {token.tokenHash && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-[12.5px] font-medium text-ink-secondary inline-flex items-center gap-1.5">
                <KeyRound className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
                <span>Token Hash (Tempel manual di /atur-password)</span>
              </label>
              <CopyButton text={token.tokenHash} label="Salin Token" />
            </div>
            <div className="p-2.5 bg-surface border border-border rounded-[10px] font-code text-[12px] text-ink break-all select-all">
              {token.tokenHash}
            </div>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label className="text-[12.5px] font-medium text-ink-secondary">
              Action Link Recovery (Supabase)
            </label>
            <CopyButton text={token.actionLink} label="Salin Link" />
          </div>
          <div className="p-2.5 bg-surface border border-border rounded-[10px] font-code text-[11.5px] text-ink-secondary break-all select-all">
            {token.actionLink}
          </div>
        </div>

        <div className="flex items-center justify-end pt-2 border-t border-border">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 bg-primary hover:bg-primary-hover text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
          >
            Saya Sudah Menyimpan
          </button>
        </div>
      </div>
    </div>
  );
}

export function ResetPasswordModal({
  member,
  submitting,
  onClose,
  onSubmitGenerated,
  onSubmitManual,
  onSubmitToken,
}: {
  member: StaffMember;
  submitting: boolean;
  onClose: () => void;
  onSubmitGenerated: () => Promise<void>;
  onSubmitManual: (password: string, confirmPassword: string) => Promise<string | null>;
  onSubmitToken: () => Promise<void>;
}) {
  const [mode, setMode] = useState<'generated' | 'manual' | 'token'>('token');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'token') {
      await onSubmitToken();
      return;
    }
    if (mode === 'generated') {
      await onSubmitGenerated();
      return;
    }

    const pwErr = validatePasswordPair(newPassword, confirmPassword);
    if (pwErr) {
      setError(pwErr);
      return;
    }
    const err = await onSubmitManual(newPassword, confirmPassword);
    if (err) setError(err);
  };

  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
      <div className="w-full max-w-[480px] tactile-menu rounded-[18px] p-5 space-y-4">
        <div className="flex items-start justify-between gap-3 pb-3 border-b border-border">
          <div>
            <h3 className="font-display text-[15px] font-semibold text-ink">
              Reset Password / Token
            </h3>
            <p className="text-[12px] text-ink-muted mt-0.5">
              {member.fullName || member.username || member.email} ({ROLE_LABELS[member.role]})
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onClose}
            className="p-1 text-ink-muted hover:text-ink cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-secondary rounded-[10px]">
            {[
              { id: 'token' as const, label: 'Token Reset' },
              { id: 'generated' as const, label: 'Password Acak' },
              { id: 'manual' as const, label: 'Set Manual' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setError(null);
                }}
                className={`h-8 rounded-[8px] text-[12px] font-medium cursor-pointer ${
                  mode === tab.id
                    ? 'bg-surface text-primary border border-border'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {mode === 'token' && (
            <p className="text-[12.5px] text-ink-secondary leading-5">
              Sistem akan membuat token / tautan recovery sekali pakai melalui{' '}
              <span className="font-code">generateLink</span> (berlaku 24 jam) dan menandai{' '}
              <span className="font-code">must_change_password = true</span>. Pengguna dapat
              membuka halaman <span className="font-code">/atur-password</span> untuk membuat kata
              sandi baru minimal {MIN_PASSWORD_LENGTH} karakter tanpa spasi.
            </p>
          )}

          {mode === 'generated' && (
            <p className="text-[12.5px] text-ink-secondary leading-5">
              Server membuat kata sandi acak 16 karakter yang hanya ditampilkan sekali, menandai{' '}
              <span className="font-code">must_change_password = true</span>, dan mengakhiri sesi
              aktif akun ini.
            </p>
          )}

          {mode === 'manual' && (
            <div className="space-y-3">
              <PasswordPairFields
                idPrefix="reset-modal"
                layout="stack"
                password={newPassword}
                confirmPassword={confirmPassword}
                onPasswordChange={setNewPassword}
                onConfirmPasswordChange={setConfirmPassword}
                passwordLabel={`Kata sandi baru * (min. ${MIN_PASSWORD_LENGTH} karakter, tanpa spasi)`}
                confirmLabel="Konfirmasi kata sandi *"
                confirmPlaceholder="Ulangi kata sandi baru"
              />
              <p className="text-[12px] text-ink-muted">
                Kata sandi tidak disimpan atau dicatat di log. Akun wajib mengganti sandi pada login
                berikutnya.
              </p>
            </div>
          )}

          {error && (
            <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[12.5px]">
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                (mode === 'manual' && !isPasswordPairValid(newPassword, confirmPassword))
              }
              className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : mode === 'token'
                  ? 'Buat Token Sekali Pakai'
                  : mode === 'generated'
                    ? 'Buat Password Acak'
                    : 'Simpan Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function DeleteAccountConfirmModal({
  member,
  submitting,
  onClose,
  onConfirm,
}: {
  member: StaffMember;
  submitting: boolean;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
      <div className="w-full max-w-[440px] tactile-menu rounded-[18px] p-5 space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-[10px] bg-status-cancel-bg border border-status-cancel-border flex items-center justify-center shrink-0">
            <ShieldAlert className="w-4 h-4 text-status-cancel" strokeWidth={1.75} />
          </div>
          <div>
            <h3 className="font-display text-[15px] font-semibold text-ink">
              Hapus Akun {member.fullName || member.username || member.email}?
            </h3>
            <p className="mt-1 text-[12.5px] text-ink-secondary leading-5">
              Server akan memeriksa riwayat operasional akun (WO, laporan, verifikasi, absensi,
              cuti, chat, bukti foto, atau log). Jika akun <strong>sudah memiliki riwayat</strong>,
              akun hanya akan <strong>dinonaktifkan</strong> dan sesinya diakhiri agar jejak data
              tetap utuh. Jika belum punya riwayat, akun akan dihapus permanen.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary cursor-pointer"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={submitting}
            onClick={() => void onConfirm()}
            className="h-9 px-4 bg-status-cancel hover:opacity-90 disabled:opacity-60 text-white rounded-[10px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>{submitting ? 'Memproses...' : 'Lanjutkan'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
