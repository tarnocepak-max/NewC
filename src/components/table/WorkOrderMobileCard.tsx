import { type ReactNode } from 'react';
import { ArrowUpRight, ChevronDown, Phone } from 'lucide-react';
import { StatusText } from '../StatusText';
import { Button } from '../ui/Button';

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
      className="wo-mobile-card p-3 space-y-2.5"
      aria-hidden="true"
    >
      <div className="h-[112px] rounded-[18px] skeleton-shimmer" />
      <div className="h-[138px] rounded-[18px] skeleton-shimmer" />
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
  const hasTopStrip = Boolean(selectable || revisionTag || overdueText || topMeta);

  // Layer 2 concise meta line: ID · Date (when available)
  const heroMetaParts = [
    customerId ? `ID: ${customerId}` : 'ID: —',
    scheduledDate || undefined,
  ].filter(Boolean);

  // Layer 3 location header: avoid repeating the same string on both lines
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
      className={`wo-mobile-card p-3 space-y-2.5 overflow-hidden ${
        selected ? 'wo-mobile-card-selected' : ''
      }`}
    >
      {/* LAYER 2 — Deep Brand Purple WO Hero Surface */}
      <div className="relative">
        {selectable && (
          <label
            className={`absolute top-1.5 left-1.5 z-20 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-[12px] ${
              selectDisabled ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
            }`}
            onClick={(e) => e.stopPropagation()}
          >
            <span className="inline-flex items-center justify-center w-7 h-7 rounded-[9px] bg-white/95 border border-white shadow-[0_2px_8px_rgba(16,9,32,0.3)]">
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

        <div
          className={`wo-ticket-hero px-4 py-4 text-white flex flex-col justify-between gap-3.5 ${
            hasTopStrip ? 'min-h-[120px]' : 'min-h-[104px]'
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

          <div className="flex items-end justify-between gap-3 min-w-0">
            <div className="min-w-0 flex-1 space-y-1">
              <p className="font-code text-[16px] sm:text-[17px] font-bold tracking-tight text-white tabular-nums leading-snug break-all sm:truncate">
                {ticketCode || '—'}
              </p>
              <p className="font-display text-[14.5px] sm:text-[15.5px] font-semibold text-white/95 leading-snug line-clamp-2 break-words">
                {customerName || '—'}
              </p>
              <p className="text-[11.5px] text-white/75 tabular-nums flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                {heroMetaParts.map((part, idx) => (
                  <span key={`${part}-${idx}`} className="inline-flex items-center gap-1.5 min-w-0">
                    {idx > 0 && <span aria-hidden="true">·</span>}
                    <span className="truncate">{part}</span>
                  </span>
                ))}
              </p>
            </div>

            {/* Frosted glass status capsule reusing centralized StatusText */}
            <div className="wo-ticket-status-glass shrink-0 max-w-[46%] rounded-full px-1 py-1 flex items-center">
              <StatusText
                status={status}
                size="compact"
                className="border-transparent bg-transparent shadow-none backdrop-blur-none"
              />
            </div>
          </div>
        </div>
      </div>

      {/* LAYER 3 — Recessed Lower Information Surface */}
      <div className="wo-ticket-tray px-4 py-3.5 space-y-3 min-w-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="min-w-0 space-y-0.5">
              <p className="font-display text-[13.5px] font-semibold text-ink leading-snug line-clamp-2 break-words">
                {trayLocationTitle}
              </p>
              <p className="text-[12px] text-ink-secondary line-clamp-1 break-words">
                {resolvedTraySub}
              </p>
            </div>

            <div className="border-t border-border/80 pt-2.5 grid grid-cols-3 gap-2 min-w-0">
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
                <p className="text-[12px] font-semibold text-ink truncate">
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

          {/* Floating Circular Primary Action Button (distinct from expand/collapse) */}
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
              className="wo-ticket-action-circle sm:w-[52px] sm:h-[52px] inline-flex items-center justify-center shrink-0 self-center cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {primaryAction.icon ?? <ArrowUpRight className="w-5 h-5" strokeWidth={2.2} />}
            </button>
          )}
        </div>

        {/* Compact Secondary Action Row — always visible on collapsed cards */}
        <div
          className="border-t border-border/80 pt-2.5 flex flex-wrap items-center justify-between gap-2"
          onClick={(e) => e.stopPropagation()}
        >
          <Button
            variant="soft"
            size="sm"
            glow={false}
            onClick={onToggleExpand}
            aria-expanded={expanded}
            rightIcon={
              <ChevronDown
                data-open={expanded ? 'true' : 'false'}
                className="accordion-chevron w-3.5 h-3.5 shrink-0"
                strokeWidth={2.2}
              />
            }
          >
            {expanded ? 'Tutup' : 'Rincian'}
          </Button>

          {footerActions && (
            <div className="flex flex-wrap items-center gap-2">
              {footerActions}
            </div>
          )}
        </div>
      </div>

      {/* Integrated Expanded Detail Extension (stays inside Layer 1 outer shell) */}
      <div
        data-open={expanded ? 'true' : 'false'}
        aria-hidden={!expanded}
        className="accordion-panel"
      >
        <div className="accordion-panel-inner">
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
                      className="inline-flex items-center gap-1.5 font-code text-primary hover:underline tabular-nums min-h-[40px]"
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
    </article>
  );
}
