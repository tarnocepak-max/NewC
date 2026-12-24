import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ClipboardList, Copy, Hash, IdCard, MapPin, User } from 'lucide-react';
import type { WorkOrderRow } from '../../../types/app';
import { Card } from '../../ui';
import { buildQuickCopyPayload, copyTextSafe } from './woDetailUtils';

interface QuickCopyWoPanelProps {
  order: WorkOrderRow;
  fullAddress: string;
}

type CopyKey = 'all' | 'woNumber' | 'customerName' | 'idCustomer' | 'address';

export function QuickCopyWoPanel({ order, fullAddress }: QuickCopyWoPanelProps) {
  const [copiedKey, setCopiedKey] = useState<CopyKey | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);

  const copyAllPayload = useMemo(
    () => buildQuickCopyPayload(order, fullAddress),
    [fullAddress, order],
  );

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
    };
  }, []);

  if (!copyAllPayload) return null;

  const markCopied = (key: CopyKey) => {
    setCopyError(null);
    setCopiedKey(key);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1800);
  };

  const handleCopy = async (key: CopyKey, label: string, value: string) => {
    if (!value) return;
    const ok = await copyTextSafe(value);
    if (ok) {
      markCopied(key);
    } else {
      setCopyError(`Gagal menyalin ${label} secara otomatis. Salin secara manual.`);
    }
  };

  const fields: Array<{
    key: Exclude<CopyKey, 'all'>;
    label: string;
    value: string;
    icon: typeof Hash;
    isPrimary?: boolean;
    isMono?: boolean;
    isAddress?: boolean;
  }> = [
    {
      key: 'woNumber',
      label: 'WO Number',
      value: order.ticketCode || '',
      icon: Hash,
      isPrimary: true,
      isMono: true,
    },
    {
      key: 'customerName',
      label: 'Customer Name',
      value: order.customerName || '',
      icon: User,
    },
    {
      key: 'idCustomer',
      label: 'ID Customer',
      value: order.customerId || '',
      icon: IdCard,
      isMono: true,
    },
    {
      key: 'address',
      label: 'Alamat',
      value: fullAddress,
      icon: MapPin,
      isAddress: true,
    },
  ];

  const isAllCopied = copiedKey === 'all';

  return (
    <Card
      as="section"
      aria-label="Salin Cepat Informasi WO"
      padding="md"
      radius="md"
      className="space-y-3"
    >
      <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-8 h-8 rounded-[10px] bg-secondary border border-border text-primary flex items-center justify-center shrink-0">
            <ClipboardList className="w-4 h-4" strokeWidth={1.75} />
          </span>
          <h2 className="font-display text-[13.5px] font-semibold text-ink truncate">
            Salin Cepat
          </h2>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy('all', 'semua data WO', copyAllPayload)}
          className={`min-h-[44px] sm:min-h-[36px] px-3 rounded-[10px] border text-[12px] font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors ${
            isAllCopied
              ? 'bg-status-done-bg border-status-done-border text-status-done'
              : 'tactile-control text-ink'
          }`}
        >
          {isAllCopied ? (
            <>
              <Check className="w-3.5 h-3.5" strokeWidth={2} />
              <span>Disalin</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
              <span>Salin Semua</span>
            </>
          )}
        </button>
      </div>

      {copyError && (
        <p className="text-[12px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[10px] px-3 py-2">
          {copyError}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {fields.map((item) => {
          const Icon = item.icon;
          const isCopied = copiedKey === item.key;
          const isEmpty = !item.value;
          if (isEmpty && !item.isPrimary) return null;

          return (
            <div
              key={item.key}
              className={`flex items-start justify-between gap-2 rounded-[14px] border px-3 py-2.5 min-w-0 ${
                item.isAddress ? 'md:col-span-3' : ''
              } ${
                item.isPrimary
                  ? 'bg-secondary/60 border-border'
                  : 'bg-surface border-border'
              }`}
            >
              <div className="flex items-start gap-2 min-w-0 flex-1">
                <Icon className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" strokeWidth={1.75} />
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-medium text-ink-secondary leading-none mb-1">
                    {item.label}
                  </p>
                  <p
                    className={
                      item.isPrimary
                        ? 'font-code font-bold text-[14px] text-primary tabular-nums break-all leading-snug'
                        : item.isMono
                          ? 'font-code font-semibold text-[12.5px] text-ink tabular-nums break-all leading-snug'
                          : 'text-[12.5px] font-medium text-ink break-words leading-snug'
                    }
                  >
                    {item.value || 'Tidak tersedia'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                disabled={isEmpty}
                onClick={() => void handleCopy(item.key, item.label, item.value)}
                aria-label={`Salin ${item.label}`}
                className={`min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] px-2 rounded-[10px] border text-[11px] font-semibold inline-flex items-center justify-center gap-1 shrink-0 transition-colors ${
                  isEmpty
                    ? 'opacity-40 cursor-not-allowed border-border text-ink-muted'
                    : isCopied
                      ? 'cursor-pointer bg-status-done-bg border-status-done-border text-status-done'
                      : 'cursor-pointer tactile-control text-ink'
                }`}
              >
                {isCopied ? (
                  <>
                    <Check className="w-3.5 h-3.5" strokeWidth={2} />
                    <span className="hidden sm:inline">Disalin</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-primary" strokeWidth={1.75} />
                    <span className="hidden sm:inline">Salin</span>
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
