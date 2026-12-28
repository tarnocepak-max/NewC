import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, HardHat, Loader2, Search, X, XCircle } from 'lucide-react';
import { extractIsoDateWIB, formatDateWIB } from '../lib/date';
import { LiquidSubmitButton } from './ui';
import {
  assignWorkOrderRpc,
  buildInstallerLoadKey,
  findApprovedLeaveForDate,
  getEffectiveQuota,
  isInstallerMatchingContractor,
  isOrderMatchingInstaller,
  isWoAssignableStatus,
} from '../lib/leaderOps';
import { exportAssignResults } from '../lib/assignExcel';
import { sendWoEmailNotification } from '../lib/notifyClient';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type {
  AssignMode,
  AssignResultRow,
  InstallerDirectoryItem,
  LeaveRecord,
  UserProfile,
  WorkOrderRow,
} from '../types/app';

interface AssignConfirmModalProps {
  open: boolean;
  mode: AssignMode;
  orders: WorkOrderRow[];
  installers: InstallerDirectoryItem[];
  baseLoadMap: Map<string, number>;
  leaves: LeaveRecord[];
  defaultQuota: number;
  user: UserProfile | null;
  onClose: () => void;
  onExecuted: () => void;
}

export function AssignConfirmModal({
  open,
  mode,
  orders,
  installers,
  baseLoadMap,
  leaves,
  defaultQuota,
  user,
  onClose,
  onExecuted,
}: AssignConfirmModalProps) {
  const [selectedInstallerId, setSelectedInstallerId] = useState('');
  const [installerSearch, setInstallerSearch] = useState('');
  const [leaveConfirmed, setLeaveConfirmed] = useState(false);
  const [quotaOverrideConfirmed, setQuotaOverrideConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [morphBusy, setMorphBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<AssignResultRow[] | null>(null);
  const [viewportStyle, setViewportStyle] = useState<{ top: number; height: number } | null>(null);
  const pendingResultsRef = useRef<AssignResultRow[] | null>(null);

  const { accessToken } = useAuth();
  const { settings } = useSettings();
  const isSuperadmin = user?.role === 'superadmin';

  useEffect(() => {
    if (!open) {
      setInstallerSearch('');
      return;
    }
    setInstallerSearch('');
    setSelectedInstallerId('');
    setLeaveConfirmed(false);
    setQuotaOverrideConfirmed(false);
    setRunning(false);
    setMorphBusy(false);
    setProgress(null);
    setResults(null);
    pendingResultsRef.current = null;
  }, [open, orders]);

  // Sinkronkan tinggi overlay dengan visualViewport di HP agar modal tidak tertutup keyboard virtual.
  useEffect(() => {
    if (!open || typeof window === 'undefined') {
      setViewportStyle(null);
      return;
    }
    const vv = window.visualViewport;
    if (!vv) {
      setViewportStyle(null);
      return;
    }

    const syncViewport = () => {
      if (window.innerWidth >= 640) {
        setViewportStyle(null);
        return;
      }
      setViewportStyle({
        top: Math.max(0, Math.round(vv.offsetTop)),
        height: Math.max(240, Math.round(vv.height)),
      });
    };

    syncViewport();
    vv.addEventListener('resize', syncViewport);
    vv.addEventListener('scroll', syncViewport);
    window.addEventListener('resize', syncViewport);
    return () => {
      vv.removeEventListener('resize', syncViewport);
      vv.removeEventListener('scroll', syncViewport);
      window.removeEventListener('resize', syncViewport);
    };
  }, [open]);

  // Daftar kontraktor unik dari WO yang dipilih
  const selectedContractors = useMemo(() => {
    const set = new Set<string>();
    for (const wo of orders) {
      if (wo.contractor.trim()) set.add(wo.contractor.trim());
    }
    return Array.from(set);
  }, [orders]);

  const primaryDate = useMemo(() => {
    const dates = Array.from(
      new Set(orders.map((wo) => extractIsoDateWIB(wo.scheduledAt)).filter(Boolean)),
    );
    return dates.length === 1 ? dates[0] : dates[0] ?? '';
  }, [orders]);

  // Kelompok installer yang aktif & cocok dengan kontraktor WO terpilih (bila 1 kontraktor)
  const candidateInstallers = useMemo(() => {
    return installers
      .filter((inst) => inst.active)
      .filter((inst) => {
        if (selectedContractors.length === 0) return true;
        return selectedContractors.every((c) => isInstallerMatchingContractor(inst, c));
      })
      .map((inst) => {
        const effQuota = getEffectiveQuota(inst, defaultQuota);
        const load = primaryDate
          ? baseLoadMap.get(buildInstallerLoadKey(inst.id, primaryDate)) ?? 0
          : 0;
        const remaining = effQuota - load;
        const leave = primaryDate
          ? findApprovedLeaveForDate(inst.id, primaryDate, leaves)
          : null;
        return {
          installer: inst,
          effectiveQuota: effQuota,
          load,
          remaining,
          leave,
        };
      })
      .sort((a, b) => {
        if (Boolean(a.leave) !== Boolean(b.leave)) return a.leave ? 1 : -1;
        return b.remaining - a.remaining;
      });
  }, [baseLoadMap, defaultQuota, installers, leaves, primaryDate, selectedContractors]);

  const filteredInstallers = useMemo(() => {
    const query = installerSearch.trim().toLowerCase();
    if (!query) return candidateInstallers;
    return candidateInstallers.filter(({ installer }) => {
      const name = (installer.fullName || '').toLowerCase();
      const email = (installer.email || '').toLowerCase();
      return name.includes(query) || email.includes(query);
    });
  }, [candidateInstallers, installerSearch]);

  const selectedInstaller = useMemo(
    () => installers.find((i) => i.id === selectedInstallerId) ?? null,
    [installers, selectedInstallerId],
  );

  // Pratinjau per WO setelah memilih installer tujuan
  const previewRows = useMemo(() => {
    if (!selectedInstaller) return [];
    const effQuota = getEffectiveQuota(selectedInstaller, defaultQuota);
    const pendingByDate = new Map<string, number>();

    return orders.map((order) => {
      const dateIso = extractIsoDateWIB(order.scheduledAt);
      const loadKey = dateIso ? buildInstallerLoadKey(selectedInstaller.id, dateIso) : '';
      const currentLoad = loadKey ? baseLoadMap.get(loadKey) ?? 0 : 0;
      const leave = dateIso
        ? findApprovedLeaveForDate(selectedInstaller.id, dateIso, leaves)
        : null;

      if (!isWoAssignableStatus(order.status)) {
        return {
          order,
          dateIso,
          currentLoad,
          projectedLoad: currentLoad,
          effectiveQuota: effQuota,
          leave,
          status: 'blocked' as const,
          reason: `Status "${order.status}" tidak dapat diubah.`,
        };
      }

      const orderContractorKey = order.contractorId?.trim() || order.contractor.trim();
      if (orderContractorKey && !isInstallerMatchingContractor(selectedInstaller, orderContractorKey)) {
        return {
          order,
          dateIso,
          currentLoad,
          projectedLoad: currentLoad,
          effectiveQuota: effQuota,
          leave,
          status: 'blocked' as const,
          reason: `Kontraktor berbeda (${order.contractor || order.contractorId || '—'}).`,
        };
      }

      if (isOrderMatchingInstaller(order, selectedInstaller)) {
        return {
          order,
          dateIso,
          currentLoad,
          projectedLoad: currentLoad,
          effectiveQuota: effQuota,
          leave,
          status: 'blocked' as const,
          reason: 'WO sudah berada pada installer ini.',
        };
      }

      const delta = dateIso ? pendingByDate.get(dateIso) ?? 0 : 0;
      const projectedLoad = currentLoad + delta + 1;
      const exceedsQuota = projectedLoad > effQuota;

      if (exceedsQuota && !isSuperadmin) {
        return {
          order,
          dateIso,
          currentLoad,
          projectedLoad,
          effectiveQuota: effQuota,
          leave,
          status: 'blocked' as const,
          reason: `Kuota harian installer penuh (${projectedLoad}/${effQuota}).`,
        };
      }

      if (dateIso) pendingByDate.set(dateIso, delta + 1);

      if (leave) {
        return {
          order,
          dateIso,
          currentLoad,
          projectedLoad,
          effectiveQuota: effQuota,
          leave,
          status: 'leave_warning' as const,
          reason: `Sedang cuti (${leave.kind}, ${leave.dateFrom} s.d. ${leave.dateTo})${
            exceedsQuota && isSuperadmin ? ' · Melebihi kuota (override superadmin)' : ''
          }`,
        };
      }

      if (exceedsQuota && isSuperadmin) {
        return {
          order,
          dateIso,
          currentLoad,
          projectedLoad,
          effectiveQuota: effQuota,
          leave: null,
          status: 'quota_override' as const,
          reason: `Melebihi kuota (${projectedLoad}/${effQuota}). Superadmin dapat melewati.`,
        };
      }

      return {
        order,
        dateIso,
        currentLoad,
        projectedLoad,
        effectiveQuota: effQuota,
        leave: null,
        status: 'ready' as const,
        reason: mode === 'reassign' ? 'Siap di-reassign.' : 'Siap di-assign.',
      };
    });
  }, [baseLoadMap, defaultQuota, isSuperadmin, leaves, mode, orders, selectedInstaller]);

  const executableRows = previewRows.filter((r) => r.status !== 'blocked');
  const hasLeaveWarning = executableRows.some((r) => r.status === 'leave_warning');
  const hasQuotaOverride = executableRows.some(
    (r) => r.status === 'quota_override' || (r.projectedLoad > r.effectiveQuota && isSuperadmin),
  );

  const canSubmit =
    Boolean(selectedInstaller) &&
    executableRows.length > 0 &&
    (!hasLeaveWarning || leaveConfirmed) &&
    (!hasQuotaOverride || quotaOverrideConfirmed) &&
    !running;

  const handleExecute = async (): Promise<boolean> => {
    if (!selectedInstaller || !canSubmit) return false;
    setRunning(true);
    setProgress({ done: 0, total: executableRows.length });
    pendingResultsRef.current = null;

    const out: AssignResultRow[] = [];
    for (let i = 0; i < executableRows.length; i += 1) {
      const item = executableRows[i];
      const res = await assignWorkOrderRpc(item.order.id, selectedInstaller.id);
      if (res.ok && settings.emailNotify.enabled && settings.emailNotify.onAssign) {
        void sendWoEmailNotification(accessToken, {
          event: 'assign',
          woId: item.order.id,
          woNumber: item.order.ticketCode,
          recipientUserId: selectedInstaller.id,
          recipientEmail: selectedInstaller.email || undefined,
          recipientName: selectedInstaller.fullName || undefined,
          customerName: item.order.customerName,
          contractor: item.order.contractor,
          area: item.order.area,
          appointmentDate: item.dateIso,
          note: mode === 'reassign' ? 'Work Order dipindahkan (reassign) kepada Anda.' : undefined,
        });
      }
      out.push({
        woId: item.order.id,
        woNumber: item.order.ticketCode,
        installerId: selectedInstaller.id,
        installerName: selectedInstaller.fullName || selectedInstaller.email || selectedInstaller.id,
        installerEmail: selectedInstaller.email,
        previousInstaller: item.order.installer || '-',
        appointmentDate: item.dateIso,
        ok: res.ok,
        error: res.error,
      });
      setProgress({ done: i + 1, total: executableRows.length });
    }

    pendingResultsRef.current = out;
    setRunning(false);
    return out.length > 0 && out.every((r) => r.ok);
  };

  const handleExecuteDone = () => {
    if (pendingResultsRef.current) {
      setResults(pendingResultsRef.current);
      pendingResultsRef.current = null;
    }
    onExecuted();
  };

  if (!open) return null;

  const successCount = results?.filter((r) => r.ok).length ?? 0;
  const failCount = results?.filter((r) => !r.ok).length ?? 0;

  return (
    <div
      className="fixed inset-x-0 top-0 z-modal flex items-start sm:items-center justify-center bg-black/35 p-3 sm:p-4 overflow-y-auto h-[100dvh] sm:h-auto sm:bottom-0"
      style={viewportStyle ? { top: `${viewportStyle.top}px`, height: `${viewportStyle.height}px` } : undefined}
      role="dialog"
      aria-modal="true"
      aria-labelledby="assign-modal-title"
    >
      <div className="w-full max-w-3xl max-h-full sm:max-h-[90dvh] flex flex-col bg-white border border-border rounded-[8px] overflow-hidden">
        <div className="px-5 py-3.5 border-b border-border flex items-center justify-between gap-3 shrink-0">
          <div>
            <h2 id="assign-modal-title" className="text-[15px] font-semibold text-ink">
              {mode === 'reassign' ? 'Reassign Work Order' : 'Assign Work Order'} ({orders.length} WO)
            </h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              {selectedContractors.length > 0 ? selectedContractors.join(', ') : 'Semua kontraktor'}
              {primaryDate ? ` · Jadwal ${formatDateWIB(primaryDate)}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={running || morphBusy}
            aria-label="Tutup dialog"
            className="p-1.5 text-ink-secondary hover:text-ink rounded-[6px] disabled:opacity-50 cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {results ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-border">
                <div className="text-[13px] text-ink tabular-nums">
                  <span className="font-semibold text-status-done">{successCount} berhasil</span>
                  <span className="mx-2 text-border" aria-hidden="true">
                    ·
                  </span>
                  <span className={failCount > 0 ? 'font-semibold text-status-cancel' : 'text-ink-muted'}>
                    {failCount} gagal
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => exportAssignResults(results, mode)}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Unduh Hasil Excel</span>
                </button>
              </div>

              <div className="neu-modal-table-wrap">
                <table className="w-full text-left border-collapse text-[12px]">
                  <thead className="text-ink-secondary">
                    <tr>
                      <th className="py-2 px-3 font-medium">WO Number</th>
                      <th className="py-2 px-3 font-medium">Tanggal</th>
                      {mode === 'reassign' && (
                        <th className="py-2 px-3 font-medium">Installer Lama</th>
                      )}
                      <th className="py-2 px-3 font-medium">Installer Tujuan</th>
                      <th className="py-2 px-3 font-medium">Hasil</th>
                      <th className="py-2 px-3 font-medium">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {results.map((r) => (
                      <tr key={r.woId}>
                        <td className="py-2 px-3 font-mono tabular-nums text-ink">
                          {r.woNumber}
                        </td>
                        <td className="py-2 px-3 tabular-nums text-ink-secondary">
                          {r.appointmentDate ? formatDateWIB(r.appointmentDate) : '—'}
                        </td>
                        {mode === 'reassign' && (
                          <td className="py-2 px-3 text-ink-secondary">{r.previousInstaller}</td>
                        )}
                        <td className="py-2 px-3 text-ink">{r.installerName}</td>
                        <td className="py-2 px-3 whitespace-nowrap">
                          {r.ok ? (
                            <span className="inline-flex items-center gap-1 text-status-done font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              Berhasil
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-status-cancel font-medium">
                              <XCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                              Gagal
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3 text-ink-secondary">
                          {r.error || (mode === 'reassign' ? 'Reassign tersimpan' : 'Assign tersimpan')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <>
              {selectedContractors.length > 1 && (
                <div className="px-3.5 py-2.5 bg-status-pending-bg border border-status-pending-border rounded-[6px] text-[12px] text-status-pending">
                  Anda memilih WO dari beberapa kontraktor berbeda ({selectedContractors.join(', ')}).
                  RPC <span className="font-mono">assign_wo</span> hanya mengizinkan installer yang satu
                  kontraktor dengan setiap WO.
                </div>
              )}

              <div>
                <label
                  htmlFor="assign-installer-select"
                  className="block text-[13px] font-medium text-ink mb-1.5"
                >
                  Pilih Installer Tujuan
                </label>
                {candidateInstallers.length === 0 ? (
                  <div className="px-3.5 py-3 border border-border bg-secondary rounded-[6px] text-[13px] text-ink-secondary">
                    Tidak ada installer aktif yang cocok dengan kontraktor WO terpilih.
                  </div>
                ) : (
                  <div className="border border-border rounded-[6px] overflow-hidden bg-white focus-within:border-primary">
                    <div className="relative flex items-center border-b border-border bg-white shrink-0">
                      <Search
                        className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none shrink-0"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                      <input
                        id="assign-installer-select"
                        type="text"
                        inputMode="search"
                        enterKeyHint="search"
                        value={installerSearch}
                        onChange={(e) => setInstallerSearch(e.target.value)}
                        onFocus={(e) => {
                          const el = e.currentTarget;
                          window.setTimeout(() => {
                            el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
                          }, 120);
                        }}
                        placeholder="Cari nama atau email installer..."
                        autoComplete="off"
                        className="w-full h-10 pl-9 pr-9 text-[16px] text-ink placeholder:text-ink-muted bg-transparent border-0 focus-visible:outline-none focus-visible:!shadow-none"
                      />
                      {installerSearch && (
                        <button
                          type="button"
                          onClick={() => setInstallerSearch('')}
                          aria-label="Kosongkan pencarian installer"
                          className="absolute right-2 p-1 text-ink-muted hover:text-ink rounded-[4px] cursor-pointer"
                        >
                          <X className="w-4 h-4" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>

                    <div className="max-h-56 overflow-y-auto divide-y divide-border">
                      {filteredInstallers.length === 0 ? (
                        <div className="px-3.5 py-4 text-center text-[13px] text-ink-muted">
                          Installer tidak ditemukan
                        </div>
                      ) : (
                        filteredInstallers.map(({ installer, effectiveQuota, load, remaining, leave }) => {
                          const selected = installer.id === selectedInstallerId;
                          const isFull = remaining <= 0;
                          const isLow = remaining === 1;
                          return (
                            <button
                              key={installer.id}
                              type="button"
                              onClick={() => {
                                setSelectedInstallerId(installer.id);
                                setLeaveConfirmed(false);
                                setQuotaOverrideConfirmed(false);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 cursor-pointer transition-colors ${
                                selected ? 'bg-secondary' : 'bg-white hover:bg-hover'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <HardHat
                                    className="w-[18px] h-[18px] shrink-0 text-[#F59E0B]"
                                    strokeWidth={1.75}
                                    aria-hidden="true"
                                  />
                                  <div className="text-[13px] font-medium text-ink truncate">
                                    {installer.fullName || installer.email || installer.id}
                                  </div>
                                </div>
                                <div className="text-[12px] text-ink-muted truncate">
                                  {installer.email || 'Email tidak tersedia'}
                                  <span className="mx-1.5" aria-hidden="true">·</span>
                                  <span>{installer.contractorName || '—'}</span>
                                </div>
                              </div>

                              <div className="flex items-center gap-3 text-[12px] tabular-nums shrink-0">
                                {leave && (
                                  <span className="text-status-pending font-medium">
                                    Cuti ({leave.kind})
                                  </span>
                                )}
                                <span
                                  className={
                                    isFull
                                      ? 'text-status-cancel font-medium'
                                      : isLow
                                        ? 'text-status-pending font-medium'
                                        : 'text-status-done font-medium'
                                  }
                                >
                                  {load}/{effectiveQuota} · Sisa {Math.max(0, remaining)}
                                  {isFull ? ' (Penuh)' : ''}
                                </span>
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>

              {selectedInstaller && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-[12px] text-ink-secondary">
                    <span className="font-medium text-ink">Pratinjau Sebelum Eksekusi</span>
                    <span className="tabular-nums">
                      {executableRows.length} siap · {previewRows.length - executableRows.length} dilewati
                    </span>
                  </div>

                  <div className="neu-modal-table-wrap max-h-56 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-[12px]">
                      <thead className="text-ink-secondary sticky top-0 z-sticky-header">
                        <tr>
                          <th className="py-2 px-3 font-medium">WO Number</th>
                          <th className="py-2 px-3 font-medium">Jadwal</th>
                          {mode === 'reassign' && (
                            <th className="py-2 px-3 font-medium">Installer Lama</th>
                          )}
                          <th className="py-2 px-3 font-medium text-right">Beban → Kuota</th>
                          <th className="py-2 px-3 font-medium">Validasi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {previewRows.map((row) => (
                          <tr key={row.order.id}>
                            <td className="py-2 px-3 font-mono tabular-nums text-ink">
                              {row.order.ticketCode}
                            </td>
                            <td className="py-2 px-3 tabular-nums text-ink-secondary whitespace-nowrap">
                              {row.dateIso ? formatDateWIB(row.dateIso) : '—'}
                              {row.order.slotTime ? ` · ${row.order.slotTime}` : ''}
                            </td>
                            {mode === 'reassign' && (
                              <td className="py-2 px-3 text-ink-secondary">
                                {row.order.installer || '—'}
                              </td>
                            )}
                            <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                              {row.currentLoad} → {row.projectedLoad} / {row.effectiveQuota}
                            </td>
                            <td className="py-2 px-3">
                              <span
                                className={
                                  row.status === 'blocked'
                                    ? 'text-status-cancel'
                                    : row.status === 'leave_warning' || row.status === 'quota_override'
                                      ? 'text-status-pending'
                                      : 'text-status-done'
                                }
                              >
                                {row.reason}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {hasLeaveWarning && (
                    <label className="flex items-start gap-2.5 p-3 bg-status-pending-bg border border-status-pending-border rounded-[6px] text-[12px] text-status-pending cursor-pointer">
                      <input
                        type="checkbox"
                        checked={leaveConfirmed}
                        onChange={(e) => setLeaveConfirmed(e.target.checked)}
                        className="mt-0.5 rounded border-border"
                      />
                      <span>
                        <strong className="inline-flex items-center gap-1">
                          <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Peringatan Cuti:
                        </strong>{' '}
                        Installer tujuan sedang memiliki cuti berstatus <strong>approved</strong> pada
                        tanggal jadwal WO. Saya memahami dan tetap melanjutkan penugasan ini.
                      </span>
                    </label>
                  )}

                  {hasQuotaOverride && isSuperadmin && (
                    <label className="flex items-start gap-2.5 p-3 bg-status-pending-bg border border-status-pending-border rounded-[6px] text-[12px] text-status-pending cursor-pointer">
                      <input
                        type="checkbox"
                        checked={quotaOverrideConfirmed}
                        onChange={(e) => setQuotaOverrideConfirmed(e.target.checked)}
                        className="mt-0.5 rounded border-border"
                      />
                      <span>
                        Penugasan ini melebihi kuota harian installer. Konfirmasi sebagai{' '}
                        <strong>Superadmin</strong> untuk melewati batas kuota.
                      </span>
                    </label>
                  )}
                </div>
              )}

              {running && progress && (
                <div className="px-3.5 py-2.5 bg-secondary border border-lilac-soft rounded-[6px] text-[12px] text-primary flex items-center gap-2 tabular-nums">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  <span>
                    Menjalankan assign_wo: {progress.done} / {progress.total} WO...
                  </span>
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-5 py-3 border-t border-border bg-secondary flex items-center justify-end gap-2 shrink-0">
          {results ? (
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
            >
              Selesai
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                disabled={running || morphBusy}
                className="h-[56px] px-5 border border-border bg-white hover:bg-hover text-ink-secondary rounded-[18px] text-[13px] font-medium disabled:opacity-50 cursor-pointer shrink-0"
              >
                Batal
              </button>
              <LiquidSubmitButton
                variant="primary"
                disabled={!canSubmit}
                beforeSubmit={() => Boolean(selectedInstaller && canSubmit)}
                onSubmit={handleExecute}
                onDone={handleExecuteDone}
                onStateChange={(st) => setMorphBusy(st !== 'idle')}
                resetRetryKey={`${selectedInstallerId}-${mode}-${executableRows.length}`}
                wrapperClassName="w-full sm:w-auto sm:min-w-[210px]"
              >
                {mode === 'reassign'
                  ? `Eksekusi Reassign (${executableRows.length})`
                  : `Eksekusi Assign (${executableRows.length})`}
              </LiquidSubmitButton>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
