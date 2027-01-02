import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { CollapsibleCard, CollapsiblePanel } from '../ui/CollapsiblePanel';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CalendarClock,
  Camera,
  Check,
  ChevronDown,
  Clock,
  Copy,
  FileText,
  History,
  ImageOff,
  Lock,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Tag,
  UserCheck,
  ZoomIn,
} from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB, formatOverdueDuration } from '../../lib/date';
import { STREET_ALT_LABEL, STREET_ALT_PLACEHOLDER, normalizeStreetAlt } from '../../lib/workOrders';
import {
  buildReportSessions,
  getDefaultExpandedSessionKeys,
  type ReportSessionItem,
} from '../../lib/reportSessions';
import {
  WO_STATUS_LABELS,
  normalizeWoStatusFilter,
  type WoStatus,
} from '../../lib/woStatus';
import {
  fetchWoEvents,
  fetchWoHistoryReportBundle,
  fetchWoPhotos,
  type WoHistoryReportBundle,
} from '../../lib/workOrderDetails';
import type {
  DetailFetchResult,
  VerificationRecord,
  WoEventRecord,
  WoPhotoRecord,
  WoReportRecord,
  WorkOrderRow,
} from '../../types/app';
import { StatusText } from '../StatusText';
import { Badge, Button, Card, EmptyState, LoadingSkeleton, Modal } from '../ui';
import { FloatingTopBar, TopBarButton } from '../FloatingTopBar';
import { getWoStatusMeta } from '../installer/detail/woDetailUtils';
import { useLazyWoSection } from './useLazyWoSection';

/* =========================================================================
 * Helper: Notice terisolasi untuk error / unconfigured / table_missing
 * ========================================================================= */
function SectionNotice({
  result,
  onRetry,
}: {
  result: DetailFetchResult<unknown>;
  onRetry: () => void;
}) {
  const title =
    result.state === 'table_missing'
      ? 'Tabel detail belum tersedia'
      : result.state === 'error'
        ? 'Gagal memuat data'
        : 'Belum terhubung';

  return (
    <div
      role="alert"
      className="rounded-[14px] border border-status-cancel-border bg-status-cancel-bg/70 px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[12.5px]"
    >
      <div className="flex items-start gap-2.5 min-w-0">
        <AlertCircle className="w-4 h-4 text-status-cancel shrink-0 mt-0.5" strokeWidth={1.85} />
        <div className="min-w-0 space-y-0.5">
          <p className="font-semibold text-status-cancel">{title}</p>
          <p className="text-ink-secondary break-words leading-relaxed">{result.message}</p>
        </div>
      </div>
      <Button
        variant="secondary"
        size="sm"
        onClick={onRetry}
        leftIcon={<RefreshCw className="w-3.5 h-3.5 shrink-0" strokeWidth={1.75} />}
        className="self-start sm:self-center"
      >
        Coba Lagi
      </Button>
    </div>
  );
}

/* =========================================================================
 * Header Tetap (Fixed Header) — Pola WoDetailHeader, max-w-[1240px]
 * ========================================================================= */
interface TicketDetailHeaderProps {
  order: WorkOrderRow;
  copied: boolean;
  copyError: boolean;
  onCopySummary: () => void;
  onBack: () => void;
  title?: string;
  subtitle?: ReactNode;
  backAriaLabel?: string;
  extraActions?: ReactNode;
  compactCopyOnMobile?: boolean;
  stickyMode?: 'fixed' | 'inline';
  surfaceVariant?: 'default' | 'fullview';
}

export function TicketDetailHeader({
  order,
  copied,
  copyError,
  onCopySummary,
  onBack,
  title = 'Detail Tiket',
  subtitle,
  backAriaLabel = 'Kembali ke daftar tiket',
  extraActions,
  compactCopyOnMobile = false,
  stickyMode = 'fixed',
  surfaceVariant = 'default',
}: TicketDetailHeaderProps) {
  const isFullview = surfaceVariant === 'fullview';
  return (
    <FloatingTopBar
      position={stickyMode === 'inline' ? 'sticky' : 'fixed'}
      wrapperClassName={stickyMode === 'inline' ? 'relative !z-sticky-header pb-2' : ''}
      innerMaxWidthClassName="max-w-[1240px] mx-auto w-full"
      innerClassName="gap-2.5"
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1 overflow-visible">
        <TopBarButton
          onClick={onBack}
          aria-label={backAriaLabel}
          title={backAriaLabel}
        >
          <ArrowLeft className="w-[19px] h-[19px]" strokeWidth={1.85} />
        </TopBarButton>

        <div className="min-w-0 flex-1">
          <h1
            className={`font-display text-[14px] sm:text-[15px] font-semibold text-ink leading-tight truncate ${
              isFullview ? 'dark:text-[#F4EEFF]' : ''
            }`}
          >
            {title}
          </h1>
          {subtitle ?? (
            <p
              className={`text-[11.5px] text-ink-secondary leading-tight truncate tabular-nums ${
                isFullview ? 'dark:text-[#C8BCDD]' : ''
              }`}
            >
              <span
                className={`font-code font-semibold text-primary ${
                  isFullview ? 'dark:text-[#DAB9FF]' : ''
                }`}
              >
                {order.ticketCode || '—'}
              </span>
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 overflow-visible">
        {extraActions}
        <TopBarButton
          fitContent
          onClick={onCopySummary}
          aria-label={copied ? 'Ringkasan tersalin' : 'Salin ringkasan tiket'}
          title={copied ? 'Ringkasan tersalin' : 'Salin ringkasan'}
          className={`${compactCopyOnMobile ? 'px-0 sm:px-3 sm:gap-1.5' : 'px-3 gap-1.5'} text-[12px] font-semibold whitespace-nowrap ${
            copied
              ? '!bg-status-done-bg !border-status-done-border !text-status-done'
              : copyError
                ? '!bg-status-cancel-bg !border-status-cancel-border !text-status-cancel'
                : ''
          }`}
        >
          {copied ? (
            <Check className="w-4 h-4 text-status-done shrink-0" strokeWidth={2} />
          ) : (
            <Copy className="w-4 h-4 text-primary shrink-0" strokeWidth={1.85} />
          )}
          <span className="hidden sm:inline">
            {copied ? 'Tersalin' : copyError ? 'Gagal Salin' : 'Salin Ringkasan'}
          </span>
          {compactCopyOnMobile ? (
            <span className="sr-only sm:hidden">{copied ? 'Tersalin' : 'Salin'}</span>
          ) : (
            <span className="sm:hidden">{copied ? 'Tersalin' : 'Salin'}</span>
          )}
        </TopBarButton>
      </div>
    </FloatingTopBar>
  );
}

/* =========================================================================
 * Banner Overdue
 * ========================================================================= */
export function TicketOverdueBanner({
  overdueDays,
  scheduledAt,
}: {
  overdueDays: number;
  scheduledAt: string | null;
}) {
  if (overdueDays <= 0) return null;

  return (
    <div
      role="status"
      className="rounded-[14px] border border-status-cancel-border bg-status-cancel-bg px-3.5 py-2.5 text-[12.5px] text-status-cancel flex items-center gap-2.5"
    >
      <AlertTriangle className="w-4 h-4 shrink-0" strokeWidth={2} />
      <p className="font-medium tabular-nums leading-snug">
        Overdue <span className="font-bold">{formatOverdueDuration(overdueDays)}</span> dari
        jadwal {formatDateWIB(scheduledAt)}
      </p>
    </div>
  );
}

/* =========================================================================
 * Kartu Ringkasan WO — Pola WoSummaryCard, responsif desktop
 * ========================================================================= */
interface TicketSummaryCardProps {
  order: WorkOrderRow;
  extraBadges?: ReactNode;
  actions?: ReactNode;
  footerContent?: ReactNode;
  surfaceVariant?: 'default' | 'fullview';
}

export function TicketSummaryCard({
  order,
  extraBadges,
  actions,
  footerContent,
  surfaceVariant = 'default',
}: TicketSummaryCardProps) {
  const isFullview = surfaceVariant === 'fullview';
  const statusMeta = getWoStatusMeta(order);
  const mitraArea = [order.contractor, order.area].filter(Boolean).join(' · ');

  const summaryItems: Array<{
    label: string;
    value: string;
    icon: typeof Calendar;
    mono?: boolean;
  }> = [
    { label: 'Jadwal (WIB)', value: formatDateWIB(order.scheduledAt), icon: Calendar, mono: true },
    { label: 'Slot Waktu', value: order.slotTime || '—', icon: Clock, mono: true },
    { label: 'Kategori', value: order.serviceType || '—', icon: Tag },
    { label: 'Sumber', value: order.source || '—', icon: FileText },
    { label: 'Kontraktor', value: order.contractor || '—', icon: UserCheck },
    { label: 'Installer', value: order.installer || '—', icon: UserCheck },
    { label: 'ID Pelanggan', value: order.customerId || '—', icon: Tag, mono: true },
    {
      label: 'Diperbarui (WIB)',
      value: formatDateTimeWIB(order.updatedAt),
      icon: Clock,
      mono: true,
    },
  ];

  return (
    <Card
      as="section"
      aria-label="Ringkasan Work Order"
      padding="md"
      radius="md"
      className={isFullview ? 'mj-wo-fullview-summary space-y-4' : 'space-y-4'}
    >
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Badge variant={statusMeta.variant} dot={statusMeta.showDot} size="default">
              {statusMeta.label}
            </Badge>
            {statusMeta.revision && statusMeta.variant !== 'neon-revision' && (
              <Badge
                variant="neon-revision"
                size="default"
                dot
                icon={<RotateCcw className="w-3 h-3" strokeWidth={2} />}
              >
                Revisi
              </Badge>
            )}
            {statusMeta.locked && (
              <Badge
                variant="neon-neutral"
                size="default"
                icon={<Lock className="w-3 h-3" strokeWidth={2} />}
              >
                Terkunci
              </Badge>
            )}
            {extraBadges}
          </div>

          <div>
            <p
              className={`font-code font-bold text-primary tracking-tight tabular-nums break-all leading-tight ${
                isFullview
                  ? 'text-[24px] sm:text-[28px] dark:text-[#DAB9FF]'
                  : 'text-[22px] sm:text-[26px]'
              }`}
            >
              {order.ticketCode || '—'}
            </p>
            {mitraArea && (
              <p
                className={`text-[13px] font-medium text-ink-secondary mt-0.5 ${
                  isFullview ? 'dark:text-[#C8BCDD]' : ''
                }`}
              >
                {mitraArea}
              </p>
            )}
          </div>
        </div>

        {actions && (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 shrink-0 md:pt-0.5">
            {actions}
          </div>
        )}
      </div>

      <dl
        className={`grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-3 pt-3 border-t border-border ${
          isFullview ? 'dark:border-[#A380FE]/22' : ''
        }`}
      >
        {summaryItems.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="min-w-0 space-y-0.5">
              <dt
                className={`text-[11px] font-medium text-ink-secondary flex items-center gap-1.5 ${
                  isFullview ? 'dark:text-[#C8BCDD]' : ''
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 text-primary shrink-0 ${
                    isFullview ? 'dark:text-[#DAB9FF]' : ''
                  }`}
                  strokeWidth={1.75}
                />
                <span className="truncate">{item.label}</span>
              </dt>
              <dd
                className={`text-[13px] font-semibold text-ink break-words ${
                  item.mono ? 'font-code tabular-nums' : ''
                } ${isFullview ? 'dark:text-[#F4EEFF]' : ''}`}
              >
                {item.value}
              </dd>
            </div>
          );
        })}
      </dl>

      {footerContent}
    </Card>
  );
}

/* =========================================================================
 * Collapsible Section Wrapper — Pola WoTechnicalSection / WoEvidenceSection
 * ========================================================================= */
export interface CollapsibleCardSectionProps {
  id: string;
  ariaLabel: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  metaRight?: ReactNode;
  open: boolean;
  onToggle: (open: boolean) => void;
  detailsRef?: React.RefObject<HTMLElement | null>;
  className?: string;
  headerClassName?: string;
  bodyClassName?: string;
  children: ReactNode;
}

export function CollapsibleCardSection({
  id,
  ariaLabel,
  title,
  subtitle,
  icon,
  metaRight,
  open,
  onToggle,
  detailsRef,
  className = '',
  headerClassName,
  bodyClassName,
  children,
}: CollapsibleCardSectionProps) {
  return (
    <CollapsibleCard
      id={id}
      ariaLabel={ariaLabel}
      title={title}
      subtitle={subtitle}
      icon={icon}
      metaRight={metaRight}
      open={open}
      onToggle={onToggle}
      containerRef={detailsRef}
      lazyMount
      className={className}
      headerClassName={headerClassName}
      bodyClassName={bodyClassName}
    >
      {children}
    </CollapsibleCard>
  );
}

/* =========================================================================
 * Informasi Teknis & Detail Tiket Lengkap (Read-Only)
 * ========================================================================= */
export function TicketTechnicalSection({
  order,
  surfaceVariant = 'default',
}: {
  order: WorkOrderRow;
  surfaceVariant?: 'default' | 'fullview';
}) {
  const isFullview = surfaceVariant === 'fullview';
  const [open, setOpen] = useState(true);
  const phoneValues = [order.phone1, order.phone2, order.phone3].filter(Boolean);

  const fields: Array<{
    label: string;
    value: string;
    mono?: boolean;
    full?: boolean;
    multiline?: boolean;
    isPlaceholder?: boolean;
  }> = [
    { label: 'WO Number', value: order.ticketCode || '—', mono: true },
    { label: 'Sumber', value: order.source || '—' },
    { label: 'Kategori', value: order.serviceType || '—' },
    { label: 'Jadwal (WIB)', value: formatDateWIB(order.scheduledAt), mono: true },
    { label: 'Slot Waktu', value: order.slotTime || '—', mono: true },
    { label: 'Cluster', value: order.clusterName || '—' },
    { label: 'Area', value: order.area || '—' },
    { label: 'FDT Code', value: order.fdtCode || '—', mono: true },
    { label: 'FAT Code', value: order.fatCode || '—', mono: true },
    { label: 'Kontraktor', value: order.contractor || '—' },
    { label: 'Installer', value: order.installer || '—' },
    {
      label: 'Telepon',
      value: phoneValues.length > 0 ? phoneValues.join(' · ') : '—',
      mono: true,
    },
    { label: 'Alamat Utama', value: order.address || '—', full: true },
    {
      label: STREET_ALT_LABEL,
      value: normalizeStreetAlt(order.streetAlt) ?? STREET_ALT_PLACEHOLDER,
      full: true,
      multiline: true,
      isPlaceholder: !normalizeStreetAlt(order.streetAlt),
    },
  ];

  const filledCount = fields.filter((f) => f.value && f.value !== '—' && !f.isPlaceholder).length;

  return (
    <CollapsibleCardSection
      id="section-technical"
      ariaLabel="Informasi Teknis dan Data Tiket"
      title="Informasi Teknis"
      subtitle="Data jaringan FDT/FAT, kategori layanan, alamat lengkap, dan penugasan."
      icon={<SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />}
      open={open}
      onToggle={setOpen}
      className={
        isFullview
          ? 'dark:[--color-card:#1B1629] dark:[--color-border:#6B57A0] dark:[--color-ink:#F4EEFF] dark:[--color-ink-secondary:#C8BCDD] dark:[--color-ink-muted:#9B8CB5] dark:[--color-selected:#281D42] dark:[--color-secondary:#231C35] dark:[--color-primary:#DAB9FF] dark:[--shadow-tactile-card:var(--neu-shadow-raised)]'
          : ''
      }
      headerClassName={isFullview ? 'dark:hover:bg-[#241D37]' : undefined}
      bodyClassName={
        isFullview
          ? 'border-t border-border dark:border-[#A380FE]/22 p-4 space-y-4'
          : undefined
      }
      metaRight={
        <span
          className={`font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap ${
            isFullview ? 'dark:text-[#DAB9FF]' : ''
          }`}
        >
          {filledCount}/{fields.length}
        </span>
      }
    >
      {isFullview ? (
        <dl className="mj-wo-fullview-tech-well grid grid-cols-1 sm:grid-cols-2 overflow-hidden">
          {fields.map((field, index) => {
            const isLast = index === fields.length - 1;
            const showRightDivider = !field.full && index % 2 === 0;
            return (
              <div
                key={field.label}
                className={`min-w-0 px-3.5 py-2.5 space-y-0.5 ${
                  field.full ? 'sm:col-span-2' : ''
                } ${
                  isLast ? '' : 'border-b border-border dark:border-[#A380FE]/18'
                } ${
                  showRightDivider ? 'sm:border-r sm:border-border dark:sm:border-[#A380FE]/18' : ''
                }`}
              >
                <dt className="text-[11px] font-medium text-ink-secondary dark:text-[#C8BCDD]">
                  {field.label}
                </dt>
                <dd
                  className={`text-[13px] break-words ${
                    field.isPlaceholder
                      ? 'italic font-normal text-ink-muted dark:text-[#9B8CB5]'
                      : 'font-semibold text-ink dark:text-[#F4EEFF]'
                  } ${field.mono ? 'font-code tabular-nums' : ''} ${
                    field.multiline ? 'whitespace-pre-wrap' : ''
                  }`}
                >
                  {field.value}
                </dd>
              </div>
            );
          })}
        </dl>
      ) : (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-3">
          {fields.map((field) => (
            <div
              key={field.label}
              className={`min-w-0 rounded-[12px] bg-secondary/45 border border-border px-3 py-2.5 space-y-0.5 ${
                field.full ? 'sm:col-span-2' : ''
              }`}
            >
              <dt className="text-[11px] font-medium text-ink-secondary">{field.label}</dt>
              <dd
                className={`text-[13px] break-words ${
                  field.isPlaceholder
                    ? 'italic font-normal text-ink-muted'
                    : 'font-semibold text-ink'
                } ${field.mono ? 'font-code tabular-nums' : ''} ${
                  field.multiline ? 'whitespace-pre-wrap' : ''
                }`}
              >
                {field.value}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </CollapsibleCardSection>
  );
}

/* =========================================================================
 * Lampiran Foto (Lazy-Loaded + Cache + Fallback + Lightbox)
 * ========================================================================= */
interface TicketPhotosSectionProps {
  orderId: string;
  scrollRoot: HTMLElement | null;
  onSelectPhoto: (photo: WoPhotoRecord) => void;
  surfaceVariant?: 'default' | 'fullview';
}

export function TicketPhotosSection({
  orderId,
  scrollRoot,
  onSelectPhoto,
  surfaceVariant = 'default',
}: TicketPhotosSectionProps) {
  const isFullview = surfaceVariant === 'fullview';
  const [open, setOpen] = useState(true);
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Set<string>>(() => new Set());

  useEffect(() => {
    setBrokenPhotoIds(new Set());
  }, [orderId]);

  const { containerRef, data, loading, hasAttempted, refresh } =
    useLazyWoSection<WoPhotoRecord>({
      sectionKey: 'photos',
      orderId,
      scrollRoot,
      fetcher: fetchWoPhotos,
      isOpen: open,
    });

  const countLabel =
    data?.state === 'ready' ? `${data.items.length} foto` : loading ? 'Memuat...' : 'Lazy';

  return (
    <CollapsibleCardSection
      id="section-photos"
      ariaLabel="Lampiran Foto"
      title="Lampiran Foto"
      subtitle="Bukti dokumentasi lapangan (evidence). Ketuk foto untuk membuka pratinjau penuh."
      icon={<Camera className="w-4 h-4" strokeWidth={1.75} />}
      open={open}
      onToggle={setOpen}
      detailsRef={containerRef}
      className={
        isFullview
          ? 'dark:[--color-card:#1B1629] dark:[--color-border:#6B57A0] dark:[--color-ink:#F4EEFF] dark:[--color-ink-secondary:#C8BCDD] dark:[--color-ink-muted:#9B8CB5] dark:[--color-selected:#281D42] dark:[--color-secondary:#231C35] dark:[--color-primary:#DAB9FF] dark:[--shadow-tactile-card:var(--neu-shadow-raised)]'
          : ''
      }
      headerClassName={isFullview ? 'dark:hover:bg-[#241D37]' : undefined}
      bodyClassName={
        isFullview
          ? 'border-t border-border dark:border-[#A380FE]/22 p-4 space-y-4'
          : undefined
      }
      metaRight={
        <span
          className={`font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap ${
            isFullview ? 'dark:text-[#DAB9FF]' : ''
          }`}
        >
          {countLabel}
        </span>
      }
    >
      <div
        className={`flex items-center justify-between gap-2 pb-2 border-b border-border ${
          isFullview ? 'dark:border-[#A380FE]/22' : ''
        }`}
      >
        <p className={`text-[12px] text-ink-secondary ${isFullview ? 'dark:text-[#C8BCDD]' : ''}`}>
          {data?.state === 'ready'
            ? `${data.items.length} foto ditemukan untuk tiket ini.`
            : 'Dimuat otomatis saat section terlihat.'}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={loading}
          onClick={refresh}
          className={isFullview ? 'dark:[--color-ink:#21152F]' : undefined}
          leftIcon={
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
          }
        >
          Muat Ulang
        </Button>
      </div>

      {loading || !hasAttempted ? (
        <div className="grid grid-cols-2 gap-3">
          <LoadingSkeleton variant="block" heightClass="h-36" ariaLabel="Memuat foto..." />
          <LoadingSkeleton variant="block" heightClass="h-36" ariaLabel="Memuat foto..." />
        </div>
      ) : !data || data.state !== 'ready' ? (
        data ? (
          isFullview ? (
            <div className="dark:[--color-ink:#21152F] dark:[--color-ink-secondary:#4B3F5A]">
              <SectionNotice result={data} onRetry={refresh} />
            </div>
          ) : (
            <SectionNotice result={data} onRetry={refresh} />
          )
        ) : null
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<Camera className="w-5 h-5" strokeWidth={1.75} />}
          title="Belum ada foto"
          description="Belum ada foto yang diunggah untuk tiket ini."
          className={
            isFullview
              ? 'dark:[--color-card:#231C35] dark:[--color-border:rgba(163,128,254,0.24)]'
              : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {data.items.map((photo) => {
            const isBroken = !photo.url || brokenPhotoIds.has(photo.id);
            if (isFullview) {
              return (
                <div
                  key={photo.id}
                  className={`mj-wo-fullview-photo mj-ev-frame mj-ev-frame-primary min-w-0 flex flex-col ${
                    isBroken ? 'mj-ev-frame-error' : ''
                  }`}
                >
                  <button
                    type="button"
                    disabled={isBroken}
                    onClick={() => {
                      if (!isBroken) onSelectPhoto(photo);
                    }}
                    aria-label={
                      isBroken
                        ? 'Gambar tidak tersedia'
                        : `Lihat pratinjau ${photo.caption || photo.category || 'Foto Work Order'}`
                    }
                    className={`mj-ev-frame-btn text-left ${isBroken ? '!cursor-default' : ''}`}
                  >
                    <span className="mj-ev-frame-media aspect-[4/3] bg-secondary dark:bg-[#231C35]">
                      {isBroken ? (
                        <span className="w-full h-full flex flex-col items-center justify-center gap-1.5 text-ink-muted dark:text-[#C8BCDD] text-[12px] px-2 text-center">
                          <ImageOff className="w-5 h-5" strokeWidth={1.5} />
                          <span>Gambar tidak tersedia</span>
                        </span>
                      ) : (
                        <img
                          src={photo.url}
                          alt={photo.caption || photo.category || 'Foto Work Order'}
                          referrerPolicy="no-referrer"
                          loading="lazy"
                          onError={() =>
                            setBrokenPhotoIds((prev) => {
                              const next = new Set(prev);
                              next.add(photo.id);
                              return next;
                            })
                          }
                          className="w-full h-full object-cover"
                        />
                      )}
                    </span>
                  </button>
                  <div className="mj-ev-frame-status flex items-center justify-between gap-2 px-1.5 pt-1.5 pb-0.5 min-w-0">
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p className="text-[12px] font-semibold text-ink dark:text-[#F4EEFF] truncate">
                        {photo.caption || photo.category || 'Foto Lapangan'}
                      </p>
                      <p className="text-[11px] text-ink-muted dark:text-[#C8BCDD] truncate tabular-nums">
                        {[photo.category, formatDateTimeWIB(photo.createdAt)]
                          .filter((v) => v && v !== '—')
                          .join(' · ') || '—'}
                      </p>
                    </div>
                    {!isBroken && (
                      <span aria-hidden="true" className="mj-ev-zoom-cue">
                        <ZoomIn className="w-3.5 h-3.5" strokeWidth={1.9} />
                      </span>
                    )}
                  </div>
                </div>
              );
            }

            return (
              <button
                key={photo.id}
                type="button"
                disabled={isBroken}
                onClick={() => {
                  if (!isBroken) onSelectPhoto(photo);
                }}
                className={`group/photo text-left rounded-[14px] border overflow-hidden bg-surface transition-colors min-w-0 ${
                  isBroken
                    ? 'border-border cursor-default'
                    : 'border-border hover:border-primary cursor-pointer'
                }`}
              >
                <div className="relative aspect-[4/3] bg-secondary flex items-center justify-center overflow-hidden">
                  {isBroken ? (
                    <div className="flex flex-col items-center gap-1.5 text-ink-muted text-[12px] px-2 text-center">
                      <ImageOff className="w-5 h-5" strokeWidth={1.5} />
                      <span>Gambar tidak tersedia</span>
                    </div>
                  ) : (
                    <>
                      <img
                        src={photo.url}
                        alt={photo.caption || photo.category || 'Foto Work Order'}
                        referrerPolicy="no-referrer"
                        loading="lazy"
                        onError={() =>
                          setBrokenPhotoIds((prev) => {
                            const next = new Set(prev);
                            next.add(photo.id);
                            return next;
                          })
                        }
                        className="w-full h-full object-cover"
                      />
                      <span
                        aria-hidden="true"
                        className="absolute bottom-2 right-2 w-7 h-7 rounded-[8px] bg-deep/75 text-white flex items-center justify-center opacity-90 group-hover/photo:opacity-100 transition-opacity"
                      >
                        <ZoomIn className="w-3.5 h-3.5" strokeWidth={2} />
                      </span>
                    </>
                  )}
                </div>
                <div className="px-3 py-2 space-y-0.5">
                  <p className="text-[12px] font-semibold text-ink truncate">
                    {photo.caption || photo.category || 'Foto Lapangan'}
                  </p>
                  <p className="text-[11px] text-ink-muted truncate tabular-nums">
                    {[photo.category, formatDateTimeWIB(photo.createdAt)]
                      .filter((v) => v && v !== '—')
                      .join(' · ') || '—'}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </CollapsibleCardSection>
  );
}

/* =========================================================================
 * Authoritative Status WO Glass Badge (9 Status Resmi MoraJaws)
 * Sumber tunggal: public.work_orders.status (BUKAN verification_result,
 * report_result, decision, atau label "APPROVE").
 * ========================================================================= */
export const WO_STATUS_GLASS_STYLES: Record<WoStatus, string> = {
  unassigned:
    'border-slate-500/38 bg-slate-500/12 text-slate-800 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_12px_-6px_rgba(71,85,105,0.22)] dark:border-slate-400/42 dark:bg-slate-400/18 dark:text-slate-100',
  assigned:
    'border-blue-600/42 bg-blue-500/12 text-blue-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_12px_-6px_rgba(37,99,235,0.24)] dark:border-indigo-400/48 dark:bg-indigo-500/22 dark:text-indigo-100',
  on_progress:
    'border-teal-600/42 bg-teal-500/12 text-teal-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_12px_-6px_rgba(15,118,110,0.24)] dark:border-blue-400/48 dark:bg-blue-500/22 dark:text-blue-100',
  waiting_verification:
    'border-amber-600/48 bg-amber-500/15 text-amber-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.84),0_4px_12px_-6px_rgba(217,119,6,0.26)] dark:border-[#B588F0]/52 dark:bg-[#7135B5]/28 dark:text-[#EADBFF]',
  revision:
    'border-orange-600/45 bg-orange-500/13 text-orange-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_12px_-6px_rgba(234,88,12,0.24)] dark:border-orange-400/50 dark:bg-orange-500/22 dark:text-orange-100',
  done:
    'border-emerald-600/45 bg-emerald-500/14 text-emerald-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.84),0_4px_12px_-6px_rgba(22,163,74,0.26)] dark:border-emerald-400/50 dark:bg-emerald-500/22 dark:text-emerald-100',
  pending:
    'border-amber-600/48 bg-amber-500/15 text-amber-950 shadow-[inset_0_1px_0_rgba(255,255,255,0.84),0_4px_12px_-6px_rgba(217,119,6,0.26)] dark:border-amber-400/52 dark:bg-amber-500/22 dark:text-amber-100',
  cancelled:
    'border-red-600/45 bg-red-500/13 text-red-900 shadow-[inset_0_1px_0_rgba(255,255,255,0.82),0_4px_12px_-6px_rgba(220,38,38,0.26)] dark:border-red-400/50 dark:bg-red-500/22 dark:text-red-100',
  reschedule:
    'border-[var(--neon-reschedule-border)] bg-[var(--neon-reschedule-bg)] text-[var(--neon-reschedule-fg)] shadow-[inset_0_1px_0_var(--neon-reschedule-inner),0_4px_12px_-6px_var(--neon-reschedule-glow)] dark:border-violet-400/52 dark:bg-violet-500/24 dark:text-violet-100',
};

export function resolveAuthoritativeWoStatus(rawStatus: string | null | undefined): WoStatus | null {
  return normalizeWoStatusFilter(rawStatus);
}

export function WoStatusGlassBadge({ status }: { status: WoStatus | null }) {
  if (!status) {
    return (
      <span className="text-[12px] font-medium text-ink-muted">
        Belum tersedia
      </span>
    );
  }

  return (
    <span
      data-wo-status={status}
      className={`inline-flex items-center max-w-full min-h-[24px] px-2.5 py-0.5 rounded-[8px] border backdrop-blur-md font-display text-[11px] font-bold tracking-[0.02em] leading-snug whitespace-nowrap truncate ${WO_STATUS_GLASS_STYLES[status]}`}
    >
      {WO_STATUS_LABELS[status]}
    </span>
  );
}

/* =========================================================================
 * History Report — Satu Accordion per Sesi Report (Reusable Global)
 * Menggabungkan Installer Results & Dispatch Results dalam tata letak
 * dua kolom horizontal Premium Glassmorphism MoraJaws.
 * ========================================================================= */
export interface TicketReportsSectionProps {
  orderId: string;
  scrollRoot: HTMLElement | null;
  /** Status operasional WO terkini dari sumber otoritatif `public.work_orders.status`. */
  woStatus?: string | null;
  onLoadedCount?: (orderId: string, count: number) => void;
  /** Mode terkontrol (mis. VerificationPage) agar tidak fetch ulang data bundle */
  prefetchedReports?: WoReportRecord[];
  prefetchedVerifications?: VerificationRecord[];
  prefetchedLoading?: boolean;
  prefetchedError?: string | null;
  verificationsTableMissing?: boolean;
  onRefresh?: () => void;
  /** Override opsional kondisi buka/tutup section luar */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  sectionId?: string;
  /** Fallback nama teknisi bila field author di record report kosong */
  defaultInstallerName?: string;
  /** Opsi legacy tata letak (default horizontal dua kolom responsif via @container). */
  layout?: 'responsive' | 'stacked';
}

const GLASS_RESULT_CARD_CLASS =
  'relative min-w-0 flex flex-col h-full rounded-[15px] border border-border dark:border-[#A77BE5]/28 bg-card dark:bg-[#241A38]/78 backdrop-blur-xl p-3.5 @[540px]:p-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.96),inset_0_-1px_0_rgba(11,20,70,0.04),0_10px_26px_-14px_rgba(11,20,70,0.14)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.14),inset_0_-1px_0_rgba(0,0,0,0.28),0_12px_28px_-14px_rgba(0,0,0,0.58)] overflow-hidden';

function ReportSessionAccordionItem({
  session,
  isExpanded,
  onToggle,
  defaultInstallerName,
  authoritativeWoStatus,
  layout = 'responsive',
}: {
  session: ReportSessionItem;
  isExpanded: boolean;
  onToggle: () => void;
  defaultInstallerName?: string;
  authoritativeWoStatus: WoStatus | null;
  layout?: 'responsive' | 'stacked';
}) {
  const safeId = session.sessionKey.replace(/[^a-zA-Z0-9_-]/g, '-');
  const headerId = `history-session-btn-${safeId}`;
  const panelId = `history-session-panel-${safeId}`;
  const rep = session.installerReport;
  const hasInstaller = Boolean(rep);
  const latestDispatch = session.dispatchReports[0] ?? null;
  const previousDispatches = session.dispatchReports.slice(1);
  const timestampLabel = formatDateTimeWIB(session.sessionTimestamp);

  return (
    <article
      className={`rounded-[18px] border backdrop-blur-xl overflow-hidden transition-[border-color,box-shadow,background-color] duration-150 ${
        isExpanded
          ? 'border-border bg-card shadow-[inset_0_1px_0_rgba(255,255,255,0.96),0_12px_30px_-14px_rgba(11,20,70,0.14)] dark:border-[#A77BE5]/42 dark:bg-[#1E162E]/88 dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1),0_14px_32px_-16px_rgba(0,0,0,0.65)]'
          : 'border-border bg-card hover:border-primary/40 shadow-[inset_0_1px_0_rgba(255,255,255,0.9),0_4px_14px_-10px_rgba(11,20,70,0.10)] dark:border-[#9E6EE0]/24 dark:bg-[#1A1328]/80 dark:hover:border-[#B588F0]/42'
      }`}
    >
      {/* Header Accordion: Report | Status Sesi | Tanggal & Waktu WIB | Chevron */}
      <button
        id={headerId}
        type="button"
        aria-expanded={isExpanded}
        aria-controls={panelId}
        onClick={onToggle}
        className={`w-full min-h-[50px] px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-left cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-[var(--color-focus-outline)] dark:focus-visible:outline-[#7135B5] focus-visible:outline-offset-[-2px] ${
          isExpanded
            ? 'bg-primary-soft hover:bg-selected dark:bg-transparent dark:bg-gradient-to-r dark:from-[#2B1D45]/88 dark:via-[#221737]/86 dark:to-[#281A40]/88 dark:hover:from-[#F2E9FF] dark:hover:to-[#EFE5FF]'
            : 'bg-surface hover:bg-hover dark:bg-transparent dark:hover:bg-[#251A3A]/70'
        }`}
      >
        <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0 flex-1">
          <span className="font-display text-[13.5px] font-bold text-ink dark:text-[#F4EEFF] tracking-[-0.01em] min-w-0">
            Report
          </span>
          <ChevronDown
            data-open={isExpanded ? 'true' : 'false'}
            className="accordion-chevron w-4 h-4 text-accent-text dark:text-[#C8A3FF] shrink-0 sm:hidden"
            strokeWidth={2}
            aria-hidden="true"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
          {session.headerStatus && <StatusText status={session.headerStatus} />}
          <span className="font-code text-[11.5px] text-ink-secondary dark:text-[#C8BCDD] tabular-nums whitespace-nowrap">
            {timestampLabel}
          </span>
          <ChevronDown
            data-open={isExpanded ? 'true' : 'false'}
            className="accordion-chevron hidden sm:block w-4 h-4 text-accent-text dark:text-[#C8A3FF] shrink-0"
            strokeWidth={2}
            aria-hidden="true"
          />
        </div>
      </button>

      {/* Isi Accordion: Dua Kolom Horizontal Premium Glassmorphism MoraJaws */}
      <CollapsiblePanel
        id={panelId}
        open={isExpanded}
        variant="nested"
        lazyMount
        role="region"
        ariaLabelledBy={headerId}
      >
        <div className="@container border-t border-border dark:border-[#A77BE5]/20 bg-canvas dark:bg-gradient-to-br dark:from-[#1A122A] dark:via-[#150E23] dark:to-[#110B1C] p-3 @[540px]:p-4">
          <div
            className={`grid gap-3 @[540px]:gap-4 items-stretch ${
              layout === 'stacked' ? 'grid-cols-1' : 'grid-cols-1 @[420px]:grid-cols-2'
            }`}
          >
            {/* Kolom Kiri: Installer Results */}
            <section aria-label="Installer Results" className={GLASS_RESULT_CARD_CLASS}>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-white/30"
              />

              <h3 className="font-display text-[13px] font-bold text-accent-text dark:text-[#D5B8FF] pb-2.5 mb-3 border-b border-border dark:border-[#A77BE5]/20">
                Installer Results
              </h3>

              {hasInstaller && rep ? (
                <dl className="flex-1 flex flex-col gap-3 text-[12.5px] min-w-0">
                  <div className="grid grid-cols-1 @[290px]:grid-cols-2 gap-x-3 gap-y-2.5 min-w-0">
                    <div className="min-w-0 space-y-1">
                      <dt className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE]">
                        Hasil / Status
                      </dt>
                      <dd className="flex items-center gap-2 flex-wrap min-w-0">
                        {rep.status ? (
                          <StatusText status={rep.status} />
                        ) : (
                          <span className="font-semibold text-ink dark:text-[#F4EEFF]">—</span>
                        )}
                      </dd>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <dt className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE]">
                        Nama Installer
                      </dt>
                      <dd className="text-[13px] font-semibold text-ink dark:text-[#F5F0FF] break-words leading-snug">
                        {rep.author || defaultInstallerName || '—'}
                      </dd>
                    </div>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <dt className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE]">
                      Summary / Remarks
                    </dt>
                    <dd className="text-[13px] text-ink dark:text-[#E2D9F0] whitespace-pre-wrap break-words leading-relaxed">
                      {rep.summary || '—'}
                    </dd>
                  </div>

                  <div className="mt-auto pt-2.5 border-t border-border dark:border-white/10 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-ink-secondary dark:text-[#B9ACCE]">
                    <span>Waktu Kirim</span>
                    <span className="font-code font-medium tabular-nums text-ink dark:text-[#E2D9F0] whitespace-nowrap">
                      {formatDateTimeWIB(rep.createdAt)}
                    </span>
                  </div>
                </dl>
              ) : (
                <div className="flex-1 flex flex-col min-w-0">
                  <p className="my-auto py-4 text-[12.5px] text-ink-secondary dark:text-[#B9ACCE] leading-relaxed">
                    Belum ada laporan Installer untuk sesi ini.
                  </p>
                  <div className="mt-auto pt-2.5 border-t border-border dark:border-white/10 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-ink-secondary dark:text-[#B9ACCE]">
                    <span>Waktu Kirim</span>
                    <span className="font-code tabular-nums text-ink-secondary dark:text-[#B9ACCE]">—</span>
                  </div>
                </div>
              )}
            </section>

            {/* Kolom Kanan: Dispatch Results */}
            <section aria-label="Dispatch Results" className={GLASS_RESULT_CARD_CLASS}>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-4 top-0 h-px bg-gradient-to-r from-transparent via-white to-transparent dark:via-white/30"
              />

              <div className="flex items-baseline justify-between gap-2 pb-2.5 mb-3 border-b border-border dark:border-[#A77BE5]/20 min-w-0">
                <h3 className="font-display text-[13px] font-bold text-ink dark:text-[#F4EEFF] truncate">
                  Dispatch Results
                </h3>
                {previousDispatches.length > 0 && (
                  <span className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE] whitespace-nowrap tabular-nums shrink-0">
                    {session.dispatchReports.length} catatan
                  </span>
                )}
              </div>

              {latestDispatch ? (
                <div className="flex-1 flex flex-col min-w-0">
                  <dl className="flex-1 flex flex-col gap-3 text-[12.5px] min-w-0">
                    <div className="grid grid-cols-1 @[290px]:grid-cols-2 gap-x-3 gap-y-2.5 min-w-0">
                      <div className="min-w-0 space-y-1">
                        <dt className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE]">
                          Status WO
                        </dt>
                        <dd className="flex items-center gap-2 flex-wrap min-w-0">
                          <WoStatusGlassBadge status={authoritativeWoStatus} />
                        </dd>
                      </div>

                      <div className="min-w-0 space-y-1">
                        <dt className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE]">
                          Nama Dispatch
                        </dt>
                        <dd className="text-[13px] font-semibold text-ink dark:text-[#F5F0FF] break-words leading-snug">
                          {latestDispatch.verifiedByName || '—'}
                        </dd>
                      </div>
                    </div>

                    <div className="min-w-0 space-y-1">
                      <dt className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE]">
                        Remarks Dispatch
                      </dt>
                      <dd className="text-[13px] text-ink dark:text-[#E2D9F0] whitespace-pre-wrap break-words leading-relaxed">
                        {latestDispatch.note || '—'}
                      </dd>
                    </div>

                    {previousDispatches.length > 0 && (
                      <div className="pt-2.5 border-t border-border dark:border-white/10 space-y-2.5 min-w-0">
                        <p className="text-[11px] font-semibold text-ink-secondary dark:text-[#B9ACCE]">
                          Riwayat Keputusan Sebelumnya
                        </p>
                        <div className="space-y-2.5 divide-y divide-border dark:divide-white/8">
                          {previousDispatches.map((ver, idx) => (
                            <div
                              key={ver.id}
                              className={`space-y-1 text-[12px] min-w-0 ${idx > 0 ? 'pt-2.5' : ''}`}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 min-w-0">
                                <span className="font-semibold text-ink dark:text-[#F4EEFF] break-words min-w-0">
                                  {ver.verifiedByName || '—'}
                                </span>
                                <span className="font-code text-[11px] tabular-nums text-ink-secondary dark:text-[#B9ACCE] whitespace-nowrap">
                                  {formatDateTimeWIB(ver.createdAt)}
                                </span>
                              </div>
                              <p className="text-ink dark:text-[#D9CFE8] whitespace-pre-wrap break-words leading-relaxed">
                                {ver.note || '—'}
                              </p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="mt-auto pt-2.5 border-t border-border dark:border-white/10 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-ink-secondary dark:text-[#B9ACCE]">
                      <span>Waktu Keputusan</span>
                      <span className="font-code font-medium tabular-nums text-ink dark:text-[#E2D9F0] whitespace-nowrap">
                        {formatDateTimeWIB(latestDispatch.createdAt)}
                      </span>
                    </div>
                  </dl>
                </div>
              ) : (
                <div className="flex-1 flex flex-col gap-3 text-[12.5px] min-w-0">
                  <div className="min-w-0 space-y-1">
                    <p className="text-[11px] font-medium text-ink-secondary dark:text-[#B9ACCE]">
                      Status WO
                    </p>
                    <div className="flex items-center gap-2 flex-wrap min-w-0">
                      <WoStatusGlassBadge status={authoritativeWoStatus} />
                    </div>
                  </div>

                  <p className="my-auto py-2 text-[12.5px] text-ink-secondary dark:text-[#B9ACCE] leading-relaxed">
                    Belum ada keputusan Dispatch untuk sesi ini.
                  </p>

                  <div className="mt-auto pt-2.5 border-t border-border dark:border-white/10 flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[11px] text-ink-secondary dark:text-[#B9ACCE]">
                    <span>Waktu Keputusan</span>
                    <span className="font-code tabular-nums text-ink-secondary dark:text-[#B9ACCE]">—</span>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      </CollapsiblePanel>
    </article>
  );
}

export function TicketReportsSection({
  orderId,
  scrollRoot,
  woStatus,
  onLoadedCount,
  prefetchedReports,
  prefetchedVerifications,
  prefetchedLoading = false,
  prefetchedError = null,
  verificationsTableMissing: prefetchedVerificationsTableMissing = false,
  onRefresh,
  open: controlledOpen,
  onOpenChange,
  sectionId = 'section-reports',
  defaultInstallerName,
  layout = 'responsive',
}: TicketReportsSectionProps) {
  const [internalOpen, setInternalOpen] = useState(true);
  const isSectionOpen = controlledOpen ?? internalOpen;
  const setSectionOpen = (next: boolean) => {
    if (onOpenChange) {
      onOpenChange(next);
    } else {
      setInternalOpen(next);
    }
  };

  const isControlled =
    prefetchedReports !== undefined || prefetchedVerifications !== undefined;

  const { containerRef, data, loading, hasAttempted, refresh } =
    useLazyWoSection<WoHistoryReportBundle>({
      sectionKey: 'reports',
      orderId,
      scrollRoot,
      fetcher: fetchWoHistoryReportBundle,
      isOpen: isSectionOpen,
      enabled: !isControlled,
    });

  const bundle = !isControlled && data?.state === 'ready' ? (data.items[0] ?? null) : null;
  const activeReports = isControlled ? (prefetchedReports ?? []) : (bundle?.reports ?? []);
  const activeVerifications = isControlled
    ? (prefetchedVerifications ?? [])
    : (bundle?.verifications ?? []);
  const activeLoading = isControlled ? prefetchedLoading : loading || !hasAttempted;
  const activeError = isControlled ? prefetchedError : null;
  const reportsError = isControlled ? null : (bundle?.reportsError ?? null);
  const verificationsError = isControlled ? null : (bundle?.verificationsError ?? null);
  const woStatusError = isControlled ? null : (bundle?.woStatusError ?? null);
  const verificationsTableMissing = isControlled
    ? prefetchedVerificationsTableMissing
    : Boolean(bundle?.verificationsTableMissing);

  // Resolusi status WO otoritatif (public.work_orders.status):
  // - Mode terkontrol: gunakan prop `woStatus` dari state order aktif (realtime).
  // - Mode lazy/uncontrolled: prioritaskan hasil fetch langsung `work_orders.status`
  //   saat tersedia, dan segera sinkron bila prop `woStatus` berubah dari parent.
  const [statusSync, setStatusSync] = useState<{
    orderId: string;
    lastPropStatus: string | null | undefined;
    preferProp: boolean;
  }>({
    orderId,
    lastPropStatus: woStatus,
    preferProp: false,
  });

  useEffect(() => {
    setStatusSync((prev) => {
      if (prev.orderId !== orderId) {
        return { orderId, lastPropStatus: woStatus, preferProp: false };
      }
      if (prev.lastPropStatus !== woStatus) {
        return { orderId, lastPropStatus: woStatus, preferProp: true };
      }
      return prev;
    });
  }, [orderId, woStatus]);

  const rawAuthoritativeWoStatus = isControlled
    ? (woStatus ?? null)
    : statusSync.orderId === orderId && statusSync.preferProp
      ? (woStatus ?? bundle?.woStatus ?? null)
      : (bundle?.woStatus ?? woStatus ?? null);

  const authoritativeWoStatus = useMemo(
    () => resolveAuthoritativeWoStatus(rawAuthoritativeWoStatus),
    [rawAuthoritativeWoStatus],
  );

  const sessions = useMemo(
    () => buildReportSessions(activeReports, activeVerifications),
    [activeReports, activeVerifications],
  );

  // State expand/collapse per WO: sesi paling baru otomatis terbuka, sesi lama tertutup.
  // Saat berpindah WO, state selalu direset sesuai aturan.
  const [expandedState, setExpandedState] = useState<{
    orderId: string;
    initialized: boolean;
    keys: Set<string>;
  }>({
    orderId,
    initialized: false,
    keys: new Set(),
  });

  useEffect(() => {
    setExpandedState((prev) => {
      if (prev.orderId !== orderId) {
        if (!activeLoading && sessions.length > 0) {
          return {
            orderId,
            initialized: true,
            keys: getDefaultExpandedSessionKeys(sessions),
          };
        }
        return {
          orderId,
          initialized: false,
          keys: new Set(),
        };
      }
      if (!prev.initialized && !activeLoading && sessions.length > 0) {
        return {
          orderId,
          initialized: true,
          keys: getDefaultExpandedSessionKeys(sessions),
        };
      }
      return prev;
    });
  }, [activeLoading, orderId, sessions]);

  const activeExpandedKeys =
    expandedState.orderId === orderId && expandedState.initialized
      ? expandedState.keys
      : getDefaultExpandedSessionKeys(sessions);

  const toggleSession = (sessionKey: string) => {
    setExpandedState((prev) => {
      const baseKeys =
        prev.orderId === orderId && prev.initialized
          ? prev.keys
          : getDefaultExpandedSessionKeys(sessions);
      const nextKeys = new Set(baseKeys);
      if (nextKeys.has(sessionKey)) {
        nextKeys.delete(sessionKey);
      } else {
        nextKeys.add(sessionKey);
      }
      return {
        orderId,
        initialized: true,
        keys: nextKeys,
      };
    });
  };

  useEffect(() => {
    if (!orderId || activeLoading) return;
    if (!isControlled && (!data || data.state !== 'ready')) return;
    onLoadedCount?.(orderId, sessions.length);
  }, [activeLoading, data, isControlled, onLoadedCount, orderId, sessions.length]);

  const handleRefresh = () => {
    if (isControlled) {
      onRefresh?.();
    } else {
      setStatusSync((prev) => ({ ...prev, orderId, preferProp: false }));
      refresh();
    }
  };

  const countLabel = activeLoading
    ? 'Memuat...'
    : !isControlled && data && data.state !== 'ready'
      ? '—'
      : `${sessions.length} sesi`;

  const hasFatalSectionError =
    (!isControlled && data && data.state !== 'ready') ||
    (isControlled && Boolean(activeError) && sessions.length === 0);

  return (
    <CollapsibleCardSection
      id={sectionId}
      ariaLabel="History Report"
      title="History Report"
      subtitle="Riwayat sesi laporan pekerjaan Installer dan verifikasi Dispatch dalam satu accordion per sesi."
      icon={<FileText className="w-4 h-4" strokeWidth={1.75} />}
      open={isSectionOpen}
      onToggle={setSectionOpen}
      detailsRef={containerRef}
      metaRight={
        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
          {countLabel}
        </span>
      }
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
        <p className="text-[12px] text-ink-secondary">
          {activeLoading
            ? 'Memuat sesi laporan...'
            : hasFatalSectionError
              ? 'Gagal memuat riwayat sesi laporan.'
              : `${sessions.length} sesi report tercatat.`}
        </p>
        {(!isControlled || onRefresh) && (
          <Button
            variant="secondary"
            size="sm"
            disabled={activeLoading}
            onClick={handleRefresh}
            leftIcon={
              <RefreshCw
                className={`w-3.5 h-3.5 shrink-0 ${activeLoading ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
            }
          >
            Muat Ulang
          </Button>
        )}
      </div>

      {/* Peringatan terisolasi bila hanya salah satu sumber mengalami kendala */}
      {!activeLoading && !hasFatalSectionError && (reportsError || verificationsError || woStatusError || verificationsTableMissing) && (
        <div
          role="status"
          className="rounded-[12px] border border-status-pending-border bg-status-pending-bg px-3.5 py-2.5 text-[12px] text-status-pending flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.85} />
          <div className="min-w-0 space-y-0.5">
            {reportsError && <p className="break-words">{reportsError}</p>}
            {verificationsError && <p className="break-words">{verificationsError}</p>}
            {woStatusError && <p className="break-words">{woStatusError}</p>}
            {verificationsTableMissing && !verificationsError && (
              <p className="break-words">Tabel verifications belum tersedia di Supabase.</p>
            )}
          </div>
        </div>
      )}

      {activeLoading ? (
        <LoadingSkeleton variant="list" count={2} ariaLabel="Memuat sesi report..." />
      ) : hasFatalSectionError ? (
        <SectionNotice
          result={
            !isControlled && data
              ? data
              : {
                  items: [],
                  state: 'error',
                  message: activeError || 'Gagal memuat History Report.',
                }
          }
          onRetry={handleRefresh}
        />
      ) : sessions.length === 0 ? (
        <EmptyState
          icon={<FileText className="w-5 h-5" strokeWidth={1.75} />}
          title="Belum ada History Report"
          description="Belum ada laporan Installer maupun verifikasi Dispatch untuk Work Order ini."
        />
      ) : (
        <div className="space-y-3">
          {sessions.map((session) => (
            <ReportSessionAccordionItem
              key={session.sessionKey}
              session={session}
              isExpanded={activeExpandedKeys.has(session.sessionKey)}
              onToggle={() => toggleSession(session.sessionKey)}
              defaultInstallerName={defaultInstallerName}
              authoritativeWoStatus={authoritativeWoStatus}
              layout={layout}
            />
          ))}
        </div>
      )}
    </CollapsibleCardSection>
  );
}

/* =========================================================================
 * Riwayat Event / wo_events (Lazy-Loaded + Cache)
 * ========================================================================= */
export function TicketEventsSection({
  orderId,
  scrollRoot,
}: {
  orderId: string;
  scrollRoot: HTMLElement | null;
}) {
  const [open, setOpen] = useState(true);

  const { containerRef, data, loading, hasAttempted, refresh } =
    useLazyWoSection<WoEventRecord>({
      sectionKey: 'events',
      orderId,
      scrollRoot,
      fetcher: fetchWoEvents,
      isOpen: open,
    });

  const countLabel =
    data?.state === 'ready' ? `${data.items.length} event` : loading ? 'Memuat...' : 'Lazy';

  return (
    <CollapsibleCardSection
      id="section-events"
      ariaLabel="Riwayat Event"
      title="Riwayat Event"
      subtitle="Jejak aktivitas dan perubahan status tiket (wo_events)."
      icon={<History className="w-4 h-4" strokeWidth={1.75} />}
      open={open}
      onToggle={setOpen}
      detailsRef={containerRef}
      metaRight={
        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
          {countLabel}
        </span>
      }
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
        <p className="text-[12px] text-ink-secondary">
          {data?.state === 'ready'
            ? `${data.items.length} catatan aktivitas.`
            : 'Dimuat otomatis saat section terlihat.'}
        </p>
        <Button
          variant="secondary"
          size="sm"
          disabled={loading}
          onClick={refresh}
          leftIcon={
            <RefreshCw
              className={`w-3.5 h-3.5 shrink-0 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
          }
        >
          Muat Ulang
        </Button>
      </div>

      {loading || !hasAttempted ? (
        <LoadingSkeleton variant="list" count={3} ariaLabel="Memuat riwayat event..." />
      ) : !data || data.state !== 'ready' ? (
        data && data.state === 'table_missing' ? (
          <EmptyState
            icon={<History className="w-5 h-5" strokeWidth={1.75} />}
            title="Belum ada riwayat"
            description="Belum ada catatan riwayat aktivitas untuk tiket ini."
          />
        ) : data ? (
          <SectionNotice result={data} onRetry={refresh} />
        ) : null
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<History className="w-5 h-5" strokeWidth={1.75} />}
          title="Belum ada riwayat"
          description="Belum ada catatan riwayat wo_events untuk tiket ini."
        />
      ) : (
        <ol className="divide-y divide-border rounded-[14px] border border-border overflow-hidden bg-surface">
          {data.items.map((ev) => (
            <li key={ev.id} className="px-3.5 py-3 space-y-1.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <span className="text-[13px] font-semibold text-ink">{ev.eventType}</span>
                <span className="font-code text-[11px] text-ink-muted tabular-nums shrink-0">
                  {formatDateTimeWIB(ev.createdAt)}
                </span>
              </div>
              {ev.description && (
                <p className="text-[13px] text-ink-secondary break-words leading-relaxed">
                  {ev.description}
                </p>
              )}
              {(ev.actorName || ev.actorRole) && (
                <p className="text-[11px] text-ink-muted">
                  {[ev.actorName, ev.actorRole].filter(Boolean).join(' · ')}
                </p>
              )}
              {ev.metadata && Object.keys(ev.metadata).length > 0 && (
                <div className="pt-1.5 border-t border-border/70 font-code text-[11px] text-ink-secondary flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
                  {Object.entries(ev.metadata)
                    .slice(0, 6)
                    .map(([k, v]) => (
                      <span key={k}>
                        {k}: {v === null || v === undefined ? '—' : String(v)}
                      </span>
                    ))}
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </CollapsibleCardSection>
  );
}

/* =========================================================================
 * Footer Aksi Tetap (Fixed Footer) — Pola WoActionFooter, max-w-[1240px]
 * ========================================================================= */
interface TicketActionFooterProps {
  order: WorkOrderRow;
  canReschedule: boolean;
  onReschedule: () => void;
  onBack: () => void;
  surfaceVariant?: 'default' | 'fullview';
}

export function TicketActionFooter({
  order,
  canReschedule,
  onReschedule,
  onBack,
  surfaceVariant = 'default',
}: TicketActionFooterProps) {
  const isFullview = surfaceVariant === 'fullview';
  const statusMeta = getWoStatusMeta(order);

  return (
    <footer
      className={
        isFullview
          ? 'mj-wo-fullview-footer fixed bottom-0 left-0 right-0 z-app-chrome pb-[max(0.75rem,env(safe-area-inset-bottom))]'
          : 'fixed bottom-0 left-0 right-0 z-app-chrome bg-surface/95 backdrop-blur-sm border-t border-border pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(11,20,70,0.12)] dark:shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]'
      }
    >
      <div className="max-w-[1240px] mx-auto px-3 sm:px-5 lg:px-6 pt-2.5 flex items-center justify-between gap-3">
        <div
          className={`min-w-0 hidden sm:flex items-center gap-2 text-[12px] text-ink-secondary ${
            isFullview ? 'dark:text-[#C8BCDD]' : ''
          }`}
        >
          {statusMeta.locked ? (
            <>
              <Lock
                className={`w-4 h-4 text-primary shrink-0 ${
                  isFullview ? 'dark:text-[#DAB9FF]' : ''
                }`}
                strokeWidth={1.75}
              />
              <span className="truncate font-medium">
                Tiket berstatus{' '}
                <strong className={`text-ink ${isFullview ? 'dark:text-[#F4EEFF]' : ''}`}>
                  {statusMeta.label}
                </strong>{' '}
                (tidak dapat dijadwalkan ulang).
              </span>
            </>
          ) : (
            <span className="truncate tabular-nums">
              WO{' '}
              <strong className={`font-code text-ink ${isFullview ? 'dark:text-[#F4EEFF]' : ''}`}>
                {order.ticketCode}
              </strong>
              <span
                className={`mx-1.5 text-border ${isFullview ? 'dark:text-[#A380FE]/45' : ''}`}
                aria-hidden="true"
              >
                ·
              </span>
              Jadwal {formatDateWIB(order.scheduledAt)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
          <Button
            variant="secondary"
            size="lg"
            onClick={onBack}
            className="flex-1 sm:flex-initial min-w-[110px]"
          >
            Kembali
          </Button>

          {canReschedule && (
            <Button
              variant="primary"
              liquidGlass
              size="lg"
              onClick={onReschedule}
              leftIcon={<CalendarClock className="w-4 h-4 shrink-0" strokeWidth={1.75} />}
              className="flex-[1.4] sm:flex-initial"
            >
              Reschedule
            </Button>
          )}
        </div>
      </div>
    </footer>
  );
}

/* =========================================================================
 * Lightbox Foto — Reuse Modal adaptif existing
 * ========================================================================= */
export function TicketPhotoLightbox({
  photo,
  onClose,
}: {
  photo: WoPhotoRecord | null;
  onClose: () => void;
}) {
  const subtitle = photo
    ? [photo.category, photo.uploadedBy, formatDateTimeWIB(photo.createdAt)]
        .filter((v) => v && v !== '—')
        .join(' · ')
    : undefined;

  return (
    <Modal
      open={Boolean(photo)}
      onClose={onClose}
      title={photo?.caption || photo?.category || 'Pratinjau Foto'}
      subtitle={subtitle || undefined}
      ariaLabel="Pratinjau foto"
      size="xl"
      noBodyPadding
      zIndexClass="z-lightbox"
    >
      {photo && (
        <div className="bg-deep flex items-center justify-center min-h-[240px] max-h-[72dvh] overflow-auto">
          <img
            src={photo.url}
            alt={photo.caption || photo.category || 'Foto Work Order'}
            referrerPolicy="no-referrer"
            className="max-h-[72dvh] w-auto max-w-full object-contain"
          />
        </div>
      )}
    </Modal>
  );
}
