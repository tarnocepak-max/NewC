import { useRef, useState } from 'react';
import { Camera, ExternalLink, Image as ImageIcon, LogOut, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import { formatDateTimeWIB, formatDateWIB } from '../../lib/date';
import { buildGoogleMapsUrl } from '../../lib/geo';
import { getAttendanceSignedUrl } from '../../lib/installerOps';
import { OSM_ATTRIBUTION_TEXT, useReverseGeocodeAddress } from '../../lib/reverseGeocode';
import { useToast } from '../../context/ToastContext';
import type { GeoFix } from '../../types/app';
import { Badge, GlowButton, LiquidSubmitButton, SuccessMark } from '../ui';
import { AttendanceSelfieCamera } from './AttendanceSelfieCamera';

interface AttendanceCardProps {
  onChanged?: () => void;
}

export function AttendanceCard({ onChanged }: AttendanceCardProps = {}) {
  const { user, isPreviewMode } = useAuth();
  const { showToast } = useToast();
  const {
    attendance,
    attendanceLoading,
    attendanceError,
    gateWorkDate,
    isClockedIn,
    isClockedOut,
    isOnline,
    lastLocationSentAt,
    lastLocationError,
    clockIn,
    clockOut,
  } = useInstallerRuntime();

  const [cameraMode, setCameraMode] = useState<'in' | 'out' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);
  const [previewSelfie, setPreviewSelfie] = useState<{ title: string; url: string } | null>(null);
  const [loadingSelfie, setLoadingSelfie] = useState(false);
  const busyRef = useRef(false);
  const pendingSuccessRef = useRef<{ title: string; msg: string } | null>(null);

  const staffName = user?.fullName || user?.email || 'Staf';
  const todayLabel = formatDateWIB(gateWorkDate);
  const isInstaller = user?.role === 'installer';

  const inAddr = useReverseGeocodeAddress(
    attendance?.lat ?? null,
    attendance?.lng ?? null,
    attendance?.inAddress ?? null,
    Boolean(attendance && attendance.lat !== null && attendance.lng !== null),
  );
  const outAddr = useReverseGeocodeAddress(
    attendance?.outLat ?? null,
    attendance?.outLng ?? null,
    attendance?.outAddress ?? null,
    Boolean(attendance?.outAt && attendance.outLat != null && attendance.outLng != null),
  );
  const showOsmAttribution = inAddr.source === 'nominatim' || outAddr.source === 'nominatim';

  const handleSelfieSubmit = async (blob: Blob, fix: GeoFix, address?: string | null) => {
    const mode = cameraMode;
    if (!mode) {
      return { ok: false, error: 'Mode absensi tidak valid.' };
    }
    if (busyRef.current) {
      return { ok: false, error: 'Absensi sedang diproses. Mohon tunggu sebentar.' };
    }

    busyRef.current = true;
    setBusy(true);
    setActionError(null);
    setActionMessage(null);

    try {
      if (mode === 'in') {
        const res = await clockIn(blob, fix, address);
        if (!res.ok) {
          const msg = res.error || 'Gagal menyimpan absen masuk.';
          setActionError(msg);
          showToast({ type: 'error', title: 'Absen masuk gagal', description: msg });
          return { ok: false, error: msg };
        }
        const okMsg = res.alreadySaved
          ? 'Absen masuk hari ini sudah tercatat sebelumnya di server.'
          : 'Absen masuk berhasil dicatat dengan selfie & GPS.';
        pendingSuccessRef.current = { title: 'Absen masuk berhasil', msg: okMsg };
        return { ok: true, error: null, alreadySaved: res.alreadySaved };
      }

      const res = await clockOut(blob, fix, address);
      if (!res.ok) {
        const msg = res.error || 'Gagal menyimpan absen pulang.';
        setActionError(msg);
        showToast({ type: 'error', title: 'Absen pulang gagal', description: msg });
        return { ok: false, error: msg };
      }
      const okMsg = res.alreadySaved
        ? 'Absen pulang hari ini sudah tercatat sebelumnya di server.'
        : 'Absen pulang berhasil dicatat dengan selfie & GPS.';
      pendingSuccessRef.current = { title: 'Absen pulang berhasil', msg: okMsg };
      return { ok: true, error: null, alreadySaved: res.alreadySaved };
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleSelfieDone = (ok: boolean) => {
    if (!ok) return;
    const pending = pendingSuccessRef.current;
    pendingSuccessRef.current = null;
    setCameraMode(null);
    if (pending) {
      setActionMessage(pending.msg);
      showToast({ type: 'success', title: pending.title, description: pending.msg });
    }
    onChanged?.();
  };

  const handleViewSelfie = async (path: string | null | undefined, title: string) => {
    if (!path) return;
    setLoadingSelfie(true);
    setActionError(null);
    const url = await getAttendanceSignedUrl(path);
    setLoadingSelfie(false);
    if (!url) {
      setActionError('Foto selfie belum dapat dimuat dari penyimpanan.');
      return;
    }
    setPreviewSelfie({ title, url });
  };

  return (
    <section
      aria-label="Status Absensi Hari Ini"
      className="tactile-card rounded-[18px] p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div className="min-w-0 space-y-1.5">
          <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold text-ink">
            <span className="font-display">Absensi Saya</span>
            <span className="text-border" aria-hidden="true">
              ·
            </span>
            <span className="font-normal text-ink-secondary tabular-nums">{todayLabel}</span>
            {!attendanceLoading && (
              <Badge
                variant={
                  isClockedIn
                    ? 'neon-success'
                    : isClockedOut
                      ? 'neon-neutral'
                      : 'neon-pending'
                }
                dot={isClockedIn}
                size="default"
              >
                {isClockedIn ? 'Hadir' : isClockedOut ? 'Selesai' : 'Belum Absen'}
              </Badge>
            )}
          </div>

          {attendanceLoading ? (
            <p className="text-[12px] text-ink-muted">Memeriksa status absensi...</p>
          ) : isClockedIn ? (
            <p className="text-[12px] text-status-done font-medium tabular-nums">
              Sudah absen masuk · {attendance?.inAt ? formatDateTimeWIB(attendance.inAt) : 'Hari ini'}
            </p>
          ) : isClockedOut ? (
            <p className="text-[12px] text-ink-secondary tabular-nums">
              Selesai hari ini · Masuk {attendance?.inAt ? formatDateTimeWIB(attendance.inAt) : '—'} ·
              Pulang {attendance?.outAt ? formatDateTimeWIB(attendance.outAt) : '—'}
            </p>
          ) : (
            <p className="text-[12px] text-status-pending">
              Belum absen masuk hari ini. Ambil selfie dan kunci GPS untuk mencatat kehadiran.
            </p>
          )}
        </div>

        <div className="shrink-0 flex items-center gap-2 w-full sm:w-auto sm:min-w-[180px]">
          {!attendance && !attendanceLoading && (
            <LiquidSubmitButton
              variant="primary"
              disabled={!isOnline || isPreviewMode || busy}
              beforeSubmit={() => {
                setActionError(null);
                setActionMessage(null);
                setCameraMode('in');
                return false;
              }}
              onSubmit={async () => false}
              wrapperClassName="w-full"
            >
              <Camera className="w-4 h-4" strokeWidth={1.75} />
              <span>Absen Masuk</span>
            </LiquidSubmitButton>
          )}

          {isClockedIn && (
            <LiquidSubmitButton
              variant="clear"
              disabled={!isOnline || isPreviewMode || busy}
              beforeSubmit={() => {
                setActionError(null);
                setActionMessage(null);
                setCameraMode('out');
                return false;
              }}
              onSubmit={async () => false}
              wrapperClassName="w-full"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
              <span>Absen Pulang</span>
            </LiquidSubmitButton>
          )}
        </div>
      </div>

      {attendance && (
        <div className="border-t border-border pt-3 space-y-2 text-[12px] text-ink-secondary">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              <span>Masuk:</span>
              <span className="text-ink font-medium break-words">
                {attendance.lat !== null && attendance.lng !== null
                  ? inAddr.address
                  : 'Tanpa GPS'}
              </span>
              {attendance.lat !== null && attendance.lng !== null && (
                <a
                  href={buildGoogleMapsUrl({ lat: attendance.lat, lng: attendance.lng })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center gap-1 shrink-0"
                >
                  <span>Peta</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                </a>
              )}
              {attendance.selfiePath && (
                <GlowButton
                  type="button"
                  isLightSurface
                  outerGlowColor="#9D5CFF"
                  disabled={loadingSelfie}
                  onClick={() => void handleViewSelfie(attendance.selfiePath, 'Selfie Absen Masuk')}
                  className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Selfie</span>
                </GlowButton>
              )}
            </div>

            {attendance.outAt && (
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span>Pulang:</span>
                <span className="text-ink font-medium break-words">
                  {attendance.outLat != null && attendance.outLng != null
                    ? outAddr.address
                    : formatDateTimeWIB(attendance.outAt)}
                </span>
                {attendance.outLat != null && attendance.outLng != null && (
                  <a
                    href={buildGoogleMapsUrl({ lat: attendance.outLat, lng: attendance.outLng })}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center gap-1 shrink-0"
                  >
                    <span>Peta</span>
                    <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                  </a>
                )}
                {attendance.outSelfiePath && (
                  <GlowButton
                    type="button"
                    isLightSurface
                    outerGlowColor="#9D5CFF"
                    disabled={loadingSelfie}
                    onClick={() =>
                      void handleViewSelfie(attendance.outSelfiePath, 'Selfie Absen Pulang')
                    }
                    className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center justify-center cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Selfie</span>
                  </GlowButton>
                )}
              </div>
            )}
          </div>
          {showOsmAttribution && (
            <p className="text-[11px] text-ink-muted">Alamat: {OSM_ATTRIBUTION_TEXT}</p>
          )}
        </div>
      )}

      {isClockedIn && isInstaller && (
        <p className="text-[12px] text-ink-secondary tabular-nums">
          Pelacakan posisi aktif (tiap 2 menit saat aplikasi terbuka)
          {lastLocationSentAt ? ` · Terakhir kirim ${formatDateTimeWIB(lastLocationSentAt)}` : ''}
          {lastLocationError ? ` · Kendala GPS: ${lastLocationError}` : ''}
        </p>
      )}

      {isPreviewMode && (
        <p className="text-[12px] text-ink-muted">
          Mode pratinjau aktif — absen selfie dan penyimpanan bucket attendance memerlukan koneksi Supabase.
        </p>
      )}

      {actionMessage && (
        <SuccessMark label={actionMessage} />
      )}
      {(actionError || attendanceError) && (
        <p className="rounded-[10px] bg-status-cancel-bg border border-status-cancel-border px-3.5 py-2.5 text-[12px] text-status-cancel">
          {actionError || attendanceError}
        </p>
      )}

      <AttendanceSelfieCamera
        open={cameraMode !== null}
        mode={cameraMode === 'out' ? 'out' : 'in'}
        staffName={staffName}
        onSubmit={handleSelfieSubmit}
        onSubmitDone={handleSelfieDone}
        onClose={() => setCameraMode(null)}
      />

      {previewSelfie && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewSelfie.title}
          className="fixed inset-0 z-lightbox bg-deep/75 flex items-center justify-center p-4"
          onClick={() => setPreviewSelfie(null)}
        >
          <div
            className="tactile-card rounded-[18px] max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
              <span className="font-display text-[13px] font-semibold text-ink truncate">
                {previewSelfie.title}
              </span>
              <button
                type="button"
                onClick={() => setPreviewSelfie(null)}
                aria-label="Tutup pratinjau"
                className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-deep flex items-center justify-center">
              <img
                src={previewSelfie.url}
                alt={previewSelfie.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[70dvh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
