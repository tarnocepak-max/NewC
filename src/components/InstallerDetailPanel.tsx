import { useEffect, useMemo, useState } from 'react';
import { Copy, ExternalLink, MapPin, MessageCircle, X } from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB } from '../lib/date';
import {
  fetchAttendanceHistoryForStaff,
  fetchLeavesForStaff,
} from '../lib/leaderOps';
import { buildTaskListWhatsAppMessage, buildWhatsAppUrl } from '../lib/whatsapp';
import { copyTextToClipboard } from '../lib/workOrders';
import { StatusText } from './StatusText';
import type {
  AttendanceRecord,
  InstallerProgressRow,
  LeaveRecord,
  WaTemplateItem,
} from '../types/app';

interface InstallerDetailPanelProps {
  row: InstallerProgressRow | null;
  targetDate: string;
  waTemplates: Array<string | WaTemplateItem>;
  onClose: () => void;
}

type DetailTab = 'tasks' | 'attendance' | 'leaves';

export function InstallerDetailPanel({
  row,
  targetDate,
  waTemplates,
  onClose,
}: InstallerDetailPanelProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('tasks');
  const [attendanceHistory, setAttendanceHistory] = useState<AttendanceRecord[]>([]);
  const [leaveHistory, setLeaveHistory] = useState<LeaveRecord[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState<string | null>(null);

  useEffect(() => {
    if (!row) return;
    let active = true;
    setActiveTab('tasks');
    setCopyFeedback(null);
    setLoadingHistory(true);

    void Promise.all([
      fetchAttendanceHistoryForStaff(row.installer.id, 14),
      fetchLeavesForStaff(row.installer.id, 20),
    ]).then(([attRes, leaveRes]) => {
      if (!active) return;
      setAttendanceHistory(attRes.records);
      setLeaveHistory(leaveRes.leaves);
      setLoadingHistory(false);
    });

    return () => {
      active = false;
    };
  }, [row]);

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

  const handleCopyWa = async () => {
    const ok = await copyTextToClipboard(waMessage);
    setCopyFeedback(ok ? 'Pesan daftar tugas disalin.' : 'Gagal menyalin pesan.');
    window.setTimeout(() => setCopyFeedback(null), 2500);
  };

  if (!row) return null;

  const { installer, attendance, activeLeave } = row;
  const displayName = installer.fullName || installer.email || installer.id;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/25" role="dialog" aria-modal="true">
      <div className="w-full max-w-xl bg-white border-l border-border h-full flex flex-col">
        <div className="px-5 py-3.5 border-b border-border flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink truncate">{displayName}</h2>
            <p className="text-[12px] text-ink-muted mt-0.5 truncate">
              {installer.email || 'Email tidak tersedia'}
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{installer.contractorName || '—'}</span>
              <span className="mx-1.5" aria-hidden="true">·</span>
              <span>{installer.active ? 'Aktif' : 'Nonaktif'}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panel detail"
            className="p-1.5 text-ink-secondary hover:text-ink rounded-[6px] cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="px-5 py-3 bg-secondary border-b border-border grid grid-cols-3 gap-3 text-[12px] shrink-0">
          <div>
            <div className="text-ink-muted">Kuota Harian</div>
            <div className="text-[14px] font-semibold text-ink tabular-nums mt-0.5">
              {row.loadToday} / {row.effectiveQuota}
            </div>
            <div className={row.remainingQuota <= 0 ? 'text-status-cancel' : 'text-status-done'}>
              Sisa {Math.max(0, row.remainingQuota)}
            </div>
          </div>

          <div>
            <div className="text-ink-muted">Absensi ({formatDateWIB(targetDate)})</div>
            <div className="text-[13px] font-semibold text-ink mt-0.5">
              {activeLeave
                ? `Cuti (${activeLeave.kind})`
                : attendance?.outAt
                  ? 'Sudah Pulang'
                  : attendance?.inAt
                    ? 'Hadir'
                    : 'Belum Absen'}
            </div>
            <div className="text-ink-muted tabular-nums">
              {attendance?.inAt ? formatDateTimeWIB(attendance.inAt) : '—'}
            </div>
          </div>

          <div>
            <div className="text-ink-muted">Progres WO</div>
            <div className="text-[14px] font-semibold text-ink tabular-nums mt-0.5">
              {row.selesai} / {row.totalWo - row.batal}
            </div>
            <div className="text-ink-muted tabular-nums">
              {row.overdue > 0 ? `${row.overdue} overdue` : `${row.proses} proses`}
            </div>
          </div>
        </div>

        <div className="px-5 py-2.5 border-b border-border flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="h-8 px-3 bg-status-done hover:bg-status-done text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Kirim Daftar Tugas via WhatsApp</span>
            </a>
            <button
              type="button"
              onClick={() => void handleCopyWa()}
              className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Salin Pesan</span>
            </button>
          </div>

          {copyFeedback ? (
            <span className="text-[12px] text-status-done">{copyFeedback}</span>
          ) : !installer.phone ? (
            <span className="text-[11px] text-ink-muted">Nomor HP belum tersimpan (pilih kontak di WA)</span>
          ) : null}
        </div>

        <div className="px-5 border-b border-border flex items-center gap-5 shrink-0">
          {(
            [
              ['tasks', `Tugas (${row.workOrders.length})`],
              ['attendance', 'Riwayat Absensi'],
              ['leaves', 'Cuti'],
            ] as Array<[DetailTab, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id)}
              className={`py-2.5 text-[13px] font-medium border-b-2 whitespace-nowrap cursor-pointer ${
                activeTab === id
                  ? 'border-primary text-primary'
                  : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {activeTab === 'tasks' && (
            row.workOrders.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Belum ada Work Order untuk installer ini pada tanggal {formatDateWIB(targetDate)}.
              </div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-[6px]">
                {row.workOrders.map((wo) => (
                  <div key={wo.id} className="px-3.5 py-2.5 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[12px] tabular-nums font-medium text-ink">
                        {wo.ticketCode}
                      </span>
                      <StatusText status={wo.status} />
                    </div>
                    <div className="text-[13px] font-medium text-ink">
                      {wo.customerName || '—'}
                    </div>
                    <div className="text-[12px] text-ink-muted tabular-nums">
                      {wo.slotTime ? `Slot ${wo.slotTime}` : 'Tanpa slot'}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span>{[wo.address, wo.area].filter(Boolean).join(', ') || '—'}</span>
                    </div>
                  </div>
                ))}
              </div>
            )
          )}

          {activeTab === 'attendance' && (
            loadingHistory ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Memuat riwayat absensi...
              </div>
            ) : attendanceHistory.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Belum ada catatan absensi untuk installer ini.
              </div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-[6px]">
                {attendanceHistory.map((att) => {
                  const hasCoords = att.lat !== null && att.lng !== null;
                  const mapUrl = hasCoords
                    ? `https://www.openstreetmap.org/?mlat=${att.lat}&mlon=${att.lng}#map=16/${att.lat}/${att.lng}`
                    : null;
                  return (
                    <div key={`${att.staffId}-${att.workDate}`} className="px-3.5 py-2.5 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-ink tabular-nums">
                          {formatDateWIB(att.workDate)}
                        </span>
                        <span className="text-ink-secondary">
                          {att.outAt ? 'Masuk & Pulang' : att.inAt ? 'Masuk' : '—'}
                        </span>
                      </div>
                      <div className="text-ink-muted tabular-nums mt-0.5">
                        In: {att.inAt ? formatDateTimeWIB(att.inAt) : '—'}
                        <span className="mx-1.5" aria-hidden="true">·</span>
                        Out: {att.outAt ? formatDateTimeWIB(att.outAt) : '—'}
                      </div>
                      <div className="flex flex-wrap items-center gap-3 mt-1">
                        {mapUrl && (
                          <a
                            href={mapUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-primary hover:underline tabular-nums"
                          >
                            <MapPin className="w-3 h-3" strokeWidth={1.75} />
                            <span>
                              {att.lat!.toFixed(5)}, {att.lng!.toFixed(5)}
                            </span>
                            <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                          </a>
                        )}
                        {att.selfiePath && (
                          <span className="text-ink-muted truncate max-w-[240px]">
                            Selfie: {att.selfiePath}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          )}

          {activeTab === 'leaves' && (
            loadingHistory ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Memuat data cuti...
              </div>
            ) : leaveHistory.length === 0 ? (
              <div className="py-8 text-center text-[13px] text-ink-muted">
                Tidak ada riwayat pengajuan cuti untuk installer ini.
              </div>
            ) : (
              <div className="divide-y divide-border border border-border rounded-[6px]">
                {leaveHistory.map((leave) => (
                  <div key={leave.id} className="px-3.5 py-2.5 text-[12px] space-y-1">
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
            )
          )}
        </div>
      </div>
    </div>
  );
}
