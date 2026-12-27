import { type ReactNode } from 'react';
import { ChevronDown, Phone } from 'lucide-react';
import { StatusText } from '../StatusText';

export interface MobileCardDetailField {
  label: string;
  value: ReactNode;
  mono?: boolean;
}

export interface WorkOrderMobileCardProps {
  ticketCode: string;
  status: string;
  customerName: string;
  customerId?: string;
  slotTime?: string;
  area?: string;
  scheduledDate?: string;
  overdueText?: string;
  revisionTag?: boolean;
  topMeta?: ReactNode;
  extraMeta?: ReactNode;
  subtitle?: string;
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
  // Optional always-visible footer actions rendered below the tray
  footerActions?: ReactNode;
  // Optional loading skeleton state
  loading?: boolean;
}

export function WorkOrderMobileCardSkeleton() {
  return (
    <div
      className="wo-mobile-card p-2.5 space-y-2.5"
      aria-hidden="true"
    >
      <div className="h-[96px] rounded-[16px] skeleton-shimmer" />
      <div className="h-[92px] rounded-[16px] skeleton-shimmer" />
    </div>
  );
}

export function WorkOrderMobileCard({
  ticketCode,
  status,
  customerName,
  customerId,
  slotTime,
  area,
  scheduledDate,
  overdueText,
  revisionTag = false,
  topMeta,
  extraMeta,
  subtitle,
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
  footerActions,
  loading = false,
}: WorkOrderMobileCardProps) {
  if (loading) {
    return <WorkOrderMobileCardSkeleton />;
  }

  const fdtFatText = [fdtCode, fatCode].filter(Boolean).join(' / ') || '—';
  const hasTopStrip = Boolean(selectable || revisionTag || overdueText || topMeta);
  const traySubtitle = subtitle ?? address ?? (area ? `Area ${area}` : '—');
  const thirdMetricLabel = scheduledDate ? 'Jadwal' : 'Installer';
  const thirdMetricValue = scheduledDate || installer || 'Belum ada';

  return (
    <article
      className={`wo-mobile-card p-2.5 space-y-2.5 overflow-hidden ${
        selected ? 'wo-mobile-card-selected' : ''
      }`}
    >
      {/* Primary interactive surface matching Image 1: dark hero inset + soft recessed tray */}
      <div className="relative space-y-2.5">
        {selectable && (
          <label
            className={`absolute top-1.5 left-1.5 z-20 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[12px] ${
              selectDisabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] bg-white/90 border border-white shadow-[0_2px_8px_rgba(15,8,30,0.28)]">
              <input
                type="checkbox"
                disabled={selectDisabled}
                checked={selected}
                onChange={() => onToggleSelect?.()}
                aria-label={selectAriaLabel ?? `Pilih ${ticketCode}`}
                className="w-4 h-4 accent-primary disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              />
            </span>
          </label>
        )}

        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="w-full text-left space-y-2.5 cursor-pointer rounded-[16px] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          {/* Upper Dark Inset Hero Panel (Image 1 upper panel) */}
          <div
            className={`wo-ticket-hero px-3.5 py-3.5 text-white flex flex-col justify-between gap-3 ${
              hasTopStrip ? 'min-h-[104px]' : 'min-h-[88px]'
            }`}
          >
            {hasTopStrip && (
              <div
                className={`flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-[11px] font-semibold tracking-wide min-h-[24px] ${
                  selectable ? 'pl-11' : ''
                }`}
              >
                {revisionTag && (
                  <span className="px-2 py-0.5 rounded-full bg-[#fed7aa]/95 text-[#9a3412] font-bold">
                    Revisi
                  </span>
                )}
                {overdueText && (
                  <span className="px-2 py-0.5 rounded-full bg-[#fecaca]/95 text-[#991b1b] font-bold tabular-nums">
                    {overdueText}
                  </span>
                )}
                {topMeta}
              </div>
            )}

            <div className="flex items-end justify-between gap-2.5 min-w-0">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-code text-[15px] font-bold tracking-tight text-white tabular-nums truncate">
                  {ticketCode || '—'}
                </p>
                <p className="font-code text-[11.5px] text-white/80 tabular-nums truncate">
                  {customerId ? `ID: ${customerId}` : 'ID: —'}
                </p>
              </div>

              {/* Frosted glass status capsule using centralized StatusText */}
              <div className="shrink-0 max-w-[52%] rounded-full bg-white/92 backdrop-blur-md px-1 py-1 border border-white shadow-[0_6px_16px_-6px_rgba(15,8,30,0.45)] flex items-center">
                <StatusText
                  status={status}
                  size="compact"
                  className="border-transparent bg-transparent shadow-none backdrop-blur-none"
                />
              </div>
            </div>
          </div>

          {/* Lower Recessed Neumorphic Tray (Image 1 lower tray) */}
          <div className="wo-ticket-tray px-3.5 py-3 flex items-center gap-3 min-w-0">
            <div className="flex-1 min-w-0 space-y-2.5">
              <div className="min-w-0 space-y-0.5">
                <p className="font-display text-[14px] font-semibold text-ink truncate">
                  {customerName || '—'}
                </p>
                <p className="text-[12px] text-ink-secondary line-clamp-1 break-words">
                  {traySubtitle || '—'}
                </p>
              </div>

              <div className="border-t border-border/85 pt-2 grid grid-cols-3 gap-2 min-w-0">
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink tabular-nums truncate">
                    {slotTime || '—'}
                  </p>
                  <p className="text-[10.5px] text-ink-muted truncate">Slot</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink truncate">
                    {area || '—'}
                  </p>
                  <p className="text-[10.5px] text-ink-muted truncate">Area</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[12px] font-semibold text-ink tabular-nums truncate">
                    {thirdMetricValue}
                  </p>
                  <p className="text-[10.5px] text-ink-muted truncate">{thirdMetricLabel}</p>
                </div>
              </div>

              {extraMeta && (
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-secondary tabular-nums pt-0.5">
                  {extraMeta}
                </div>
              )}
            </div>

            {/* Raised Circular Expand/Collapse Button (Image 1 right circular control) */}
            <span
              className={`wo-ticket-action-circle inline-flex items-center justify-center shrink-0 ${
                expanded ? 'text-primary' : 'text-ink-secondary'
              }`}
              aria-hidden="true"
            >
              <ChevronDown
                data-open={expanded ? 'true' : 'false'}
                className="accordion-chevron w-[18px] h-[18px]"
                strokeWidth={2.2}
              />
            </span>
          </div>
        </button>
      </div>

      {/* Expanded detail section */}
      <div
        data-open={expanded ? 'true' : 'false'}
        aria-hidden={!expanded}
        className="accordion-panel"
      >
        <div className="accordion-panel-inner">
          <div className="rounded-[16px] border border-border/80 bg-canvas/75 px-3.5 py-3 space-y-3">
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
                      className="inline-flex items-center gap-1.5 font-code text-primary hover:underline tabular-nums min-h-[36px]"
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
                className="pt-2.5 border-t border-border/80 flex flex-wrap items-center gap-2"
                onClick={(e) => e.stopPropagation()}
              >
                {actions}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Optional always-visible footer actions (e.g., WorkOrderTable Detail WO & Reschedule) */}
      {footerActions && (
        <div
          className="px-0.5 pt-0.5 flex flex-wrap items-center gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          {footerActions}
        </div>
      )}
    </article>
  );
}
