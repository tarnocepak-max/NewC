import { useEffect, useRef, useState, type ReactNode } from 'react';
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
import { useToast } from '../context/ToastContext';
import { AttendanceSelfieCamera } from './installer/AttendanceSelfieCamera';
import { MoraJawsLoadingScreen } from './MoraJawsLoadingScreen';
import { MoraJawsBrand } from './MoraJawsBrand';
import { LOADING_TIMEOUT_MS, resolveAttendanceStageText } from '../lib/loadingState';
import { Button, LiquidSubmitButton } from './ui';
import type { GeoFix } from '../types/app';

interface AttendanceGateProps {
  children: ReactNode;
}

export function AttendanceGate({ children }: AttendanceGateProps) {
  const { user, signOut } = useAuth();
  const { showToast } = useToast();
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
  const [holdGateForAnim, setHoldGateForAnim] = useState(false);
  const [saving, setSaving] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [checkTimedOut, setCheckTimedOut] = useState(false);
  const [checkAttempt, setCheckAttempt] = useState(0);
  const retryingRef = useRef(false);
  const savingRef = useRef(false);
  const pendingSuccessDescRef = useRef<string | null>(null);

  useEffect(() => {
    if (gateStatus !== 'checking') {
      setCheckTimedOut(false);
      return;
    }
    setCheckTimedOut(false);
    const t = window.setTimeout(() => setCheckTimedOut(true), LOADING_TIMEOUT_MS);
    return () => window.clearTimeout(t);
  }, [gateStatus, checkAttempt]);

  const handleRetryCheck = async () => {
    if (retryingRef.current) return;
    retryingRef.current = true;
    setRetrying(true);
    setActionError(null);
    setCheckTimedOut(false);
    setCheckAttempt((n) => n + 1);
    try {
      await refreshAttendance();
    } finally {
      retryingRef.current = false;
      setRetrying(false);
    }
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

  if (gateStatus === 'checking') {
    return (
      <MoraJawsLoadingScreen
        variant="attendance"
        statusText={resolveAttendanceStageText(isOnline)}
        isOffline={!isOnline}
        isTimeout={checkTimedOut}
        retrying={retrying}
        onRetry={() => void handleRetryCheck()}
        secondaryActionLabel="Keluar"
        onSecondaryAction={() => void handleSignOut()}
        secondaryActionDisabled={signingOut}
      />
    );
  }

  if (gateStatus === 'passed' && !holdGateForAnim) {
    return <>{children}</>;
  }

  const staffName = user?.fullName || user?.email || 'Staf';
  const roleLabel = user ? ROLE_LABELS[user.role] : '';
  const todayLabel = formatDateWIB(gateWorkDate);


  const handleSelfieSubmit = async (blob: Blob, fix: GeoFix, address?: string | null) => {
    if (savingRef.current) {
      return { ok: false, error: 'Absen masuk sedang diproses. Mohon tunggu sebentar.' };
    }
    savingRef.current = true;
    setSaving(true);
    setActionError(null);
    pendingSuccessDescRef.current = null;

    try {
      const res = await clockIn(blob, fix, address);
      if (!res.ok) {
        const msg = res.error || 'Gagal menyimpan absen masuk. Silakan coba lagi.';
        setActionError(msg);
        showToast({ type: 'error', title: 'Absen masuk gagal', description: msg });
        return { ok: false, error: msg };
      }
      pendingSuccessDescRef.current = res.alreadySaved
        ? 'Kehadiran hari ini sudah tercatat sebelumnya.'
        : 'Selfie & GPS berhasil dicatat.';
      return { ok: true, error: null, alreadySaved: res.alreadySaved };
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleSelfieDone = (ok: boolean) => {
    if (ok) {
      const desc = pendingSuccessDescRef.current || 'Selfie & GPS berhasil dicatat.';
      pendingSuccessDescRef.current = null;
      setCameraOpen(false);
      setHoldGateForAnim(false);
      showToast({
        type: 'success',
        title: 'Absen masuk berhasil',
        description: desc,
      });
    } else {
      setHoldGateForAnim(false);
    }
  };

  return (
    <>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="attendance-gate-title"
        className="fixed inset-0 z-modal mj-auth-wallpaper flex items-center justify-center p-4 overflow-y-auto"
      >
        <div className="tactile-card rounded-[18px] w-full max-w-md p-6 space-y-5">
          {/* Header identitas */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <MoraJawsBrand
                variant="horizontal"
                size="gate"
                tone="light"
                reflection={false}
                animated={false}
                className="mb-1"
              />
              <h1
                id="attendance-gate-title"
                className="font-display text-[18px] font-semibold text-ink mt-0.5"
              >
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
                <Button
                  type="button"
                  variant="primary"
                  liquidGlass
                  size="md"
                  loading={retrying}
                  loadingText="Memeriksa…"
                  disabled={signingOut}
                  onClick={() => void handleRetryCheck()}
                  leftIcon={<RefreshCw className="w-4 h-4" strokeWidth={1.75} />}
                  className="flex-1"
                >
                  Coba Lagi
                </Button>

                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  loading={signingOut}
                  loadingText="Keluar…"
                  onClick={() => void handleSignOut()}
                  leftIcon={<LogOut className="w-4 h-4" strokeWidth={1.75} />}
                >
                  Keluar
                </Button>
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

                <div className="grid grid-cols-2 gap-2.5 items-center">
                  <LiquidSubmitButton
                    variant="clear"
                    disabled={!isOnline || signingOut || saving}
                    beforeSubmit={() => {
                      setActionError(null);
                      setCameraOpen(true);
                      return false;
                    }}
                    onSubmit={async () => false}
                  >
                    <Camera className="w-4 h-4" strokeWidth={1.75} />
                    <span>Absen Masuk</span>
                  </LiquidSubmitButton>

                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={signingOut}
                    loadingText="Keluar…"
                    disabled={saving}
                    onClick={() => void handleSignOut()}
                    leftIcon={<LogOut className="w-4 h-4" strokeWidth={1.75} />}
                    className="h-[56px] rounded-[18px]"
                  >
                    Keluar
                  </Button>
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

              <div className="flex flex-col sm:flex-row gap-2.5 items-stretch sm:items-center">
                <LiquidSubmitButton
                  variant="primary"
                  disabled={!isOnline || signingOut || saving}
                  beforeSubmit={() => {
                    setActionError(null);
                    setCameraOpen(true);
                    return false;
                  }}
                  onSubmit={async () => false}
                  wrapperClassName="flex-1"
                >
                  <Camera className="w-4 h-4" strokeWidth={1.75} />
                  <span>Absen Masuk</span>
                </LiquidSubmitButton>

                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  loading={signingOut}
                  loadingText="Keluar…"
                  disabled={saving}
                  onClick={() => void handleSignOut()}
                  leftIcon={<LogOut className="w-4 h-4" strokeWidth={1.75} />}
                  className="h-[56px] rounded-[18px]"
                >
                  Keluar
                </Button>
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
        onSubmitStart={() => setHoldGateForAnim(true)}
        onSubmitDone={handleSelfieDone}
        onClose={() => {
          setCameraOpen(false);
          setHoldGateForAnim(false);
        }}
      />
    </>
  );
}
