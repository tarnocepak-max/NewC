import { useState } from 'react';
import { Camera, ExternalLink, Image as ImageIcon, LogOut, X } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../../lib/date';
import { buildGoogleMapsUrl, formatCoords } from '../../lib/geo';
import { getAttendanceSignedUrl } from '../../lib/installerOps';
import { WatermarkCameraModal, type WatermarkCameraResult } from './WatermarkCameraModal';

interface AttendanceCardProps {
  onChanged?: () => void;
}

export function AttendanceCard({ onChanged }: AttendanceCardProps = {}) {
  const { user, isPreviewMode } = useAuth();
  const {
    attendance,
    attendanceLoading,
    attendanceError,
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

  const staffName = user?.fullName || user?.email || 'Staf';
  const todayLabel = formatDateWIB(getTodayIsoWIB());
  const isInstaller = user?.role === 'installer';

  const handleSelfieCaptured = async (result: WatermarkCameraResult) => {
    const mode = cameraMode;
    setCameraMode(null);
    if (!mode) return;
    if (!result.fix) {
      setActionError(
        `Koordinat GPS wajib tersedia untuk absen ${mode === 'in' ? 'masuk' : 'pulang'}.`,
      );
      return;
    }

    setBusy(true);
    setActionError(null);
    setActionMessage(null);

    if (mode === 'in') {
      const res = await clockIn(result.blob, result.fix);
      setBusy(false);
      if (!res.ok) {
        setActionError(res.error || 'Gagal menyimpan absen masuk.');
        return;
      }
      setActionMessage('Absen masuk berhasil dicatat dengan selfie & GPS (bucket attendance).');
      onChanged?.();
      return;
    }

    const res = await clockOut(result.blob, result.fix);
    setBusy(false);
    if (!res.ok) {
      setActionError(res.error || 'Gagal menyimpan absen pulang.');
      return;
    }
    setActionMessage('Absen pulang berhasil dicatat dengan selfie & GPS (bucket attendance).');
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
      className="bg-white border border-border rounded-[6px] p-4 space-y-3"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <span>Absensi Saya</span>
            <span className="text-border" aria-hidden="true">
              ·
            </span>
            <span className="font-normal text-ink-secondary tabular-nums">{todayLabel}</span>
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

        <div className="shrink-0 flex items-center gap-2">
          {!attendance && !attendanceLoading && (
            <button
              type="button"
              disabled={busy || !isOnline || isPreviewMode}
              onClick={() => {
                setActionError(null);
                setActionMessage(null);
                setCameraMode('in');
              }}
              className="min-h-[40px] px-3.5 rounded-[6px] bg-primary hover:bg-primary-hover disabled:bg-ink-muted text-white text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <Camera className="w-4 h-4" strokeWidth={1.75} />
              <span>{busy ? 'Menyimpan...' : 'Absen Masuk'}</span>
            </button>
          )}

          {isClockedIn && (
            <button
              type="button"
              disabled={busy || !isOnline || isPreviewMode}
              onClick={() => {
                setActionError(null);
                setActionMessage(null);
                setCameraMode('out');
              }}
              className="min-h-[40px] px-3.5 rounded-[6px] border border-border bg-white hover:bg-hover disabled:opacity-50 text-ink text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
            >
              <LogOut className="w-4 h-4" strokeWidth={1.75} />
              <span>{busy ? 'Menyimpan...' : 'Absen Pulang'}</span>
            </button>
          )}
        </div>
      </div>

      {attendance && (
        <div className="border-t border-border pt-2.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-[12px] text-ink-secondary">
          <div className="inline-flex items-center gap-2 tabular-nums">
            <span>Masuk:</span>
            <span className="text-ink font-medium">
              {attendance.lat !== null && attendance.lng !== null
                ? formatCoords(attendance.lat, attendance.lng)
                : 'Tanpa GPS'}
            </span>
            {attendance.lat !== null && attendance.lng !== null && (
              <a
                href={buildGoogleMapsUrl({ lat: attendance.lat, lng: attendance.lng })}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline inline-flex items-center gap-0.5"
              >
                <span>Peta</span>
                <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
              </a>
            )}
            {attendance.selfiePath && (
              <button
                type="button"
                disabled={loadingSelfie}
                onClick={() => void handleViewSelfie(attendance.selfiePath, 'Selfie Absen Masuk')}
                className="text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Selfie</span>
              </button>
            )}
          </div>

          {attendance.outAt && (
            <div className="inline-flex items-center gap-2 tabular-nums">
              <span>Pulang:</span>
              <span className="text-ink font-medium">
                {attendance.outLat != null && attendance.outLng != null
                  ? formatCoords(attendance.outLat, attendance.outLng)
                  : formatDateTimeWIB(attendance.outAt)}
              </span>
              {attendance.outLat != null && attendance.outLng != null && (
                <a
                  href={buildGoogleMapsUrl({ lat: attendance.outLat, lng: attendance.outLng })}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline inline-flex items-center gap-0.5"
                >
                  <span>Peta</span>
                  <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                </a>
              )}
              {attendance.outSelfiePath && (
                <button
                  type="button"
                  disabled={loadingSelfie}
                  onClick={() =>
                    void handleViewSelfie(attendance.outSelfiePath, 'Selfie Absen Pulang')
                  }
                  className="text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Selfie</span>
                </button>
              )}
            </div>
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

      {actionMessage && <p className="text-[12px] text-status-done">{actionMessage}</p>}
      {(actionError || attendanceError) && (
        <p className="text-[12px] text-status-cancel">{actionError || attendanceError}</p>
      )}

      <WatermarkCameraModal
        open={cameraMode !== null}
        title={cameraMode === 'out' ? 'Selfie Absen Pulang' : 'Selfie Absen Masuk'}
        headerPrefix="ABSEN"
        woNumber={cameraMode === 'out' ? 'PULANG' : 'MASUK'}
        installerName={staffName}
        initialFacingMode="user"
        requireGps
        onCapture={(res) => void handleSelfieCaptured(res)}
        onClose={() => setCameraMode(null)}
      />

      {previewSelfie && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={previewSelfie.title}
          className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4"
          onClick={() => setPreviewSelfie(null)}
        >
          <div
            className="bg-white border border-border rounded-[6px] max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between">
              <span className="text-[13px] font-semibold text-ink">{previewSelfie.title}</span>
              <button
                type="button"
                onClick={() => setPreviewSelfie(null)}
                aria-label="Tutup pratinjau"
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-ink flex items-center justify-center">
              <img
                src={previewSelfie.url}
                alt={previewSelfie.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[70vh] object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
