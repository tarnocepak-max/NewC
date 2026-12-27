import { useCallback, useEffect, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../../lib/tableBreakpoint';
import { ChevronDown, Image as ImageIcon, MapPin, RefreshCw, X } from 'lucide-react';
import { ROLE_LABELS } from '../../config/navigation';
import { useAuth } from '../../context/AuthContext';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../../lib/date';
import { formatWorkDuration } from '../../lib/geo';
import { fetchAttendanceHistoryForStaff } from '../../lib/leaderOps';
import { getAttendanceSignedUrl } from '../../lib/opsPrompt6';
import { OSM_ATTRIBUTION_TEXT } from '../../lib/reverseGeocode';
import type { AttendanceRecord } from '../../types/app';
import { AttendanceAddressText } from './AttendanceAddressText';
import { AttendanceDetailModal } from './AttendanceDetailModal';
import { GlowButton, CollapsiblePanel } from '../ui';

interface MyAttendanceHistorySectionProps {
  /** Increment to refresh history if already loaded once. */
  refreshSignal?: number;
}

export function MyAttendanceHistorySection({
  refreshSignal = 0,
}: MyAttendanceHistorySectionProps) {
  const { user, isPreviewMode } = useAuth();

  const [isOpen, setIsOpen] = useState(false);
  const [loadedOnce, setLoadedOnce] = useState(false);
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selfieModal, setSelfieModal] = useState<{
    title: string;
    subtitle: string;
    url: string;
  } | null>(null);
  const [selfieLoadingId, setSelfieLoadingId] = useState<string | null>(null);
  const [detailRecord, setDetailRecord] = useState<AttendanceRecord | null>(null);

  const loadHistory = useCallback(async () => {
    if (!user || isPreviewMode) {
      setRecords([]);
      setError(
        isPreviewMode
          ? 'Mode pratinjau: riwayat absensi memerlukan koneksi Supabase.'
          : null,
      );
      setLoadedOnce(true);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const res = await fetchAttendanceHistoryForStaff(user.id, 14);
      setRecords(res.records);
      setError(res.error);
      setLoadedOnce(true);
    } finally {
      setLoading(false);
    }
  }, [isPreviewMode, user]);

  // Reset saat akun pengguna berganti agar tidak menampilkan riwayat akun sebelumnya
  useEffect(() => {
    setLoadedOnce(false);
    setRecords([]);
    setError(null);
    setDetailRecord(null);
    setSelfieModal(null);
  }, [user?.id]);

  // Lazy load: hanya ambil data ketika bagian dibuka pertama kali
  useEffect(() => {
    if (isOpen && !loadedOnce && !loading) {
      void loadHistory();
    }
  }, [isOpen, loadedOnce, loadHistory, loading]);

  // Refresh setelah absen masuk/pulang jika riwayat sudah pernah dimuat
  useEffect(() => {
    if (refreshSignal > 0 && loadedOnce) {
      void loadHistory();
    }
  }, [loadedOnce, loadHistory, refreshSignal]);

  const openSelfie = async (
    path: string | null | undefined,
    key: string,
    title: string,
    subtitle: string,
  ) => {
    if (!path) return;
    setSelfieLoadingId(key);
    const url = await getAttendanceSignedUrl(path);
    setSelfieLoadingId(null);
    if (!url) {
      setError(
        'Foto selfie tidak dapat dimuat. Pastikan bucket `attendance` dan kebijakan RLS baca aktif.',
      );
      return;
    }
    setSelfieModal({ title, subtitle, url });
  };

  return (
    <section className="neu-table-panel neu-mobile-seamless">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="my-attendance-history-panel"
        className="w-full min-h-[48px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-hover transition-colors cursor-pointer"
      >
        <div className="min-w-0">
          <h2 className="font-display text-[13px] font-semibold text-ink">
            Riwayat Absensi Saya (14 Hari Terakhir)
          </h2>
          <p className="text-[12px] text-ink-muted tabular-nums">
            {loadedOnce
              ? `${records.length} baris tercatat`
              : 'Klik untuk melihat riwayat absensi pribadi'}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {loadedOnce && (
            <span className="text-[12px] text-ink-muted tabular-nums">
              {records.length} baris
            </span>
          )}
          <ChevronDown
            data-open={isOpen ? 'true' : 'false'}
            className="accordion-chevron w-4 h-4 text-ink-secondary"
            strokeWidth={1.75}
          />
        </div>
      </button>

      <CollapsiblePanel
        id="my-attendance-history-panel"
        open={isOpen}
        lazyMount
      >
          <div className="border-t border-border">
          <div className="px-4 py-2 bg-secondary/50 border-b border-border flex items-center justify-between gap-2">
            <span className="text-[12px] text-ink-secondary">
              Catatan masuk/pulang beserta bukti selfie & lokasi GPS.
            </span>
            <button
              type="button"
              onClick={() => void loadHistory()}
              disabled={loading}
              className="tactile-control min-h-[36px] px-3 rounded-[8px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              <span>Segarkan</span>
            </button>
          </div>

          {error && (
            <div className="mx-4 mt-3 bg-status-cancel-bg border border-status-cancel-border rounded-[10px] px-3.5 py-2.5 text-[12px] text-status-cancel">
              {error}
            </div>
          )}

          {/* Desktop Table */}
          <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="bg-secondary border-b border-border text-ink-muted">
                  <th className="px-4 py-2 font-medium">Tanggal</th>
                  <th className="px-3 py-2 font-medium">Masuk (WIB)</th>
                  <th className="px-3 py-2 font-medium">Pulang (WIB)</th>
                  <th className="px-3 py-2 font-medium">Alamat Masuk</th>
                  <th className="px-3 py-2 font-medium text-right">Bukti & Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading && records.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-ink-muted">
                      Memuat riwayat absensi...
                    </td>
                  </tr>
                ) : records.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-6 text-center text-ink-muted">
                      Belum ada riwayat absensi tercatat.
                    </td>
                  </tr>
                ) : (
                  records.map((item) => (
                    <tr key={`${item.staffId}-${item.workDate}`} className="table-row-hover">
                      <td className="px-4 py-2 whitespace-nowrap tabular-nums text-ink font-medium">
                        {formatDateWIB(item.workDate)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums text-ink-secondary">
                        {item.inAt ? formatDateTimeWIB(item.inAt) : '—'}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap tabular-nums text-ink-secondary">
                        {item.outAt ? formatDateTimeWIB(item.outAt) : '—'}
                      </td>
                      <td className="px-3 py-2 text-ink-secondary max-w-[240px]">
                        {item.lat !== null && item.lng !== null ? (
                          <AttendanceAddressText
                            lat={item.lat}
                            lng={item.lng}
                            storedAddress={item.inAddress}
                            className="line-clamp-2"
                          />
                        ) : (
                          '—'
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-2">
                          <GlowButton
                            type="button"
                            isLightSurface
                            outerGlowColor="#9D5CFF"
                            onClick={() => setDetailRecord(item)}
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center justify-center cursor-pointer"
                          >
                            <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>Detail</span>
                          </GlowButton>
                          {item.selfiePath && (
                            <GlowButton
                              type="button"
                              isLightSurface
                              outerGlowColor="#9D5CFF"
                              disabled={selfieLoadingId === `hist-in-${item.workDate}`}
                              onClick={() =>
                                void openSelfie(
                                  item.selfiePath,
                                  `hist-in-${item.workDate}`,
                                  'Selfie Absen Masuk',
                                  formatDateWIB(item.workDate),
                                )
                              }
                              className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink text-[12px] font-medium inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                            >
                              <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Masuk</span>
                            </GlowButton>
                          )}
                          {item.outSelfiePath && (
                            <GlowButton
                              type="button"
                              isLightSurface
                              outerGlowColor="#9D5CFF"
                              disabled={selfieLoadingId === `hist-out-${item.workDate}`}
                              onClick={() =>
                                void openSelfie(
                                  item.outSelfiePath,
                                  `hist-out-${item.workDate}`,
                                  'Selfie Absen Pulang',
                                  formatDateWIB(item.workDate),
                                )
                              }
                              className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink text-[12px] font-medium inline-flex items-center justify-center cursor-pointer disabled:opacity-50"
                            >
                              <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Pulang</span>
                            </GlowButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
            {records.length > 0 && (
              <p className="px-4 py-2 border-t border-border text-[11px] text-ink-muted">
                Alamat: {OSM_ATTRIBUTION_TEXT}
              </p>
            )}
          </div>

          {/* Mobile Cards */}
          <div className={`${TABLE_MOBILE_BLOCK} py-2 px-1 neu-card-list`}>
            {loading && records.length === 0 ? (
              <div className="neu-card p-5 text-center text-[12px] text-ink-muted">
                Memuat riwayat absensi...
              </div>
            ) : records.length === 0 ? (
              <div className="neu-card p-5 text-center text-[12px] text-ink-muted">
                Belum ada riwayat absensi tercatat.
              </div>
            ) : (
              records.map((item) => {
                const durationEndMs = item.outAt
                  ? new Date(item.outAt).getTime()
                  : item.workDate === getTodayIsoWIB()
                    ? Date.now()
                    : null;
                const duration =
                  item.inAt && durationEndMs !== null
                    ? formatWorkDuration(item.inAt, durationEndMs)
                    : '—';

                return (
                  <article
                    key={`${item.staffId}-${item.workDate}`}
                    className="neu-card space-y-3"
                  >
                    <div className="neu-card-header">
                      <span className="font-bold text-[13.5px] text-ink tabular-nums">
                        {formatDateWIB(item.workDate)}
                      </span>
                      <span className="neu-inset-badge text-[11.5px] font-semibold text-ink-secondary tabular-nums">
                        {duration}
                      </span>
                    </div>
                    <div className="neu-summary-box neu-summary-box-grid-2 text-[12px] tabular-nums">
                      <div className="neu-summary-cell">
                        <div className="text-[10.5px] text-ink-muted truncate">Masuk</div>
                        <div className="mt-0.5 font-bold text-ink">
                          {item.inAt ? formatDateTimeWIB(item.inAt) : '—'}
                        </div>
                      </div>
                      <div className="neu-summary-cell">
                        <div className="text-[10.5px] text-ink-muted truncate">Pulang</div>
                        <div className="mt-0.5 font-bold text-ink">
                          {item.outAt ? formatDateTimeWIB(item.outAt) : '—'}
                        </div>
                      </div>
                    </div>
                    <GlowButton
                      type="button"
                      isLightSurface
                      outerGlowColor="#9D5CFF"
                      onClick={() => setDetailRecord(item)}
                      className="w-full tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12.5px] font-medium inline-flex items-center justify-center cursor-pointer"
                    >
                      <MapPin className="w-4 h-4" strokeWidth={1.75} />
                      <span>Lihat Detail, Selfie & Peta</span>
                    </GlowButton>
                  </article>
                );
              })
            )}
          </div>
        </div>
      </CollapsiblePanel>

      {/* Lightbox selfie cepat */}
      {selfieModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selfieModal.title}
          className="fixed inset-0 z-lightbox bg-deep/75 flex items-center justify-center p-4"
          onClick={() => setSelfieModal(null)}
        >
          <div
            className="tactile-card rounded-[18px] max-w-md w-full overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="font-display text-[13px] font-semibold text-ink truncate">
                  {selfieModal.title}
                </div>
                <div className="text-[11px] text-ink-muted truncate">{selfieModal.subtitle}</div>
              </div>
              <button
                type="button"
                onClick={() => setSelfieModal(null)}
                aria-label="Tutup foto"
                className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-deep">
              <img
                src={selfieModal.url}
                alt={selfieModal.title}
                referrerPolicy="no-referrer"
                className="w-full max-h-[70dvh] object-contain"
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal Detail Absensi + Peta Leaflet */}
      <AttendanceDetailModal
        open={detailRecord !== null}
        staffName={user?.fullName || user?.email || 'Saya'}
        roleLabel={user ? ROLE_LABELS[user.role] : ''}
        contractorName={null}
        attendance={detailRecord}
        activeLeave={null}
        lastLocation={null}
        onClose={() => setDetailRecord(null)}
      />
    </section>
  );
}
