import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { StatusText } from './StatusText';
import { STREET_ALT_LABEL, STREET_ALT_PLACEHOLDER, normalizeStreetAlt } from '../lib/workOrders';
import type { WorkOrderRow } from '../types/app';
import type { LiveChatTheme } from './chat/LiveChatThemeContext';

interface WoInfoModalProps {
  order: WorkOrderRow | null;
  open: boolean;
  onClose: () => void;
  /** Gunakan lapisan di atas overlay fullview (mis. dibuka dari LiveChat layar penuh) */
  stacked?: boolean;
  /** Terapkan tema terisolasi LiveChat saat modal dibuka dari LiveChat */
  liveChatTheme?: LiveChatTheme;
}

export function WoInfoModal({
  order,
  open,
  onClose,
  stacked = false,
  liveChatTheme,
}: WoInfoModalProps) {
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

  const fullAddress = [order.address, order.clusterName, order.area]
    .map((v) => v?.trim())
    .filter(Boolean)
    .join(', ');
  const streetAlt = normalizeStreetAlt(order.streetAlt);

  const isScoped = Boolean(liveChatTheme);
  const isDark = liveChatTheme === 'dark';

  const rowClass =
    'py-3 flex flex-col gap-0.5 sm:flex-row sm:items-start sm:justify-between sm:gap-4';
  const dtStyle = isScoped ? { color: 'var(--lc-modal-muted)' } : undefined;
  const ddStyle = isScoped ? { color: 'var(--lc-modal-ink)' } : undefined;

  const modalNode = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Informasi Work Order ${order.ticketCode || order.id}`}
      data-livechat-theme={liveChatTheme}
      className={`fixed inset-0 ${stacked ? 'z-lightbox' : 'z-modal'} ${
        isDark ? 'bg-black/65' : 'bg-deep/35'
      } flex items-center justify-center p-4`}
      onClick={onClose}
    >
      <div
        style={
          isScoped
            ? {
                backgroundColor: 'var(--lc-modal-bg)',
                borderColor: 'var(--lc-modal-border)',
                color: 'var(--lc-modal-ink)',
              }
            : undefined
        }
        className={`w-full max-w-md border rounded-[18px] overflow-hidden shadow-xl ${
          isScoped ? '' : 'bg-white border-border'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={
            isScoped
              ? {
                  backgroundColor: 'var(--lc-modal-header)',
                  borderColor: 'var(--lc-modal-border)',
                }
              : undefined
          }
          className={`px-4 py-3 border-b flex items-center justify-between gap-3 ${
            isScoped ? '' : 'border-border bg-primary-soft/50'
          }`}
        >
          <div className="min-w-0">
            <h3
              className={`text-[14px] font-semibold font-display truncate ${
                isScoped ? '' : 'text-ink'
              }`}
            >
              Informasi Work Order
            </h3>
            <p
              style={dtStyle}
              className={`text-[11px] ${isScoped ? '' : 'text-ink-muted'}`}
            >
              Ringkasan baca saja
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup informasi Work Order"
            style={
              isScoped
                ? {
                    backgroundColor: 'var(--lc-panel-surface)',
                    borderColor: 'var(--lc-modal-border)',
                    color: 'var(--lc-modal-ink)',
                  }
                : undefined
            }
            className={`w-[44px] h-[44px] inline-flex items-center justify-center rounded-full border shrink-0 cursor-pointer transition-colors ${
              isScoped
                ? 'hover:opacity-85'
                : 'border-border bg-white hover:bg-hover text-ink-secondary'
            }`}
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </div>

        <dl
          style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
          className={`divide-y px-4 max-h-[65dvh] overflow-y-auto lc-scroll-area ${
            isScoped ? '' : 'divide-border'
          }`}
        >
          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className={rowClass}
          >
            <dt style={dtStyle} className={`text-[12px] shrink-0 ${isScoped ? '' : 'text-ink-muted'}`}>
              WO Number
            </dt>
            <dd
              style={ddStyle}
              className={`text-[13px] font-semibold font-mono tabular-nums break-words sm:text-right ${
                isScoped ? '' : 'text-ink'
              }`}
            >
              {order.ticketCode || '—'}
            </dd>
          </div>

          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className={rowClass}
          >
            <dt style={dtStyle} className={`text-[12px] shrink-0 ${isScoped ? '' : 'text-ink-muted'}`}>
              WO Status
            </dt>
            <dd className="sm:text-right">
              {order.status ? (
                <StatusText status={order.status} />
              ) : (
                <span style={dtStyle} className="text-[13px]">—</span>
              )}
            </dd>
          </div>

          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className={rowClass}
          >
            <dt style={dtStyle} className={`text-[12px] shrink-0 ${isScoped ? '' : 'text-ink-muted'}`}>
              Customer Name
            </dt>
            <dd
              style={ddStyle}
              className={`text-[13px] font-medium break-words sm:text-right ${
                isScoped ? '' : 'text-ink'
              }`}
            >
              {order.customerName?.trim() || '—'}
            </dd>
          </div>

          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className={rowClass}
          >
            <dt style={dtStyle} className={`text-[12px] shrink-0 ${isScoped ? '' : 'text-ink-muted'}`}>
              Customer ID
            </dt>
            <dd
              style={ddStyle}
              className={`text-[13px] font-mono tabular-nums break-words sm:text-right ${
                isScoped ? '' : 'text-ink'
              }`}
            >
              {order.customerId?.trim() || '—'}
            </dd>
          </div>

          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className={rowClass}
          >
            <dt style={dtStyle} className={`text-[12px] shrink-0 ${isScoped ? '' : 'text-ink-muted'}`}>
              Area
            </dt>
            <dd
              style={ddStyle}
              className={`text-[13px] break-words sm:text-right ${
                isScoped ? '' : 'text-ink'
              }`}
            >
              {order.area?.trim() || '—'}
            </dd>
          </div>

          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className={rowClass}
          >
            <dt style={dtStyle} className={`text-[12px] shrink-0 ${isScoped ? '' : 'text-ink-muted'}`}>
              Kode FAT
            </dt>
            <dd
              style={ddStyle}
              className={`text-[13px] font-mono tabular-nums break-words sm:text-right ${
                isScoped ? '' : 'text-ink'
              }`}
            >
              {order.fatCode?.trim() || '—'}
            </dd>
          </div>

          {order.installer?.trim() && (
            <div
              style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
              className={rowClass}
            >
              <dt style={dtStyle} className={`text-[12px] shrink-0 ${isScoped ? '' : 'text-ink-muted'}`}>
                Installer
              </dt>
              <dd
                style={ddStyle}
                className={`text-[13px] break-words sm:text-right ${
                  isScoped ? '' : 'text-ink'
                }`}
              >
                {order.installer.trim()}
              </dd>
            </div>
          )}

          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className="py-3 flex flex-col gap-1"
          >
            <dt style={dtStyle} className={`text-[12px] ${isScoped ? '' : 'text-ink-muted'}`}>
              Address
            </dt>
            <dd
              style={ddStyle}
              className={`text-[13px] leading-relaxed break-words ${
                isScoped ? '' : 'text-ink'
              }`}
            >
              {fullAddress || '—'}
            </dd>
          </div>

          <div
            style={isScoped ? { borderColor: 'var(--lc-modal-border)' } : undefined}
            className="py-3 flex flex-col gap-1"
          >
            <dt style={dtStyle} className={`text-[12px] ${isScoped ? '' : 'text-ink-muted'}`}>
              {STREET_ALT_LABEL}
            </dt>
            <dd
              style={streetAlt ? ddStyle : dtStyle}
              className={`text-[13px] leading-relaxed whitespace-pre-wrap break-words ${
                streetAlt
                  ? isScoped
                    ? ''
                    : 'text-ink'
                  : isScoped
                    ? 'italic'
                    : 'italic text-ink-muted'
              }`}
            >
              {streetAlt ?? STREET_ALT_PLACEHOLDER}
            </dd>
          </div>
        </dl>

        <div
          style={
            isScoped
              ? {
                  backgroundColor: 'var(--lc-modal-footer)',
                  borderColor: 'var(--lc-modal-border)',
                }
              : undefined
          }
          className={`px-4 py-3 border-t flex justify-end ${
            isScoped ? '' : 'border-border bg-canvas'
          }`}
        >
          <button
            type="button"
            onClick={onClose}
            style={
              isScoped
                ? {
                    backgroundColor: 'var(--lc-accent-bg)',
                    color: 'var(--lc-accent-fg)',
                  }
                : undefined
            }
            className={`min-h-[40px] px-5 rounded-full text-[13px] font-medium cursor-pointer transition-opacity hover:opacity-90 ${
              isScoped
                ? ''
                : 'border border-border bg-white hover:bg-hover text-ink'
            }`}
          >
            Tutup
          </button>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalNode, document.body) : modalNode;
}
