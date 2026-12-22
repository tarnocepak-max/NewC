import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import type { RescheduleResultRow, WorkOrderRow } from '../types/app';
import { addDaysIsoWIB, formatDateWIB, getTodayIsoWIB } from '../lib/date';
import { rescheduleWorkOrder } from '../lib/workOrders';
import { exportRescheduleResults } from '../lib/rescheduleExcel';

interface RescheduleModalProps {
  orders: WorkOrderRow[];
  open: boolean;
  onClose: () => void;
  onCompleted: () => void;
}

export function RescheduleModal({
  orders,
  open,
  onClose,
  onCompleted,
}: RescheduleModalProps) {
  const [newDate, setNewDate] = useState<string>(() => addDaysIsoWIB(getTodayIsoWIB(), 1));
  const [slotTime, setSlotTime] = useState('');
  const [reason, setReason] = useState('');
  const [step, setStep] = useState<'preview' | 'running' | 'done'>('preview');
  const [formError, setFormError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<RescheduleResultRow[]>([]);

  useEffect(() => {
    if (!open) return;
    setNewDate(addDaysIsoWIB(getTodayIsoWIB(), 1));
    setSlotTime('');
    setReason('');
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

  if (!open || orders.length === 0) return null;

  const isBulk = orders.length > 1;
  const successCount = results.filter((r) => r.ok).length;
  const failCount = results.length - successCount;

  const handleExecute = async () => {
    if (!newDate.trim()) {
      setFormError('Tanggal baru wajib diisi.');
      return;
    }
    setFormError(null);
    setStep('running');
    setProgress(0);

    const out: RescheduleResultRow[] = [];
    for (let i = 0; i < orders.length; i += 1) {
      const order = orders[i];
      const res = await rescheduleWorkOrder({
        woId: order.id,
        newDate: newDate.trim(),
        slotTime: slotTime.trim() || undefined,
        reason: reason.trim() || undefined,
      });
      out.push({
        woId: order.id,
        woNumber: order.ticketCode,
        oldDate: order.scheduledAt,
        newDate: newDate.trim(),
        slotTime: slotTime.trim() || order.slotTime,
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
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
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
        className="relative z-10 w-full max-w-[600px] max-h-[90vh] bg-white border border-border rounded-[6px] flex flex-col"
      >
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              {isBulk
                ? `Reschedule Massal (${orders.length} tiket)`
                : `Reschedule ${orders[0].ticketCode}`}
            </h2>
            <p className="text-[12px] text-ink-muted">
              Dijalankan melalui RPC reschedule_wo dengan pratinjau perubahan jadwal.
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
              {formError && (
                <p className="text-[12px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-3 py-2">
                  {formError}
                </p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="resched-date" className="block text-[12px] font-medium text-ink-secondary mb-1">
                    Tanggal Baru (WIB) *
                  </label>
                  <input
                    id="resched-date"
                    type="date"
                    value={newDate}
                    onChange={(e) => setNewDate(e.target.value)}
                    className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="resched-slot" className="block text-[12px] font-medium text-ink-secondary mb-1">
                    Slot Waktu Baru (opsional)
                  </label>
                  <input
                    id="resched-slot"
                    type="text"
                    value={slotTime}
                    onChange={(e) => setSlotTime(e.target.value)}
                    placeholder="Kosongkan untuk pertahankan slot lama"
                    className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="resched-reason" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Alasan Reschedule
                </label>
                <textarea
                  id="resched-reason"
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="Contoh: Pelanggan minta jadwal ulang / kapasitas slot penuh"
                  className="w-full px-2.5 py-2 text-[13px] bg-white border border-border rounded-[6px] text-ink resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <h3 className="text-[12px] font-semibold text-ink-secondary">
                  Pratinjau Perubahan ({orders.length} tiket)
                </h3>
                <div className="border border-border rounded-[6px] overflow-x-auto max-h-[240px] overflow-y-auto">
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
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {orders.map((order) => (
                        <tr key={order.id}>
                          <td className="px-3 py-1.5 font-medium text-ink tabular-nums whitespace-nowrap">
                            {order.ticketCode}
                          </td>
                          <td className="px-3 py-1.5 text-ink-secondary truncate max-w-[160px]">
                            {order.customerName || '—'}
                          </td>
                          <td className="px-3 py-1.5 text-ink-muted tabular-nums whitespace-nowrap">
                            {formatDateWIB(order.scheduledAt)}
                          </td>
                          <td className="px-3 py-1.5 font-medium text-primary tabular-nums whitespace-nowrap">
                            {newDate ? formatDateWIB(newDate) : '—'}
                            {slotTime.trim() ? ` · ${slotTime.trim()}` : ''}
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
                    {progress} / {orders.length}
                  </span>
                </div>
                <div className="w-full h-2 bg-border rounded-[4px] overflow-hidden">
                  <div
                    className="h-full bg-primary transition-all duration-150"
                    style={{ width: `${(progress / Math.max(1, orders.length)) * 100}%` }}
                  />
                </div>
                {step === 'done' && (
                  <p className="text-[12px] text-ink-secondary tabular-nums">
                    Berhasil: <span className="font-semibold text-status-done">{successCount}</span>
                    {' · '}
                    Gagal: <span className="font-semibold text-status-cancel">{failCount}</span>
                  </p>
                )}
              </div>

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
                onClick={() => void handleExecute()}
                className="h-8 px-3 bg-primary hover:bg-primary-hover rounded-[6px] text-[13px] font-medium text-white cursor-pointer"
              >
                Konfirmasi Reschedule ({orders.length})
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
