import { useEffect, useMemo, useState } from 'react';
import {
  Copy,
  ExternalLink,
  Image as ImageIcon,
  MapPin,
  MessageCircle,
  X,
} from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildGoogleMapsUrl,
  formatAccuracy,
  formatWorkDuration,
} from '../lib/geo';
import {
  getAttendanceSignedUrl,
  isRevisionWorkOrder,
} from '../lib/installerOps';
import {
  fetchAttendanceHistoryForStaff,
  fetchLeavesForStaff,
} from '../lib/leaderOps';
import { buildTaskListWhatsAppMessage, buildWhatsAppUrl } from '../lib/whatsapp';
import { copyTextToClipboard } from '../lib/workOrders';
import { AttendanceAddressText } from './attendance/AttendanceAddressText';
import { AttendanceDetailModal } from './attendance/AttendanceDetailModal';
import { StatusText } from './StatusText';
import { SlidingTabs } from './ui';
import { useDelayedUnmountValue } from '../hooks/usePresenceTransition';
import type {
  AttendanceRecord,
  InstallerLastLocation,
  InstallerProgressRow,
  LeaveRecord,
  WaTemplateItem,
} from '../types/app';

interface InstallerDetailPanelProps {
  row: InstallerProgressRow | null;
  targetDate: string;
  dateFrom?: string;
  waTemplates: Array<string | WaTemplateItem>;
  lastLocation?: InstallerLastLocation | null;
  isOnline?: boolean;
  presenceOnline?: boolean;
  locationOnline?: boolean;
  attendanceInRange?: AttendanceRecord[];
  onClose: () => void;
}

type DetailTab = 'tasks' | 'attendance' | 'leaves';

export function InstallerDetailPanel({
  row,
  targetDate,
  dateFrom,
  waTemplates,
  lastLocation = null,
  isOnline = false,
  presenceOnline = false,
  locationOnline = false,
  attendanceInRange,
  onClose,
}: InstallerDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('tasks');
  const [attendanceHistory, setAttendanceHistory] = useState<AttendanceRecord[]>([]);
  const [leaveHistory, setLeaveHistory] = useState<LeaveRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);
  const [selfieLoadingKey, setSelfieLoadingKey] = useState<string | null>(null);
  const [selfieError, setSelfieError] = useState<string | null>(null);
  const [selfieModal, setSelfieModal] = useState<{
    title: string;
    subtitle: string;
    url: string;
  } | null>(null);
  const [detailAttendance, setDetailAttendance] = useState<AttendanceRecord | null>(null);

  const rowInstallerId = row?.installer.id ?? null;

  useEffect(() => {
    if (!rowInstallerId) return;
    let active = true;
    setActiveTab('tasks');
    setCopyFeedback(null);
    setSelfieError(null);
    setSelfieModal(null);
    setDetailAttendance(null);
    setLoadingHistory(true);

    void Promise.all([
      fetchAttendanceHistoryForStaff(rowInstallerId, 30),
      fetchLeavesForStaff(rowInstallerId, 20),
    ]).then(([attRes, leaveRes]) => {
      if (!active) return;
      setAttendanceHistory(attRes.records);
      setLeaveHistory(leaveRes.leaves);
      setLoadingHistory(false);
    });

    return () => {
      active = false;
    };
  }, [rowInstallerId]);

  useEffect(() => {
    if (!row) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (detailAttendance) setDetailAttendance(null);
        else if (selfieModal) setSelfieModal(null);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [detailAttendance, onClose, row, selfieModal]);

  const waMessage = useMemo(() => {
    if (!row) return '';
    return buildTaskListWhatsAppMessage({
      installer: row.installer,
      workOrders: row.workOrders,
      targetDate,
      templates: waTemplates,
    });
  }, [row, targetDate, waTemplates]);

  const waUrl = useMemo(() => {
    if (!row) return '';
    return buildWhatsAppUrl(row.installer.phone, waMessage);
  }, [row, waMessage]);

  const mergedAttendance = useMemo(() => {
    const byDate = new Map<string, AttendanceRecord>();
    for (const rec of attendanceInRange ?? []) {
      byDate.set(rec.workDate, rec);
    }
    for (const rec of attendanceHistory) {
      if (!byDate.has(rec.workDate)) byDate.set(rec.workDate, rec);
    }
    return Array.from(byDate.values()).sort((a, b) => b.workDate.localeCompare(a.workDate));
  }, [attendanceHistory, attendanceInRange]);

  const handleCopyWa = async () => {
    const ok = await copyTextToClipboard(waMessage);
    setCopyFeedback(ok ? 'Pesan daftar tugas disalin.' : 'Gagal menyalin pesan.');
    window.setTimeout(() => setCopyFeedback(null), 2500);
  };

  const handleOpenSelfie = async (
    path: string | null | undefined,
    key: string,
    title: string,
    subtitle: string,
  ) => {
    if (!path) return;
    setSelfieLoadingKey(key);
    setSelfieError(null);
    const url = await getAttendanceSignedUrl(path);
    setSelfieLoadingKey(null);
    if (!url) {
      setSelfieError(
        'Foto selfie tidak dapat dimuat. Pastikan bucket attendance dan kebijakan baca aktif.',
      );
      return;
    }
    setSelfieModal({ title, subtitle, url });
  };

  const drawer = useDelayedUnmountValue(row, 200);
  const displayRow = drawer.renderedValue;
  if (!displayRow) return null;

  const { installer, attendance, activeLeave } = displayRow;
  const displayName = installer.fullName || installer.email || installer.id;
  const todayIso = getTodayIsoWIB();
  const isRange = Boolean(dateFrom && dateFrom !== targetDate);
  const revisionCount = displayRow.workOrders.filter((wo) => isRevisionWorkOrder(wo)).length;
  const onlineSignals = [
    presenceOnline ? 'Presence' : null,
    locationOnline ? 'GPS ≤5m' : null,
  ].filter(Boolean);

  return (
    <div
      data-state={drawer.dataState}
      className={`overlay-backdrop fixed inset-0 z-drawer flex justify-end bg-deep/35 ${
        drawer.isExiting ? 'pointer-events-none' : ''
      }`}
      role="dialog"
      aria-modal="true"
      aria-label={`Detail Installer ${displayName}`}
      onClick={onClose}
    >
      <div
        data-state={drawer.dataState}
        className="drawer-panel-right w-full max-w-xl bg-surface border-l border-border h-full flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-border flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-semibold text-ink truncate">
              {displayName}
            </h2>
            <p className="text-[12px] text-ink-muted mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
              <span className="truncate">{installer.email || 'Email tidak tersedia'}</span>
              <span aria-hidden="true">·</span>
              <span>{installer.contractorName || '—'}</span>
              <span aria-hidden="true">·</span>
              <span className={installer.active ? 'text-status-done font-medium' : 'text-ink-muted'}>
                {installer.active ? 'Aktif' : 'Nonaktif'}
              </span>
              {(presenceOnline || locationOnline || isOnline) && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-status-done font-medium">
                    Online{onlineSignals.length > 0 ? ` (${onlineSignals.join(' + ')})` : ''}
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail"
            className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        {/* Summary strip */}
        <div className="px-5 py-3 bg-secondary border-b border-border grid grid-cols-3 gap-3 text-[12px] shrink-0">
          <div>
            <div className="text-ink-muted">Kuota ({formatDateWIB(targetDate)})</div>
            <div className="text-[14px] font-semibold text-ink tabular-nums mt-0.5">
              {displayRow.loadToday} / {displayRow.effectiveQuota}
            </div>
            <div className={displayRow.remainingQuota <= 0 ? 'text-status-cancel' : 'text-status-done'}>
              Sisa {Math.max(0, displayRow.remainingQuota)}
            </div>
          </div>

          <div>
            <div className="text-ink-muted">Absensi ({formatDateWIB(targetDate)})</div>
            <div className="text-[13px] font-semibold text-ink mt-0.5">
              {attendance?.outAt
                ? 'Sudah Pulang'
                : attendance?.inAt
                  ? 'Hadir'
                  : activeLeave
                    ? `Cuti (${activeLeave.kind})`
                    : 'Belum Absen'}
            </div>
            <div className="text-ink-muted tabular-nums">
              {attendance?.inAt ? formatDateTimeWIB(attendance.inAt) : '—'}
            </div>
          </div>

          <div>
            <div className="text-ink-muted">
              Progres WO{isRange ? ` (${formatDateWIB(dateFrom!)}–)` : ''}
            </div>
            <div className="text-[14px] font-semibold text-ink tabular-nums mt-0.5">
              {displayRow.selesai} / {Math.max(0, displayRow.totalWo - displayRow.batal)}
            </div>
            <div className="text-ink-muted tabular-nums">
              {[
                revisionCount > 0 ? `${revisionCount} revisi` : null,
                displayRow.overdue > 0 ? `${displayRow.overdue} overdue` : null,
                revisionCount === 0 && displayRow.overdue === 0 ? `${displayRow.proses} proses` : null,
              ]
                .filter(Boolean)
                .join(' · ')}
            </div>
          </div>
        </div>

        {/* Last GPS Location */}
        {lastLocation && (
          <div className="px-5 py-2 border-b border-border flex flex-wrap items-center justify-between gap-2 text-[12px] shrink-0">
            <div className="text-ink-secondary min-w-0">
              <span className="font-medium text-ink">Lokasi GPS Terakhir</span>
              <span className="mx-1.5 text-ink-muted" aria-hidden="true">·</span>
              <span className="tabular-nums">{formatDateTimeWIB(lastLocation.recordedAt)}</span>
              {lastLocation.accuracyM !== null && (
                <>
                  <span className="mx-1.5 text-ink-muted" aria-hidden="true">·</span>
                  <span className="tabular-nums text-ink-muted">
                    {formatAccuracy(lastLocation.accuracyM)}
                  </span>
                </>
              )}
            </div>
            <a
              href={buildGoogleMapsUrl({ lat: lastLocation.lat, lng: lastLocation.lng })}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-primary hover:underline font-medium tabular-nums shrink-0"
            >
              <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Buka Maps</span>
              <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
            </a>
          </div>
        )}

        {/* Quick WhatsApp Actions */}
        <div className="px-5 py-2.5 border-b border-border flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[44px] px-3.5 bg-status-done text-surface rounded-[10px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kirim Tugas via WA</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyWa()}
              className="tactile-control min-h-[44px] px-3.5 rounded-[10px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Salin Pesan</span>
            </button>
          </div>

          {copyFeedback ? (
            <span className="text-[12px] text-status-done font-medium">{copyFeedback}</span>
          ) : !installer.phone ? (
            <span className="text-[11px] text-ink-muted">
              Nomor HP belum tersimpan (pilih kontak di WA)
            </span>
          ) : null}
        </div>

        {/* Tabs */}
        <div className="px-5 border-b border-border shrink-0">
          <SlidingTabs<DetailTab>
            ariaLabel="Detail installer"
            variant="underline"
            size="sm"
            value={activeTab}
            onChange={setActiveTab}
            items={[
              { id: 'tasks', label: `Tugas (${displayRow.workOrders.length})` },
              { id: 'attendance', label: `Riwayat Absensi (${mergedAttendance.length})` },
              { id: 'leaves', label: `Cuti (${leaveHistory.length})` },
            ]}
          />
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {selfieError && (
            <div className="px-3.5 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[10px] text-[12px] text-status-cancel">
              {selfieError}
            </div>
          )}

          {activeTab === 'tasks' &&
            (displayRow.workOrders.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Belum ada Work Order untuk installer ini pada rentang yang dipilih.
              </div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-[14px] overflow-hidden">
                {displayRow.workOrders.map((wo) => {
                  const isRev = isRevisionWorkOrder(wo);
                  return (
                    <div key={wo.id} className="px-3.5 py-2.5 space-y-1 bg-surface">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="font-code text-[12px] tabular-nums font-medium text-primary truncate">
                            {wo.ticketCode}
                          </span>
                          {isRev && (
                            <span className="text-[11px] font-semibold text-status-cancel whitespace-nowrap">
                              · Revisi
                            </span>
                          )}
                        </div>
                        <StatusText status={wo.status} />
                      </div>
                      <div className="text-[13px] font-medium text-ink">
                        {wo.customerName || '—'}
                      </div>
                      <div className="text-[12px] text-ink-muted tabular-nums">
                        {formatDateWIB(wo.scheduledAt)}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{wo.slotTime ? `Slot ${wo.slotTime}` : 'Tanpa slot'}</span>
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        <span>{[wo.address, wo.area].filter(Boolean).join(', ') || '—'}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {activeTab === 'attendance' &&
            (loadingHistory && mergedAttendance.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Memuat riwayat absensi...
              </div>
            ) : mergedAttendance.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Belum ada catatan absensi untuk installer ini.
              </div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-[14px] overflow-hidden">
                {mergedAttendance.map((att) => {
                  const hasCoords = att.lat !== null && att.lng !== null;
                  const mapUrl = hasCoords
                    ? buildGoogleMapsUrl({ lat: att.lat, lng: att.lng })
                    : null;
                  const durationEndMs = att.outAt
                    ? new Date(att.outAt).getTime()
                    : att.workDate === todayIso
                      ? Date.now()
                      : null;
                  const durationLabel =
                    att.inAt && durationEndMs !== null
                      ? formatWorkDuration(att.inAt, durationEndMs)
                      : '—';

                  return (
                    <div
                      key={`${att.staffId}-${att.workDate}`}
                      className="px-3.5 py-3 text-[12px] bg-surface space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink tabular-nums">
                          {formatDateWIB(att.workDate)}
                        </span>
                        <span className="text-ink-secondary tabular-nums">
                          {att.outAt
                            ? `Masuk & Pulang · ${durationLabel}`
                            : att.inAt
                              ? `Hadir${durationLabel !== '—' ? ` · ${durationLabel}` : ''}`
                              : '—'}
                        </span>
                      </div>
                      <div className="text-ink-muted tabular-nums">
                        In: {att.inAt ? formatDateTimeWIB(att.inAt) : '—'}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        Out: {att.outAt ? formatDateTimeWIB(att.outAt) : '—'}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() => setDetailAttendance(att)}
                          className="tactile-control min-h-[44px] px-3 rounded-[10px] text-ink text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <MapPin className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
                          <span>Detail & Peta</span>
                        </button>
                        {att.selfiePath && (
                          <button
                            type="button"
                            disabled={selfieLoadingKey === `${att.workDate}-in`}
                            onClick={() =>
                              void handleOpenSelfie(
                                att.selfiePath,
                                `${att.workDate}-in`,
                                `Selfie Masuk · ${displayName}`,
                                `${formatDateWIB(att.workDate)} · ${att.inAt ? formatDateTimeWIB(att.inAt) : '—'}`,
                              )
                            }
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>
                              {selfieLoadingKey === `${att.workDate}-in`
                                ? 'Memuat...'
                                : 'Selfie Masuk'}
                            </span>
                          </button>
                        )}
                        {att.outSelfiePath && (
                          <button
                            type="button"
                            disabled={selfieLoadingKey === `${att.workDate}-out`}
                            onClick={() =>
                              void handleOpenSelfie(
                                att.outSelfiePath,
                                `${att.workDate}-out`,
                                `Selfie Pulang · ${displayName}`,
                                `${formatDateWIB(att.workDate)} · ${att.outAt ? formatDateTimeWIB(att.outAt) : '—'}`,
                              )
                            }
                            className="tactile-control min-h-[44px] px-3 rounded-[10px] text-primary text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <ImageIcon className="w-3.5 h-3.5" strokeWidth={1.75} />
                            <span>
                              {selfieLoadingKey === `${att.workDate}-out`
                                ? 'Memuat...'
                                : 'Selfie Pulang'}
                            </span>
                          </button>
                        )}
                        {mapUrl && (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[44px] inline-flex items-center gap-1 text-ink-secondary hover:text-primary hover:underline tabular-nums px-2"
                          >
                            <MapPin className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                            <AttendanceAddressText
                              lat={att.lat}
                              lng={att.lng}
                              storedAddress={att.inAddress}
                              className="max-w-[240px] truncate"
                            />
                            <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={1.75} />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}

          {activeTab === 'leaves' &&
            (loadingHistory ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Memuat data cuti...
              </div>
            ) : leaveHistory.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Tidak ada riwayat pengajuan cuti untuk installer ini.
              </div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-[14px] overflow-hidden">
                {leaveHistory.map((leave) => (
                  <div
                    key={leave.id}
                    className="px-3.5 py-2.5 text-[12px] bg-surface space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-ink">{leave.kind}</span>
                      <StatusText status={leave.status} />
                    </div>
                    <div className="text-ink-secondary tabular-nums">
                      {formatDateWIB(leave.dateFrom)} — {formatDateWIB(leave.dateTo)}
                    </div>
                    {leave.note && <div className="text-ink-muted">{leave.note}</div>}
                  </div>
                ))}
              </div>
            ))}
        </div>
      </div>

      {/* Selfie Lightbox */}
      {selfieModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selfieModal.title}
          className="fixed inset-0 z-lightbox bg-deep/80 flex items-center justify-center p-4"
          onClick={(e) => {
            e.stopPropagation();
            setSelfieModal(null);
          }}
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
                <div className="text-[11px] text-ink-muted truncate tabular-nums">
                  {selfieModal.subtitle}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelfieModal(null)}
                aria-label="Tutup foto selfie"
                className="min-w-[44px] min-h-[44px] rounded-[10px] hover:bg-hover flex items-center justify-center text-ink-secondary hover:text-ink cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-deep flex items-center justify-center min-h-[240px]">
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
        open={detailAttendance !== null}
        staffName={displayName}
        roleLabel="Installer"
        contractorName={installer.contractorName}
        attendance={detailAttendance}
        activeLeave={activeLeave}
        lastLocation={lastLocation}
        onClose={() => setDetailAttendance(null)}
      />
    </div>
  );
}
