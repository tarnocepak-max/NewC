import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { StatusText } from './StatusText';
import type { WorkOrderRow } from '../types/app';

interface WoInfoModalProps {
  order: WorkOrderRow | null;
  open: boolean;
  onClose: () => void;
  /** Gunakan lapisan di atas overlay fullview (mis. dibuka dari LiveChat layar penuh) */
  stacked?: boolean;
}

export function WoInfoModal({ order, open, onClose, stacked = false }: WoInfoModalProps) {
  useEffect(() => {
    if (!open || typeof document === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  if (!open || !order) return null;

  const fullAddress = [order.address, order.streetAlt, order.clusterName, order.area]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(', ');

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Informasi Work Order ${order.ticketCode || order.id}`}
      className={`fixed inset-0 ${stacked ? 'z-lightbox' : 'z-modal'} bg-deep/35 flex items-center justify-center p-4`}
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white border border-border rounded-[12px] overflow-hidden shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 py-3 border-b border-border bg-primary-soft/50 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-[14px] font-semibold text-ink font-display truncate">
              Informasi Work Order
            </h3>
            <p className="text-[11px] text-ink-muted">Ringkasan baca saja</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup informasi Work Order"
            className="w-9 h-9 inline-flex items-center justify-center rounded-[8px] border border-border bg-white hover:bg-hover text-ink-secondary shrink-0 cursor-pointer transition-colors"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </button>
        </div>

        <dl className="divide-y divide-border px-4">
          <div className="py-3 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <dt className="text-[12px] text-ink-muted shrink-0">WO Number</dt>
            <dd className="text-[13px] font-semibold text-ink tabular-nums break-words sm:text-right">
              {order.ticketCode || '—'}
            </dd>
          </div>

          <div className="py-3 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
            <dt className="text-[12px] text-ink-muted shrink-0">WO Status</dt>
            <dd className="sm:text-right">
              {order.status ? <StatusText status={order.status} /> : <span className="text-[13px] text-ink-muted">—</span>}
            </dd>
          </div>

          <div className="py-3 flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <dt className="text-[12px] text-ink-muted shrink-0">Customer Name</dt>
            <dd className="text-[13px] text-ink break-words sm:text-right">
              {order.customerName?.trim() || '—'}
            </dd>
          </div>

          <div className="py-3 flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4">
            <dt className="text-[12px] text-ink-muted shrink-0">Customer ID</dt>
            <dd className="text-[13px] text-ink tabular-nums break-words sm:text-right">
              {order.customerId?.trim() || '—'}
            </dd>
          </div>

          <div className="py-3 flex flex-col gap-1">
            <dt className="text-[12px] text-ink-muted">Address</dt>
            <dd className="text-[13px] text-ink leading-relaxed break-words">
              {fullAddress || '—'}
            </dd>
          </div>
        </dl>

        <div className="px-4 py-3 border-t border-border bg-canvas flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-4 rounded-[8px] border border-border bg-white hover:bg-hover text-[13px] font-medium text-ink cursor-pointer transition-colors"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
