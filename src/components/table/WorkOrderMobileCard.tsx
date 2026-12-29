import { memo, type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, Phone } from 'lucide-react';
import { StatusText } from '../StatusText';
import { CollapsiblePanel } from '../ui/CollapsiblePanel';

export interface MobileCardDetailField {
  label: string;
  value: ReactNode;
  mono?: boolean;
}

export interface WorkOrderMobileCardPrimaryAction {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
  title?: string;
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
  // Prominent floating circular primary action (strictly separate from expand/collapse)
  primaryAction?: WorkOrderMobileCardPrimaryAction;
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
  // Optional secondary actions rendered inside expanded detail tray
  actions?: ReactNode;
  // Compact secondary actions rendered in the bottom row of the lower tray (visible when collapsed)
  footerActions?: ReactNode;
  // Optional loading skeleton state
  loading?: boolean;
}

export function WorkOrderMobileCardSkeleton() {
  return (
    <div
      className="wo-mobile-card neu-card-wo space-y-3"
      aria-hidden="true"
    >
      <div className="h-[72px] rounded-[12px] skeleton-shimmer" />
      <div className="h-[92px] rounded-[14px] skeleton-shimmer" />
      <div className="h-[44px] rounded-[12px] skeleton-shimmer" />
    </div>
  );
}

export const WorkOrderMobileCard = memo(function WorkOrderMobileCard({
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
  primaryAction,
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
  const hasTopStrip = Boolean(revisionTag || overdueText || topMeta);

  // Concise meta line: ID · Date (when available)
  const heroMetaParts = [
    customerId ? `ID: ${customerId}` : 'ID: —',
    scheduledDate || undefined,
  ].filter(Boolean);

  // Location header: avoid repeating the same string on both lines
  const trayLocationTitle = address?.trim() || (area ? `Area ${area}` : 'Alamat belum tersedia');
  const defaultTraySub =
    address?.trim() && area
      ? `Area ${area}${category ? ` · ${category}` : ''}`
      : category || contractor || (customerId ? `ID ${customerId}` : '—');
  const resolvedTraySub =
    subtitle && subtitle.trim() && subtitle.trim() !== trayLocationTitle
      ? subtitle.trim()
      : defaultTraySub;

  const thirdMetricLabel = contractor && !installer ? 'Kontraktor' : 'Installer';
  const thirdMetricValue = installer || contractor || 'Belum ada';

  return (
    <article
      data-selected={selected ? 'true' : undefined}
      className={`wo-mobile-card neu-card-wo space-y-3 ${
        selected ? 'wo-mobile-card-selected' : ''
      }`}
    >
      {/* Header — Neumorphic #ECE9F6, WO number bold #6D28D9, inset status badge, 2px divider */}
      <div className="neu-card-header flex-col items-stretch gap-2">
        {hasTopStrip && (
          <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1 text-[11px] font-semibold tracking-wide">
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

        <div className="flex items-start justify-between gap-2.5 min-w-0">
          <div className="flex items-start gap-2.5 min-w-0 flex-1">
            {selectable && (
              <label
                className={`mt-0.5 shrink-0 inline-flex items-center justify-center min-w-[44px] min-h-[44px] -ml-2 -my-1.5 rounded-[10px] ${
                  selectDisabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
                }`}
                onClick={(e) => e.stopPropagation()}
              >
                <span className="wo-card-check-box inline-flex items-center justify-center w-6 h-6 rounded-[8px] border-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface)] shadow-[var(--neu-shadow-inset-sm)]">
                  <input
                    type="checkbox"
                    disabled={selectDisabled}
                    checked={selected}
                    onChange={() => onToggleSelect?.()}
                    aria-label={selectAriaLabel ?? `Pilih ${ticketCode}`}
                    className="w-4 h-4 accent-primary dark:accent-[#6D28D9] disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                  />
                </span>
              </label>
            )}

            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-code text-[15.5px] sm:text-[16.5px] font-bold tracking-tight text-primary dark:text-[#C4B5FD] tabular-nums leading-snug break-all sm:truncate">
                {ticketCode || '—'}
              </p>
              <p className="font-display text-[13.5px] sm:text-[14.5px] font-semibold text-ink leading-snug line-clamp-2 break-words">
                {customerName || '—'}
              </p>
              <p className="text-[11.5px] text-ink-secondary tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {heroMetaParts.map((part, idx) => (
                  <span key={`${part}-${idx}`} className="inline-flex items-center gap-1.5 min-w-0">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span className="truncate">{part}</span>
                  </span>
                ))}
              </p>
            </div>
          </div>

          {/* Inset status badge reusing centralized StatusText */}
          <div className="neu-inset-badge max-w-[46%]">
            <StatusText
              status={status}
              size="compact"
              className="border-transparent bg-transparent shadow-none backdrop-blur-none"
            />
          </div>
        </div>
      </div>

      {/* Location + Framed Recessed Summary Box with 1.5px column dividers */}
      <div className="space-y-3 min-w-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex-1 min-w-0 space-y-0.5">
            <p className="font-display text-[13px] font-semibold text-ink leading-snug line-clamp-2 break-words">
              {trayLocationTitle}
            </p>
            <p className="text-[11.5px] text-ink-secondary line-clamp-1 break-words">
              {resolvedTraySub}
            </p>
          </div>

          {/* Floating Circular Primary Action Button */}
          {primaryAction && (
            <button
              type="button"
              disabled={primaryAction.disabled}
              onClick={(e) => {
                e.stopPropagation();
                primaryAction.onClick();
              }}
              aria-label={primaryAction.ariaLabel ?? primaryAction.label}
              title={primaryAction.title ?? primaryAction.label}
              className="wo-ticket-action-circle inline-flex items-center justify-center shrink-0 self-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary dark:focus-visible:outline-[#6D28D9] disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {primaryAction.icon ?? <ArrowUpRight className="w-5 h-5" strokeWidth={2.2} />}
            </button>
          )}
        </div>

        <div className="neu-summary-box neu-summary-box-grid-3">
          <div className="neu-summary-cell">
            <p className="text-[10.5px] font-medium text-ink-muted truncate">Slot</p>
            <p className="mt-0.5 text-[12px] font-bold text-ink tabular-nums truncate">
              {slotTime || '—'}
            </p>
          </div>
          <div className="neu-summary-cell">
            <p className="text-[10.5px] font-medium text-ink-muted truncate">Area</p>
            <p className="mt-0.5 text-[12px] font-bold text-ink truncate">
              {area || '—'}
            </p>
          </div>
          <div className="neu-summary-cell">
            <p className="text-[10.5px] font-medium text-ink-muted truncate">{thirdMetricLabel}</p>
            <p className="mt-0.5 text-[12px] font-bold text-ink truncate">
              {thirdMetricValue}
            </p>
          </div>
        </div>

        {extraMeta && (
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-ink-secondary tabular-nums">
            {extraMeta}
          </div>
        )}
      </div>

      {/* Expand Toggle Button — 44px height, raised when closed, inset when open */}
      <div className="space-y-2.5" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          onClick={onToggleExpand}
          aria-expanded={expanded}
          className="neu-expand-btn"
        >
          <span>{expanded ? 'Sembunyikan detail' : 'Info lainnya'}</span>
          <ChevronDown
            data-open={expanded ? 'true' : 'false'}
            className="accordion-chevron w-4 h-4 shrink-0"
            strokeWidth={2.2}
          />
        </button>

        {footerActions && (
          <div className="flex flex-wrap items-center justify-end gap-2">
            {footerActions}
          </div>
        )}
      </div>

      {/* Integrated Expanded Detail Extension */}
      <CollapsiblePanel open={expanded} lazyMount>
        <div className="wo-ticket-detail-tray px-4 py-3.5 space-y-3">
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2.5 text-[12px]">
            <div className="flex gap-2.5 sm:col-span-2">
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
            <div className="flex gap-2.5">
              <dt className="w-24 shrink-0 text-ink-muted">Slot</dt>
              <dd className="text-ink min-w-0 break-words tabular-nums">{slotTime || '—'}</dd>
            </div>
            <div className="flex gap-2.5">
              <dt className="w-24 shrink-0 text-ink-muted">Area</dt>
              <dd className="text-ink min-w-0 break-words">{area || '—'}</dd>
            </div>
            <div className="flex gap-2.5 items-center sm:col-span-2">
              <dt className="w-24 shrink-0 text-ink-muted">Telepon</dt>
              <dd className="min-w-0">
                {phone ? (
                  <a
                    href={`tel:${phone}`}
                    onClick={(e) => e.stopPropagation()}
                    className="inline-flex items-center gap-1.5 font-code text-primary hover:underline tabular-nums min-h-[44px]"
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
              className="pt-2.5 neu-card-divider-thin flex flex-wrap items-center gap-2"
              onClick={(e) => e.stopPropagation()}
            >
              {actions}
            </div>
          )}
        </div>
      </CollapsiblePanel>
    </article>
  );
});

