import { useRef, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CalendarCheck,
  Camera,
  Loader2,
  LogOut,
  RefreshCw,
  WifiOff,
} from 'lucide-react';
import { ROLE_LABELS } from '../config/navigation';
import { useAuth } from '../context/AuthContext';
import { useInstallerRuntime } from '../context/InstallerRuntimeContext';
import { formatDateWIB } from '../lib/date';
import { AttendanceSelfieCamera } from './installer/AttendanceSelfieCamera';
import type { GeoFix } from '../types/app';

interface AttendanceGateProps {
  children: ReactNode;
}

export function AttendanceGate({ children }: AttendanceGateProps) {
  const { user, signOut } = useAuth();
  const {
    gateStatus,
    gateWorkDate,
    todayApprovedLeave,
    gateCheckError,
    isOnline,
    refreshAttendance,
    acknowledgeLeaveExempt,
    clockIn,
  } = useInstallerRuntime();

  const [cameraOpen, setCameraOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const savingRef = useRef(false);

  if (gateStatus === 'passed') {
    return <>{children}</>;
  }

  const staffName = user?.fullName || user?.email || 'Staf';
  const roleLabel = user ? ROLE_LABELS[user.role] : '';
  const todayLabel = formatDateWIB(gateWorkDate);

  const handleRetryCheck = async () => {
    if (retrying) return;
    setRetrying(true);
    setActionError(null);
    await refreshAttendance();
    setRetrying(false);
  };

  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  const handleSelfieSubmit = async (blob: Blob, fix: GeoFix, address?: string | null) => {
    if (savingRef.current) {
      return { ok: false, error: 'Absen masuk sedang diproses. Mohon tunggu sebentar.' };
    }
    savingRef.current = true;
    setSaving(true);
    setActionError(null);

    try {
      const res = await clockIn(blob, fix, address);
      if (!res.ok) {
        const msg = res.error || 'Gagal menyimpan absen masuk. Silakan coba lagi.';
        setActionError(msg);
        return { ok: false, error: msg };
      }
      setCameraOpen(false);
      return { ok: true, error: null, alreadySaved: res.alreadySaved };
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-gate-title"
        className="fixed inset-0 z-50 bg-canvas flex items-center justify-center p-4 overflow-y-auto"
      >
        <div className="tactile-card rounded-[18px] w-full max-w-md p-6 space-y-5">
          {/* Header identitas */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="font-display text-[13px] font-semibold text-primary">MoraJaws</p>
              <h1
                id="attendance-gate-title"
                className="font-display text-[18px] font-semibold text-ink mt-0.5"
              >
                {gateStatus === 'checking' && 'Memeriksa Absensi'}
                {gateStatus === 'error' && 'Gagal Memeriksa Absensi'}
                {gateStatus === 'exempt' && 'Cuti / Izin Disetujui'}
                {gateStatus === 'required' && 'Wajib Absen Masuk'}
              </h1>
              <p className="text-[12px] text-ink-secondary mt-1 truncate">
                {staffName}
                {roleLabel ? ` · ${roleLabel}` : ''} · {todayLabel}
              </p>
            </div>
          </div>

          {/* State: checking */}
          {gateStatus === 'checking' && (
            <div className="py-6 flex flex-col items-center justify-center text-center gap-3">
              <Loader2 className="w-7 h-7 text-primary animate-spin" strokeWidth={1.75} />
              <p className="text-[13px] text-ink-secondary">
                Memeriksa status absensi dan izin Anda hari ini (WIB)...
              </p>
            </div>
          )}

          {/* State: error jaringan / server */}
          {gateStatus === 'error' && (
            <div className="space-y-4">
              <div className="rounded-[14px] bg-status-cancel-bg border border-status-cancel-border p-4 flex items-start gap-3">
                <AlertTriangle
                  className="w-5 h-5 text-status-cancel shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-[13px] font-semibold text-status-cancel">
                    Tidak dapat memverifikasi status absensi Anda
                  </p>
                  <p className="text-[12px] text-ink-secondary break-words">
                    {gateCheckError || 'Terjadi kendala koneksi saat menghubungi server.'}
                  </p>
                  <p className="text-[12px] text-ink-muted pt-1">
                    Sistem tidak menganggap Anda belum absen. Periksa koneksi internet lalu tekan
                    Coba Lagi.
                  </p>
                </div>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={retrying || signingOut}
                  onClick={() => void handleRetryCheck()}
                  className="flex-1 min-h-[44px] px-4 rounded-[10px] bg-primary hover:bg-primary-hover disabled:opacity-60 text-surface text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed shadow-[var(--shadow-tactile-primary)]"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${retrying ? 'animate-spin' : ''}`}
                    strokeWidth={1.75}
                  />
                  <span>{retrying ? 'Memeriksa...' : 'Coba Lagi'}</span>
                </button>

                <button
                  type="button"
                  disabled={signingOut}
                  onClick={() => void handleSignOut()}
                  className="tactile-control min-h-[44px] px-4 rounded-[10px] text-[13px] font-medium text-ink inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <LogOut className="w-4 h-4" strokeWidth={1.75} />
                  <span>Keluar</span>
                </button>
              </div>
            </div>
          )}

          {/* State: pengecualian cuti / izin approved */}
          {gateStatus === 'exempt' && todayApprovedLeave && (
            <div className="space-y-4">
              <div className="rounded-[14px] bg-status-done-bg border border-status-done-border p-4 flex items-start gap-3">
                <CalendarCheck
                  className="w-5 h-5 text-status-done shrink-0 mt-0.5"
                  strokeWidth={1.75}
                />
                <div className="min-w-0 space-y-1">
                  <p className="text-[13px] font-semibold text-status-done">
                    Anda tercatat memiliki {todayApprovedLeave.kind} yang disetujui
                  </p>
                  <p className="text-[12px] text-ink-secondary tabular-nums">
                    Periode: {formatDateWIB(todayApprovedLeave.dateFrom)} s.d.{' '}
                    {formatDateWIB(todayApprovedLeave.dateTo)}
                  </p>
                  {todayApprovedLeave.note && (
                    <p className="text-[12px] text-ink-secondary">{todayApprovedLeave.note}</p>
                  )}
                </div>
              </div>

              {actionError && (
                <div className="rounded-[10px] bg-status-cancel-bg border border-status-cancel-border px-3.5 py-2.5 text-[12px] text-status-cancel">
                  {actionError}
                </div>
              )}

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={saving || signingOut}
                  onClick={() => acknowledgeLeaveExempt()}
                  className="w-full min-h-[44px] px-4 rounded-[10px] bg-primary hover:bg-primary-hover disabled:opacity-60 text-surface text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed shadow-[var(--shadow-tactile-primary)]"
                >
                  <span>Masuk ke Portal</span>
                </button>

                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    disabled={saving || !isOnline || signingOut}
                    onClick={() => {
                      setActionError(null);
                      setCameraOpen(true);
                    }}
                    className="tactile-control min-h-[44px] px-3 rounded-[10px] text-[13px] font-medium text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <Camera className="w-4 h-4" strokeWidth={1.75} />
                    <span>{saving ? 'Menyimpan...' : 'Absen Masuk'}</span>
                  </button>

                  <button
                    type="button"
                    disabled={saving || signingOut}
                    onClick={() => void handleSignOut()}
                    className="tactile-control min-h-[44px] px-3 rounded-[10px] text-[13px] font-medium text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    <LogOut className="w-4 h-4" strokeWidth={1.75} />
                    <span>Keluar</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* State: belum absen */}
          {gateStatus === 'required' && (
            <div className="space-y-4">
              <div className="rounded-[14px] bg-status-pending-bg border border-status-pending-border p-4 space-y-1.5">
                <p className="text-[13px] font-semibold text-status-pending">
                  Anda belum absen masuk hari ini
                </p>
                <p className="text-[12px] text-ink-secondary leading-relaxed">
                  Ambil foto selfie dengan kamera depan dan pastikan GPS aktif untuk membuka akses
                  portal MoraJaws. Jam absen tercatat otomatis dari server.
                </p>
              </div>

              {!isOnline && (
                <div className="rounded-[10px] bg-status-neutral-bg border border-status-neutral-border px-3.5 py-2.5 flex items-center gap-2 text-[12px] text-status-neutral">
                  <WifiOff className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                  <span>Tidak ada koneksi internet. Sambungkan jaringan untuk absen masuk.</span>
                </div>
              )}

              {actionError && (
                <div className="rounded-[10px] bg-status-cancel-bg border border-status-cancel-border px-3.5 py-2.5 text-[12px] text-status-cancel break-words">
                  {actionError}
                </div>
              )}

              {saving && (
                <div className="rounded-[10px] bg-primary-soft border border-border px-3.5 py-2.5 flex items-center gap-2 text-[12px] text-primary font-medium">
                  <Loader2 className="w-4 h-4 animate-spin shrink-0" strokeWidth={1.75} />
                  <span>Mengunggah selfie dan menyimpan absen masuk...</span>
                </div>
              )}

              <div className="flex flex-col sm:flex-row gap-2.5">
                <button
                  type="button"
                  disabled={saving || !isOnline || signingOut}
                  onClick={() => {
                    setActionError(null);
                    setCameraOpen(true);
                  }}
                  className="flex-1 min-h-[44px] px-4 rounded-[10px] bg-primary hover:bg-primary-hover disabled:opacity-50 text-surface text-[13px] font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed shadow-[var(--shadow-tactile-primary)]"
                >
                  <Camera className="w-4 h-4" strokeWidth={1.75} />
                  <span>{saving ? 'Menyimpan...' : 'Absen Masuk'}</span>
                </button>

                <button
                  type="button"
                  disabled={saving || signingOut}
                  onClick={() => void handleSignOut()}
                  className="tactile-control min-h-[44px] px-4 rounded-[10px] text-[13px] font-medium text-ink inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  <LogOut className="w-4 h-4" strokeWidth={1.75} />
                  <span>Keluar</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Modal selfie otomatis BlazeFace tampil di atas gate (z-[60] > z-50) */}
      <AttendanceSelfieCamera
        open={cameraOpen}
        mode="in"
        staffName={staffName}
        onSubmit={handleSelfieSubmit}
        onClose={() => setCameraOpen(false)}
      />
    </>
  );
}
