import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, X } from 'lucide-react';
import type { RescheduleResultRow, WorkOrderRow } from '../types/app';
import {
  addDaysIsoWIB,
  formatDateWIB,
  getTodayIsoWIB,
  isDateBeforeTodayWIB,
} from '../lib/date';
import {
  RESCHEDULE_REASSIGN_WARNING,
  getRescheduleSkipReason,
} from '../lib/woStatus';
import { rescheduleWorkOrder } from '../lib/workOrders';
import { exportRescheduleResults } from '../lib/rescheduleExcel';
import { useAuth } from '../context/AuthContext';

interface RescheduleModalProps {
  orders: WorkOrderRow[];
  open: boolean;
  onClose: () => void;
  onCompleted: () => void;
  onNavigate?: (path: string) => void;
}

export function RescheduleModal({
  orders,
  open,
  onClose,
  onCompleted,
  onNavigate,
}: RescheduleModalProps) {
  const { user } = useAuth();
  const canOpenAssign = user?.role === 'leader' || user?.role === 'superadmin';
  const todayIso = getTodayIsoWIB();

  const [newDate, setNewDate] = useState<string>(() => addDaysIsoWIB(getTodayIsoWIB(), 1));
  const [step, setStep] = useState<'preview' | 'running' | 'done'>('preview');
  const [formError, setFormError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<RescheduleResultRow[]>([]);

  useEffect(() => {
    if (!open) return;
    setNewDate(addDaysIsoWIB(getTodayIsoWIB(), 1));
    setStep('preview');
    setFormError(null);
    setProgress(0);
    setResults([]);
  }, [open, orders]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && step !== 'running') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, step, onClose]);

  const classifiedOrders = useMemo(
    () =>
      orders.map((order) => ({
        order,
        skipReason: getRescheduleSkipReason(order.status),
      })),
    [orders],
  );
  const eligibleOrders = useMemo(
    () => classifiedOrders.filter((item) => !item.skipReason).map((item) => item.order),
    [classifiedOrders],
  );
  const skippedItems = useMemo(
    () => classifiedOrders.filter((item) => Boolean(item.skipReason)),
    [classifiedOrders],
  );

  if (!open || orders.length === 0) return null;

  const isBulk = orders.length > 1;
  const dateIsPast = Boolean(newDate.trim() && isDateBeforeTodayWIB(newDate, todayIso));
  const successCount = results.filter((r) => r.ok).length;
  const failCount = results.length - successCount;

  const handleOpenAssign = () => {
    onClose();
    onNavigate?.('/assign');
  };

  const handleExecute = async () => {
    const targetDate = newDate.trim();
    if (!targetDate) {
      setFormError('Tanggal baru wajib diisi.');
      return;
    }
    if (isDateBeforeTodayWIB(targetDate, todayIso)) {
      setFormError(
        `Tanggal reschedule tidak boleh sebelum hari ini (${formatDateWIB(todayIso)} WIB).`,
      );
      return;
    }
    if (eligibleOrders.length === 0) {
      setFormError('Tidak ada WO yang dapat di-reschedule.');
      return;
    }

    setFormError(null);
    setStep('running');
    setProgress(0);

    const out: RescheduleResultRow[] = [];
    for (let i = 0; i < eligibleOrders.length; i += 1) {
      const order = eligibleOrders[i];
      const res = await rescheduleWorkOrder({
        woId: order.id,
        newDate: targetDate,
      });
      out.push({
        woId: order.id,
        woNumber: order.ticketCode,
        oldDate: order.scheduledAt,
        newDate: targetDate,
        ok: res.ok,
        error: res.error,
      });
      setProgress(i + 1);
      setResults([...out]);
    }

    setStep('done');
    onCompleted();
  };

  return (
    <div className="fixed inset-0 z-modal flex items-center justify-center p-4">
      <div
        className="fixed inset-0 bg-black/30"
        onClick={() => {
          if (step !== 'running') onClose();
        }}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isBulk ? 'Reschedule Massal Work Order' : `Reschedule ${orders[0].ticketCode}`}
        className="relative z-10 w-full max-w-[680px] max-h-[90dvh] bg-white border border-border rounded-[6px] flex flex-col"
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              {isBulk
                ? `Reschedule Massal (${orders.length} tiket)`
                : `Reschedule ${orders[0].ticketCode}`}
            </h2>
            <p className="text-[12px] text-ink-muted">
              Hanya memperbarui tanggal jadwal melalui RPC reschedule_wo.
            </p>
          </div>
          <button
            type="button"
            disabled={step === 'running'}
            onClick={onClose}
            aria-label="Tutup dialog reschedule"
            className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover disabled:opacity-40 rounded-[6px] text-ink-secondary cursor-pointer"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {step === 'preview' && (
            <>
              <div
                role="alert"
                className="flex items-start gap-2.5 text-[12px] text-status-pending bg-status-pending-bg border border-status-pending-border rounded-[6px] px-3 py-2.5"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
                <p className="font-medium">{RESCHEDULE_REASSIGN_WARNING}</p>
              </div>

              {(formError || dateIsPast) && (
                <p className="text-[12px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-3 py-2">
                  {formError ||
                    `Tanggal reschedule tidak boleh sebelum hari ini (${formatDateWIB(todayIso)} WIB).`}
                </p>
              )}

              <div>
                <label htmlFor="resched-date" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Tanggal Baru (WIB) *
                </label>
                <input
                  id="resched-date"
                  type="date"
                  min={todayIso}
                  value={newDate}
                  onChange={(e) => {
                    setNewDate(e.target.value);
                    setFormError(null);
                  }}
                  className="w-full sm:max-w-[260px] h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
                />
                <p className="text-[11px] text-ink-muted mt-1 tabular-nums">
                  Minimal hari ini ({formatDateWIB(todayIso)} WIB).
                </p>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-[12px] font-semibold text-ink-secondary tabular-nums">
                  Pratinjau Perubahan (Siap: {eligibleOrders.length} · Dilewati: {skippedItems.length})
                </h3>
                <div className="border border-border rounded-[6px] overflow-x-auto max-h-[260px] overflow-y-auto">
                  <table className="w-full border-collapse text-[12px]">
                    <thead>
                      <tr className="bg-secondary border-b border-border">
                        <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                          WO Number
                        </th>
                        <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                          Pelanggan
                        </th>
                        <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                          Jadwal Lama
                        </th>
                        <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                          Jadwal Baru
                        </th>
                        <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                          Keterangan
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {classifiedOrders.map(({ order, skipReason }) => (
                        <tr key={order.id} className={skipReason ? 'bg-secondary/60' : undefined}>
                          <td className="px-3 py-1.5 font-medium text-ink tabular-nums whitespace-nowrap">
                            {order.ticketCode}
                          </td>
                          <td className="px-3 py-1.5 text-ink-secondary truncate max-w-[140px]">
                            {order.customerName || '—'}
                          </td>
                          <td className="px-3 py-1.5 text-ink-muted tabular-nums whitespace-nowrap">
                            {formatDateWIB(order.scheduledAt)}
                          </td>
                          <td
                            className={`px-3 py-1.5 font-medium tabular-nums whitespace-nowrap ${
                              skipReason ? 'text-ink-muted' : 'text-primary'
                            }`}
                          >
                            {skipReason ? '—' : newDate ? formatDateWIB(newDate) : '—'}
                          </td>
                          <td
                            className={`px-3 py-1.5 ${
                              skipReason ? 'text-status-pending font-medium' : 'text-status-done'
                            }`}
                          >
                            {skipReason ?? 'Siap di-reschedule'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {(step === 'running' || step === 'done') && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px] text-ink-secondary tabular-nums">
                  <span>
                    {step === 'running'
                      ? 'Menjalankan reschedule...'
                      : 'Reschedule selesai'}
                  </span>
                  <span>
                    {progress} / {eligibleOrders.length}
                  </span>
                </div>
                <div className="w-full h-2 bg-border rounded-[4px] overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-150"
                    style={{ width: `${(progress / Math.max(1, eligibleOrders.length)) * 100}%` }}
                  />
                </div>
                {step === 'done' && (
                  <p className="text-[12px] text-ink-secondary tabular-nums">
                    Berhasil: <span className="font-semibold text-status-done">{successCount}</span>
                    {' · '}
                    Gagal: <span className="font-semibold text-status-cancel">{failCount}</span>
                    {skippedItems.length > 0 && (
                      <>
                        {' · '}
                        Dilewati: <span className="font-semibold text-status-pending">{skippedItems.length}</span>
                      </>
                    )}
                  </p>
                )}
              </div>

              {step === 'done' && successCount > 0 && (
                <div className="text-[12px] text-status-done bg-status-done-bg border border-status-done-border rounded-[6px] px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
                  <span>{RESCHEDULE_REASSIGN_WARNING}</span>
                  {canOpenAssign ? (
                    <a
                      href="/assign"
                      onClick={(e) => {
                        if (onNavigate) {
                          e.preventDefault();
                          handleOpenAssign();
                        }
                      }}
                      className="font-semibold text-primary underline underline-offset-2 whitespace-nowrap cursor-pointer"
                    >
                      Buka Assign
                    </a>
                  ) : (
                    <span className="text-ink-secondary">
                      Minta Leader atau Superadmin membuka halaman Assign.
                    </span>
                  )}
                </div>
              )}

              <div className="border border-border rounded-[6px] overflow-x-auto max-h-[260px] overflow-y-auto">
                <table className="w-full border-collapse text-[12px]">
                  <thead>
                    <tr className="bg-secondary border-b border-border">
                      <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                        WO Number
                      </th>
                      <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                        Status
                      </th>
                      <th className="px-3 py-1.5 text-left font-semibold text-ink-secondary">
                        Keterangan
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {results.map((r) => (
                      <tr key={r.woId}>
                        <td className="px-3 py-1.5 font-medium text-ink tabular-nums whitespace-nowrap">
                          {r.woNumber}
                        </td>
                        <td
                          className={`px-3 py-1.5 font-medium whitespace-nowrap ${
                            r.ok ? 'text-status-done' : 'text-status-cancel'
                          }`}
                        >
                          {r.ok ? 'Berhasil' : 'Gagal'}
                        </td>
                        <td className="px-3 py-1.5 text-ink-secondary">
                          {r.ok
                            ? `Jadwal baru ${formatDateWIB(r.newDate)}`
                            : r.error || 'Terjadi kesalahan'}
                        </td>
                      </tr>
                    ))}
                    {skippedItems.map(({ order, skipReason }) => (
                      <tr key={`skip-${order.id}`} className="bg-secondary/60">
                        <td className="px-3 py-1.5 font-medium text-ink tabular-nums whitespace-nowrap">
                          {order.ticketCode}
                        </td>
                        <td className="px-3 py-1.5 font-medium text-status-pending whitespace-nowrap">
                          Dilewati
                        </td>
                        <td className="px-3 py-1.5 text-ink-secondary">{skipReason}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-border flex items-center justify-end gap-2 shrink-0">
          {step === 'preview' && (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={eligibleOrders.length === 0 || !newDate.trim() || dateIsPast}
                onClick={() => void handleExecute()}
                className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed rounded-[6px] text-[13px] font-medium text-white cursor-pointer"
              >
                Konfirmasi Reschedule ({eligibleOrders.length})
              </button>
            </>
          )}
          {step === 'done' && (
            <>
              {results.length > 0 && (
                <button
                  type="button"
                  onClick={() => exportRescheduleResults(results)}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary cursor-pointer"
                >
                  Unduh Laporan (.xlsx)
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="h-8 px-3 bg-primary hover:bg-primary-hover rounded-[6px] text-[13px] font-medium text-white cursor-pointer"
              >
                Selesai
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

