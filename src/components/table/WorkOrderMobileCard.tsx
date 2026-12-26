import { type ReactNode } from 'react';
import { ChevronDown, Phone } from 'lucide-react';
import { StatusText } from '../StatusText';

export interface MobileCardDetailField {
  label: string;
  value: ReactNode;
  mono?: boolean;
}

interface WorkOrderMobileCardProps {
  ticketCode: string;
  status: string;
  customerName: string;
  customerId?: string;
  slotTime?: string;
  area?: string;
  revisionTag?: boolean;
  extraMeta?: ReactNode;
  expanded: boolean;
  onToggleExpand: () => void;
  // Selection (completely isolated from toggle & actions)
  selectable?: boolean;
  selected?: boolean;
  selectDisabled?: boolean;
  onToggleSelect?: () => void;
  selectAriaLabel?: string;
  // Expanded detail fields
  address?: string;
  fdtCode?: string;
  fatCode?: string;
  category?: string;
  contractor?: string;
  installer?: string;
  phone?: string;
  extraDetailFields?: MobileCardDetailField[];
  // Actions rendered inside expanded panel (sibling to toggle button)
  actions?: ReactNode;
}

export function WorkOrderMobileCard({
  ticketCode,
  status,
  customerName,
  customerId,
  slotTime,
  area,
  revisionTag = false,
  extraMeta,
  expanded,
  onToggleExpand,
  selectable = false,
  selected = false,
  selectDisabled = false,
  onToggleSelect,
  selectAriaLabel,
  address,
  fdtCode,
  fatCode,
  category,
  contractor,
  installer,
  phone,
  extraDetailFields = [],
  actions,
}: WorkOrderMobileCardProps) {
  const fdtFatText = [fdtCode, fatCode].filter(Boolean).join(' / ') || '—';

  return (
    <article
      className={`wo-mobile-card overflow-hidden ${
        selected ? 'wo-mobile-card-selected' : ''
      }`}
    >
      {/* Collapsed 4-row summary header: checkbox sibling isolated from expand toggle */}
      <div className="flex items-stretch">
        {selectable && (
          <label
            className="min-w-[44px] min-h-[44px] px-2 flex items-center justify-center shrink-0 cursor-pointer border-r border-border/60"
            onClick={(e) => e.stopPropagation()}
          >
            <input
              type="checkbox"
              disabled={selectDisabled}
              checked={selected}
              onChange={() => onToggleSelect?.()}
              aria-label={selectAriaLabel ?? `Pilih ${ticketCode}`}
              className="w-4 h-4 accent-primary disabled:opacity-40 cursor-pointer"
            />
          </label>
        )}

        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="flex-1 min-w-0 text-left px-3.5 py-3 hover:bg-hover/70 cursor-pointer flex items-start gap-2.5 min-h-[44px]"
        >
          <div className="flex-1 min-w-0 space-y-1">
            {/* Baris 1: Nomor WO & Status */}
            <div className="flex items-center justify-between gap-2">
              <span className="font-code text-[13px] font-semibold text-primary tabular-nums truncate">
                {ticketCode || '—'}
              </span>
              <StatusText status={status} />
            </div>

            {/* Baris 2: Nama Pelanggan */}
            <p className="text-[14px] font-semibold text-ink truncate">
              {customerName || '—'}
            </p>

            {/* Baris 3: Customer ID */}
            <p className="font-code text-[11px] text-ink-muted tabular-nums truncate">
              {customerId ? `ID: ${customerId}` : 'ID: —'}
            </p>

            {/* Baris 4: Slot waktu & Area (+ tanda revisi di Tugas Saya) */}
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-secondary tabular-nums">
              <span>{slotTime || 'Slot —'}</span>
              <span className="text-border" aria-hidden="true">·</span>
              <span className="truncate">{area || 'Area —'}</span>
              {revisionTag && (
                <>
                  <span className="text-border" aria-hidden="true">·</span>
                  <span className="font-semibold text-status-cancel">Revisi</span>
                </>
              )}
              {extraMeta}
            </div>
          </div>

          <span className="min-w-[28px] min-h-[44px] flex items-center justify-center text-ink-muted shrink-0 self-center">
            <ChevronDown
              data-open={expanded ? 'true' : 'false'}
              className={`accordion-chevron w-4 h-4 ${
                expanded ? 'text-primary' : ''
              }`}
              strokeWidth={2}
            />
          </span>
        </button>
      </div>

      {/* Expanded detail section */}
      <div
        data-open={expanded ? 'true' : 'false'}
        aria-hidden={!expanded}
        className="accordion-panel"
      >
        <div className="accordion-panel-inner">
          <div className="border-t border-border bg-canvas/55 px-3.5 py-3 space-y-3">
          <dl className="grid grid-cols-1 gap-y-2 text-[12px]">
            <div className="flex gap-2.5">
              <dt className="w-24 shrink-0 text-ink-muted">Alamat</dt>
              <dd className="text-ink min-w-0 break-words">{address || '—'}</dd>
            </div>
            <div className="flex gap-2.5">
              <dt className="w-24 shrink-0 text-ink-muted">FDT / FAT</dt>
              <dd className="font-code text-ink min-w-0 break-words tabular-nums">
                {fdtFatText}
              </dd>
            </div>
            <div className="flex gap-2.5">
              <dt className="w-24 shrink-0 text-ink-muted">Kategori</dt>
              <dd className="text-ink min-w-0 break-words">{category || '—'}</dd>
            </div>
            <div className="flex gap-2.5">
              <dt className="w-24 shrink-0 text-ink-muted">Kontraktor</dt>
              <dd className="text-ink min-w-0 break-words">{contractor || '—'}</dd>
            </div>
            <div className="flex gap-2.5">
              <dt className="w-24 shrink-0 text-ink-muted">Installer</dt>
              <dd className="text-ink min-w-0 break-words">{installer || 'Belum ditugaskan'}</dd>
            </div>
            <div className="flex gap-2.5 items-center">
              <dt className="w-24 shrink-0 text-ink-muted">Telepon</dt>
              <dd className="min-w-0">
                {phone ? (
                  <a
                    href={`tel:${phone}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 font-code text-primary hover:underline tabular-nums min-h-[32px]"
                  >
                    <Phone className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />
                    <span>{phone}</span>
                  </a>
                ) : (
                  <span className="text-ink-muted">—</span>
                )}
              </dd>
            </div>
            {extraDetailFields.map((field) => (
              <div key={field.label} className="flex gap-2.5">
                <dt className="w-24 shrink-0 text-ink-muted">{field.label}</dt>
                <dd
                  className={`text-ink min-w-0 break-words ${
                    field.mono ? 'font-code tabular-nums' : ''
                  }`}
                >
                  {field.value}
                </dd>
              </div>
            ))}
          </dl>

          {actions && (
            <div
              className="pt-2.5 border-t border-border flex flex-wrap items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {actions}
            </div>
          )}
          </div>
        </div>
      </div>
    </article>
  );
}
