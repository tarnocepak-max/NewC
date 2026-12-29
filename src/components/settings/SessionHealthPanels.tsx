import { useCallback, useEffect, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../../lib/tableBreakpoint';
import { LogOut, RefreshCw, ShieldAlert } from 'lucide-react';
import { ROLE_LABELS } from '../../config/navigation';
import { formatDateTimeWIB } from '../../lib/date';
import { runSystemHealthCheck } from '../../lib/settingsOps';
import { KpiLiftBox } from '../kpi/KpiLiftBox';
import type { StaffMember, SystemHealthSnapshot, UserProfile } from '../../types/app';

interface SessionPanelProps {
  user: UserProfile;
  accessToken: string | null;
  onSignOutAllDevices: () => Promise<{ ok: boolean; error: string | null }>;
  onFeedback: (kind: 'success' | 'error', text: string) => void;
}

export function SessionPanel({
  user,
  accessToken,
  onSignOutAllDevices,
  onFeedback,
}: SessionPanelProps) {
  const isSuperadmin = user.role === 'superadmin';
  const [confirmSelfOpen, setConfirmSelfOpen] = useState(false);
  const [selfSigningOut, setSelfSigningOut] = useState(false);

  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [staffError, setStaffError] = useState<string | null>(null);
  const [searchStaff, setSearchStaff] = useState('');
  const [forceTarget, setForceTarget] = useState<StaffMember | null>(null);
  const [forcingId, setForcingId] = useState<string | null>(null);

  const loadStaff = useCallback(async () => {
    if (!isSuperadmin || !accessToken) return;
    setLoadingStaff(true);
    setStaffError(null);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        users?: StaffMember[];
        error?: string;
      };
      if (!res.ok) {
        setStaffError(data.error || 'Gagal memuat daftar staff.');
        setStaff([]);
      } else {
        setStaff(Array.isArray(data.users) ? data.users : []);
      }
    } catch {
      setStaffError('Tidak dapat terhubung ke endpoint /api/admin-users.');
    } finally {
      setLoadingStaff(false);
    }
  }, [accessToken, isSuperadmin]);

  useEffect(() => {
    void loadStaff();
  }, [loadStaff]);

  const handleConfirmSelfSignOutAll = async () => {
    setSelfSigningOut(true);
    const res = await onSignOutAllDevices();
    setSelfSigningOut(false);
    setConfirmSelfOpen(false);
    if (!res.ok) {
      onFeedback('error', res.error || 'Gagal keluar dari semua perangkat.');
    }
  };

  const handleForceLogout = async () => {
    if (!forceTarget || !accessToken) return;
    setForcingId(forceTarget.id);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          action: 'force_logout_user',
          userId: forceTarget.id,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        onFeedback('error', data.error || 'Gagal mengakhiri sesi pengguna.');
      } else {
        onFeedback(
          'success',
          `Semua sesi aktif untuk ${forceTarget.fullName || forceTarget.email} telah dicabut.`,
        );
      }
    } catch {
      onFeedback('error', 'Tidak dapat menghubungi endpoint /api/admin-users.');
    } finally {
      setForcingId(null);
      setForceTarget(null);
    }
  };

  const filteredStaff = staff.filter((member) => {
    const q = searchStaff.trim().toLowerCase();
    if (!q) return true;
    return (
      (member.fullName || '').toLowerCase().includes(q) ||
      member.email.toLowerCase().includes(q) ||
      member.role.toLowerCase().includes(q)
    );
  });

  return (
    <div className="space-y-4">
      <section className="bg-white border border-border rounded-[6px] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-[14px] font-semibold text-ink">Sesi Akun Anda</h3>
          <p className="text-[13px] text-ink-secondary">
            Masuk sebagai <strong className="text-ink">{user.email}</strong> · {ROLE_LABELS[user.role]}.
            Gunakan tombol berikut untuk mencabut seluruh sesi aktif di browser dan perangkat lain.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setConfirmSelfOpen(true)}
          className="h-9 px-4 border border-status-cancel bg-white hover:bg-status-cancel-bg text-status-cancel rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <LogOut className="w-4 h-4" strokeWidth={1.75} />
          <span>Keluar dari Semua Perangkat</span>
        </button>
      </section>

      {isSuperadmin && (
        <section className="neu-table-panel overflow-hidden">
          <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-ink">
                Force Logout Pengguna (Superadmin)
              </h3>
              <p className="text-[12px] text-ink-secondary">
                Cabut sesi aktif staf lain agar wajib masuk ulang pada permintaan berikutnya.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                type="search"
                value={searchStaff}
                onChange={(e) => setSearchStaff(e.target.value)}
                placeholder="Cari nama / email / peran"
                className="mj-search-morph h-8 w-56 px-2.5 text-[12px] border border-border rounded-[6px] text-ink"
              />
              <button
                type="button"
                onClick={() => void loadStaff()}
                className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingStaff ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                <span>Muat Ulang</span>
              </button>
            </div>
          </div>

          {staffError ? (
            <div className="p-4 text-[13px] text-status-cancel">{staffError}</div>
          ) : loadingStaff ? (
            <div className="p-6 text-center text-[13px] text-ink-secondary">Memuat daftar staff...</div>
          ) : filteredStaff.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-ink-secondary">
              Tidak ada pengguna yang cocok dengan pencarian.
            </div>
          ) : (
            <>
              <div className={`${TABLE_MOBILE_BLOCK} neu-list-light`}>
                {filteredStaff.map((member) => (
                  <article key={member.id} className="p-3.5 space-y-2">
                    <div className="flex items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold text-ink truncate">
                          {member.fullName || '—'}
                        </div>
                        <div className="text-[12px] text-ink-secondary truncate">{member.email}</div>
                      </div>
                      <span className={`shrink-0 text-[11px] font-semibold ${member.active ? 'text-status-done' : 'text-ink-muted'}`}>
                        {member.active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] text-ink-secondary">
                      <span>{ROLE_LABELS[member.role] || member.role}</span>
                      <span className="tabular-nums">
                        {member.lastSignInAt ? formatDateTimeWIB(member.lastSignInAt) : '—'}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={forcingId === member.id}
                      onClick={() => setForceTarget(member)}
                      className="w-full min-h-[38px] px-3 border border-border bg-white hover:border-status-cancel hover:text-status-cancel rounded-[6px] text-[12px] font-medium text-ink disabled:opacity-50 cursor-pointer"
                    >
                      {forcingId === member.id ? 'Memproses...' : 'Force Logout'}
                    </button>
                  </article>
                ))}
              </div>
              <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-background text-[12px] font-semibold text-ink-secondary">
                      <th className="px-4 py-2">Nama</th>
                      <th className="px-4 py-2">Email</th>
                      <th className="px-4 py-2">Peran</th>
                      <th className="px-4 py-2">Status</th>
                      <th className="px-4 py-2">Login Terakhir (WIB)</th>
                      <th className="px-4 py-2 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-secondary text-[13px]">
                    {filteredStaff.map((member) => (
                      <tr key={member.id} className="table-row-hover">
                        <td className="px-4 py-2 font-medium text-ink whitespace-nowrap">
                          {member.fullName || '—'}
                        </td>
                        <td className="px-4 py-2 text-ink-secondary whitespace-nowrap">{member.email}</td>
                        <td className="px-4 py-2 text-ink whitespace-nowrap">
                          {ROLE_LABELS[member.role] || member.role}
                        </td>
                        <td className="px-4 py-2 whitespace-nowrap text-ink-secondary">
                          {member.active ? 'Aktif' : 'Nonaktif'}
                        </td>
                        <td className="px-4 py-2 text-ink-secondary tabular-nums whitespace-nowrap">
                          {member.lastSignInAt ? formatDateTimeWIB(member.lastSignInAt) : '—'}
                        </td>
                        <td className="px-4 py-2 text-right whitespace-nowrap">
                          <button
                            type="button"
                            disabled={forcingId === member.id}
                            onClick={() => setForceTarget(member)}
                            className="h-7 px-2.5 border border-border bg-white hover:border-status-cancel hover:text-status-cancel rounded-[4px] text-[12px] font-medium text-ink disabled:opacity-50 cursor-pointer"
                          >
                            {forcingId === member.id ? 'Memproses...' : 'Force Logout'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      )}

      {confirmSelfOpen && (
        <div
          className="fixed inset-0 z-modal flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-border rounded-[8px] p-5 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 text-status-cancel shrink-0 mt-0.5" strokeWidth={1.75} />
              <div className="space-y-1">
                <h3 className="text-[15px] font-semibold text-ink">
                  Keluar dari semua perangkat?
                </h3>
                <p className="text-[13px] text-ink-secondary">
                  Semua sesi aktif akun Anda di perangkat ini dan perangkat lain akan diakhiri. Anda
                  perlu masuk kembali dengan email dan kata sandi.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSelfOpen(false)}
                className="h-8 px-3 border border-border bg-white rounded-[6px] text-[13px] text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={selfSigningOut}
                onClick={() => void handleConfirmSelfSignOutAll()}
                className="h-8 px-3.5 bg-status-cancel hover:bg-status-cancel text-white rounded-[6px] text-[13px] font-medium disabled:opacity-60 cursor-pointer"
              >
                {selfSigningOut ? 'Memproses...' : 'Ya, Keluar Semua'}
              </button>
            </div>
          </div>
        </div>
      )}

      {forceTarget && (
        <div
          className="fixed inset-0 z-modal flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-white border border-border rounded-[8px] p-5 space-y-4">
            <div className="space-y-1">
              <h3 className="text-[15px] font-semibold text-ink">Force logout pengguna?</h3>
              <p className="text-[13px] text-ink-secondary">
                Sesi aktif untuk{' '}
                <strong className="text-ink">
                  {forceTarget.fullName || forceTarget.email}
                </strong>{' '}
                akan segera diakhiri dan tercatat pada Audit Log serta Login Log.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setForceTarget(null)}
                className="h-8 px-3 border border-border bg-white rounded-[6px] text-[13px] text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={Boolean(forcingId)}
                onClick={() => void handleForceLogout()}
                className="h-8 px-3.5 bg-status-cancel hover:bg-status-cancel text-white rounded-[6px] text-[13px] font-medium disabled:opacity-60 cursor-pointer"
              >
                {forcingId ? 'Memproses...' : 'Force Logout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function SystemHealthPanel() {
  const [snapshot, setSnapshot] = useState<SystemHealthSnapshot | null>(null);
  const [checking, setChecking] = useState(false);

  const runCheck = useCallback(async () => {
    setChecking(true);
    const res = await runSystemHealthCheck();
    setSnapshot(res);
    setChecking(false);
  }, []);

  useEffect(() => {
    void runCheck();
  }, [runCheck]);

  const statusText = (ok: boolean, yes = 'Siap', no = 'Belum siap') => (
    <span className={ok ? 'text-status-done font-medium' : 'text-status-cancel font-medium'}>
      {ok ? yes : no}
    </span>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-[14px] font-semibold text-ink">Kesehatan Sistem</h3>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            {snapshot
              ? `Pemeriksaan terakhir: ${formatDateTimeWIB(snapshot.checkedAt)}`
              : 'Memeriksa layanan API, database Supabase, storage, dan email Resend.'}
          </p>
        </div>
        <button
          type="button"
          disabled={checking}
          onClick={() => void runCheck()}
          className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>{checking ? 'Memeriksa...' : 'Periksa Ulang'}</span>
        </button>
      </div>

      {!snapshot ? (
        <div className="bg-white border border-border rounded-[6px] p-6 text-center text-[13px] text-ink-secondary">
          Menjalankan pemeriksaan kesehatan sistem...
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5 space-y-1">
              <p className="text-[12px] text-ink-secondary">Server API</p>
              <p className="text-[15px] font-semibold tabular-nums text-ink">
                {snapshot.apiOk ? 'Terhubung' : 'Tidak merespons'}
              </p>
              <p className="text-[12px] text-ink-secondary tabular-nums">
                Latensi: {snapshot.apiLatencyMs !== null ? `${snapshot.apiLatencyMs} ms` : '—'}
              </p>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5 space-y-1">
              <p className="text-[12px] text-ink-secondary">Database Supabase</p>
              <p className="text-[15px] font-semibold tabular-nums text-ink">
                {snapshot.dbOk ? 'Terhubung' : 'Bermasalah'}
              </p>
              <p className="text-[12px] text-ink-secondary tabular-nums">
                Latensi: {snapshot.dbLatencyMs !== null ? `${snapshot.dbLatencyMs} ms` : '—'}
              </p>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5 space-y-1">
              <p className="text-[12px] text-ink-secondary">Email Resend (/api/notify)</p>
              <p className="text-[15px] font-semibold text-ink">
                {snapshot.resendConfigured ? 'Terkonfigurasi' : 'Belum diatur'}
              </p>
              <p className="text-[12px] text-ink-secondary">
                Pengirim: {snapshot.resendFromConfigured ? 'Kustom' : 'Default'}
              </p>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5 space-y-1">
              <p className="text-[12px] text-ink-secondary">Koneksi Perangkat</p>
              <p className="text-[15px] font-semibold text-ink">
                {snapshot.browserOnline ? 'Online' : 'Offline'}
              </p>
              <p className="text-[12px] text-ink-secondary tabular-nums">
                Tabel siap: {snapshot.tables.filter((t) => t.status === 'ready').length}/
                {snapshot.tables.length}
              </p>
            </KpiLiftBox>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <section className="neu-panel-light overflow-hidden">
              <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface-header)] text-[13px] font-bold text-ink">
                Konfigurasi Server & Bucket
              </div>
              <div className="neu-list-light text-[13px]">
                <div className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">SUPABASE_URL</span>
                  {statusText(snapshot.supabaseUrlConfigured)}
                </div>
                <div className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">SUPABASE_SERVICE_ROLE_KEY</span>
                  {statusText(snapshot.serviceRoleConfigured)}
                </div>
                <div className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-ink-secondary">RESEND_API_KEY</span>
                  {statusText(snapshot.resendConfigured, 'Tersedia', 'Kosong')}
                </div>
                {snapshot.buckets.map((bucket) => (
                  <div key={bucket.name} className="px-4 py-2 flex items-center justify-between gap-2">
                    <span className="text-ink-secondary">Bucket {bucket.name}</span>
                    {statusText(bucket.ok, 'Dapat diakses', bucket.detail)}
                  </div>
                ))}
                {snapshot.dbError && (
                  <div className="px-4 py-2 text-[12px] text-status-cancel">
                    Catatan DB: {snapshot.dbError}
                  </div>
                )}
              </div>
            </section>

            <section className="neu-panel-light overflow-hidden">
              <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface-header)] text-[13px] font-bold text-ink">
                Ringkasan Tabel Inti
              </div>
              <div className="max-h-[280px] overflow-y-auto neu-list-light text-[13px]">
                {snapshot.tables.map((t) => (
                  <div key={t.table} className="px-4 py-2 flex items-center justify-between gap-2">
                    <span className="text-ink">
                      {t.label} <span className="text-[12px] text-ink-secondary font-mono">({t.table})</span>
                    </span>
                    <span
                      className={`tabular-nums text-[12px] font-medium ${
                        t.status === 'ready'
                          ? 'text-status-done'
                          : t.status === 'missing'
                            ? 'text-status-pending'
                            : 'text-status-cancel'
                      }`}
                    >
                      {t.status === 'ready'
                        ? `${t.count ?? 0} baris`
                        : t.status === 'missing'
                          ? 'Belum ada'
                          : t.status === 'restricted'
                            ? 'Dibatasi RLS'
                            : 'Error'}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}
