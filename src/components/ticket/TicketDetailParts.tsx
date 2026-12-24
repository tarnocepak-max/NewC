import { useEffect, useMemo, useState, type ReactNode } from 'react';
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
import {
  buildReportSessions,
  getDefaultExpandedSessionKeys,
  getDispatchDecisionLabel,
  type ReportSessionItem,
} from '../../lib/reportSessions';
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
}: TicketDetailHeaderProps) {
  const statusMeta = getWoStatusMeta(order);
  const positionClass =
    stickyMode === 'inline' ? 'shrink-0 relative z-20' : 'fixed top-0 left-0 right-0 z-40';

  return (
    <header
      className={`${positionClass} bg-surface/95 backdrop-blur-sm border-b border-border pt-[env(safe-area-inset-top)] shadow-[0_2px_10px_-6px_rgba(22,13,41,0.12)]`}
    >
      <div className="max-w-[1240px] mx-auto h-[56px] px-3 sm:px-5 lg:px-6 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <Button
            variant="secondary"
            size="icon"
            onClick={onBack}
            aria-label={backAriaLabel}
          >
            <ArrowLeft className="w-5 h-5" strokeWidth={1.75} />
          </Button>

          <div className="min-w-0 flex-1">
            <h1 className="font-display text-[14px] sm:text-[15px] font-semibold text-ink leading-tight truncate">
              {title}
            </h1>
            {subtitle ?? (
              <p className="text-[11.5px] text-ink-secondary leading-tight truncate tabular-nums">
                <span className="font-code font-semibold text-primary">
                  {order.ticketCode || '—'}
                </span>
                <span className="mx-1.5 text-border" aria-hidden="true">
                  ·
                </span>
                <span>{statusMeta.label}</span>
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {extraActions}
          <Button
            variant={copied ? 'soft' : 'secondary'}
            size="sm"
            onClick={onCopySummary}
            aria-label={copied ? 'Ringkasan tersalin' : 'Salin ringkasan tiket'}
            title={copied ? 'Ringkasan tersalin' : 'Salin ringkasan'}
            leftIcon={
              copied ? (
                <Check className="w-3.5 h-3.5 text-status-done shrink-0" strokeWidth={2} />
              ) : (
                <Copy className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
              )
            }
            className={`${compactCopyOnMobile ? 'px-2.5 sm:px-3 min-w-[44px] sm:min-w-0' : ''} ${
              copied
                ? '!bg-status-done-bg !border-status-done-border !text-status-done'
                : copyError
                  ? '!bg-status-cancel-bg !border-status-cancel-border !text-status-cancel'
                  : ''
            }`}
          >
            <span className="hidden sm:inline">
              {copied ? 'Tersalin' : copyError ? 'Gagal Salin' : 'Salin Ringkasan'}
            </span>
            {compactCopyOnMobile ? (
              <span className="sr-only sm:hidden">{copied ? 'Tersalin' : 'Salin'}</span>
            ) : (
              <span className="sm:hidden">{copied ? 'Tersalin' : 'Salin'}</span>
            )}
          </Button>
        </div>
      </div>
    </header>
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
}

export function TicketSummaryCard({
  order,
  extraBadges,
  actions,
  footerContent,
}: TicketSummaryCardProps) {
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
      className="space-y-4"
    >
      <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-3">
        <div className="space-y-1.5 min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span
              className={`status-badge-tactile px-2.5 rounded-[8px] border inline-flex items-center font-semibold ${statusMeta.className}`}
            >
              {statusMeta.label}
            </span>
            {statusMeta.revision && (
              <Badge tone="cancel" icon={<RotateCcw className="w-3 h-3" strokeWidth={2} />}>
                Revisi
              </Badge>
            )}
            {statusMeta.locked && (
              <Badge tone="neutral" icon={<Lock className="w-3 h-3" strokeWidth={2} />}>
                Terkunci
              </Badge>
            )}
            {extraBadges}
          </div>

          <div>
            <p className="font-code text-[22px] sm:text-[26px] font-bold text-primary tracking-tight tabular-nums break-all leading-tight">
              {order.ticketCode || '—'}
            </p>
            {mitraArea && (
              <p className="text-[13px] font-medium text-ink-secondary mt-0.5">{mitraArea}</p>
            )}
          </div>
        </div>

        {actions && (
          <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center gap-2 shrink-0 md:pt-0.5">
            {actions}
          </div>
        )}
      </div>

      <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-x-4 gap-y-3 pt-3 border-t border-border">
        {summaryItems.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="min-w-0 space-y-0.5">
              <dt className="text-[11px] font-medium text-ink-secondary flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
                <span className="truncate">{item.label}</span>
              </dt>
              <dd
                className={`text-[13px] font-semibold text-ink break-words ${
                  item.mono ? 'font-code tabular-nums' : ''
                }`}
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
  detailsRef?: React.RefObject<HTMLDetailsElement | null>;
  className?: string;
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
  children,
}: CollapsibleCardSectionProps) {
  return (
    <details
      ref={detailsRef}
      id={id}
      aria-label={ariaLabel}
      open={open}
      onToggle={(e) => {
        const nextOpen = (e.currentTarget as HTMLDetailsElement).open;
        if (nextOpen !== open) {
          onToggle(nextOpen);
        }
      }}
      className={`group tactile-card rounded-[18px] scroll-mt-[calc(56px+env(safe-area-inset-top)+1rem)] ${className}`}
    >
      <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer select-none flex items-start justify-between gap-3 p-4 rounded-[18px] group-open:rounded-b-none hover:bg-secondary/60 transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px]">
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="w-8 h-8 rounded-[10px] bg-selected text-primary flex items-center justify-center shrink-0 mt-0.5">
            {icon}
          </span>
          <div className="min-w-0 space-y-0.5">
            <h2 className="font-display text-[15px] font-bold text-ink leading-snug">{title}</h2>
            <p className="text-[12px] text-ink-secondary leading-snug">{subtitle}</p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 pt-0.5">
          {metaRight}
          <span className="w-7 h-7 rounded-[8px] flex items-center justify-center text-primary shrink-0">
            <ChevronDown
              className="w-4 h-4 transition-transform duration-200 motion-reduce:transition-none group-open:rotate-180"
              strokeWidth={2}
              aria-hidden="true"
            />
          </span>
        </div>
      </summary>

      <div className="border-t border-border p-4 space-y-4 group-open:animate-panel-in">{children}</div>
    </details>
  );
}

/* =========================================================================
 * Informasi Teknis & Detail Tiket Lengkap (Read-Only)
 * ========================================================================= */
export function TicketTechnicalSection({ order }: { order: WorkOrderRow }) {
  const [open, setOpen] = useState(true);
  const phoneValues = [order.phone1, order.phone2, order.phone3].filter(Boolean);

  const fields: Array<{ label: string; value: string; mono?: boolean; full?: boolean }> = [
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
    { label: 'Alamat Alternatif', value: order.streetAlt || '—', full: true },
  ];

  const filledCount = fields.filter((f) => f.value && f.value !== '—').length;

  return (
    <CollapsibleCardSection
      id="section-technical"
      ariaLabel="Informasi Teknis dan Data Tiket"
      title="Informasi Teknis"
      subtitle="Data jaringan FDT/FAT, kategori layanan, alamat lengkap, dan penugasan."
      icon={<SlidersHorizontal className="w-4 h-4" strokeWidth={1.75} />}
      open={open}
      onToggle={setOpen}
      metaRight={
        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
          {filledCount}/{fields.length}
        </span>
      }
    >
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
              className={`text-[13px] font-semibold text-ink break-words ${
                field.mono ? 'font-code tabular-nums' : ''
              }`}
            >
              {field.value}
            </dd>
          </div>
        ))}
      </dl>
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
}

export function TicketPhotosSection({
  orderId,
  scrollRoot,
  onSelectPhoto,
}: TicketPhotosSectionProps) {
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
      metaRight={
        <span className="font-code text-[12px] font-bold text-primary tabular-nums whitespace-nowrap">
          {countLabel}
        </span>
      }
    >
      <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
        <p className="text-[12px] text-ink-secondary">
          {data?.state === 'ready'
            ? `${data.items.length} foto ditemukan untuk tiket ini.`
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
        <div className="grid grid-cols-2 gap-3">
          <LoadingSkeleton variant="block" heightClass="h-36" ariaLabel="Memuat foto..." />
          <LoadingSkeleton variant="block" heightClass="h-36" ariaLabel="Memuat foto..." />
        </div>
      ) : !data || data.state !== 'ready' ? (
        data ? (
          <SectionNotice result={data} onRetry={refresh} />
        ) : null
      ) : data.items.length === 0 ? (
        <EmptyState
          icon={<Camera className="w-5 h-5" strokeWidth={1.75} />}
          title="Belum ada foto"
          description="Belum ada foto yang diunggah untuk tiket ini."
        />
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {data.items.map((photo) => {
            const isBroken = !photo.url || brokenPhotoIds.has(photo.id);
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
 * History Report — Satu Accordion per Sesi Report (Reusable Global)
 * Menggabungkan Report Installer & Report Dispatch dalam satu container
 * berdasarkan relasi eksak `report_id`, untuk seluruh role & halaman Detail WO.
 * ========================================================================= */
export interface TicketReportsSectionProps {
  orderId: string;
  scrollRoot: HTMLElement | null;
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
  /** Gunakan 'stacked' pada panel samping sempit agar bagian A dan B tidak terlalu sempit di desktop */
  layout?: 'responsive' | 'stacked';
}

function ReportSessionAccordionItem({
  session,
  isExpanded,
  onToggle,
  defaultInstallerName,
  reportsError,
  verificationsError,
  verificationsTableMissing,
  layout = 'responsive',
}: {
  session: ReportSessionItem;
  isExpanded: boolean;
  onToggle: () => void;
  defaultInstallerName?: string;
  reportsError?: string | null;
  verificationsError?: string | null;
  verificationsTableMissing?: boolean;
  layout?: 'responsive' | 'stacked';
}) {
  const safeId = session.sessionKey.replace(/[^a-zA-Z0-9_-]/g, '-');
  const headerId = `history-session-btn-${safeId}`;
  const panelId = `history-session-panel-${safeId}`;
  const rep = session.installerReport;
  const timestampLabel = formatDateTimeWIB(session.sessionTimestamp);

  return (
    <article
      className={`rounded-[14px] border overflow-hidden transition-colors ${
        isExpanded ? 'border-lilac-soft bg-surface' : 'border-border bg-surface hover:border-lilac-soft'
      }`}
    >
      {/* Header Accordion: Report #[REPORT_ID] | Status | Tanggal & Waktu WIB | Chevron */}
      <button
        id={headerId}
        type="button"
        aria-expanded={isExpanded}
        aria-controls={panelId}
        onClick={onToggle}
        className={`w-full min-h-[48px] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-left cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-[-2px] ${
          isExpanded ? 'bg-secondary/55 hover:bg-secondary/80' : 'bg-surface hover:bg-hover/60'
        }`}
      >
        <div className="flex items-center justify-between sm:justify-start gap-2 min-w-0 flex-1">
          <span
            title={`Report #${session.displayId}`}
            className="font-code text-[13px] sm:text-[13.5px] font-bold text-primary truncate tabular-nums min-w-0"
          >
            Report #{session.displayId}
          </span>
          {/* Chevron di kanan baris atas pada mobile agar mudah dijangkau */}
          <ChevronDown
            className={`w-4 h-4 text-primary shrink-0 sm:hidden transition-transform duration-200 motion-reduce:transition-none ${
              isExpanded ? 'rotate-180' : ''
            }`}
            strokeWidth={2}
            aria-hidden="true"
          />
        </div>

        <div className="flex items-center justify-between sm:justify-end gap-2.5 flex-wrap sm:flex-nowrap shrink-0">
          {session.headerStatus && <StatusText status={session.headerStatus} />}
          <span className="font-code text-[11.5px] text-ink-secondary tabular-nums whitespace-nowrap">
            {timestampLabel}
          </span>
          <ChevronDown
            className={`hidden sm:block w-4 h-4 text-primary shrink-0 transition-transform duration-200 motion-reduce:transition-none ${
              isExpanded ? 'rotate-180' : ''
            }`}
            strokeWidth={2}
            aria-hidden="true"
          />
        </div>
      </button>

      {/* Isi Accordion: A. Report Installer & B. Report Dispatch dalam satu container */}
      {isExpanded && (
        <div
          id={panelId}
          role="region"
          aria-labelledby={headerId}
          className={`border-t border-border bg-surface grid grid-cols-1 divide-y animate-panel-in divide-border ${
            layout === 'stacked' ? '' : 'lg:grid-cols-2 lg:divide-y-0 lg:divide-x'
          }`}
        >
          {/* A. REPORT INSTALLER */}
          <section aria-label="Report Installer" className="p-4 space-y-3 min-w-0">
            <h3 className="font-display text-[13px] font-bold text-ink">
              A. Report Installer
            </h3>

            {rep ? (
              <dl className="space-y-2.5 text-[12.5px]">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                  <div className="min-w-0 space-y-0.5">
                    <dt className="text-[11px] font-medium text-ink-muted">Hasil / Status</dt>
                    <dd className="flex items-center gap-2 flex-wrap">
                      {rep.status ? (
                        <StatusText status={rep.status} />
                      ) : (
                        <span className="font-semibold text-ink">—</span>
                      )}
                    </dd>
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <dt className="text-[11px] font-medium text-ink-muted">Nama Installer</dt>
                    <dd className="font-semibold text-ink break-words">
                      {rep.author || defaultInstallerName || '—'}
                    </dd>
                  </div>
                </div>

                <div className="min-w-0 space-y-0.5">
                  <dt className="text-[11px] font-medium text-ink-muted">Summary / Remarks</dt>
                  <dd className="text-[13px] text-ink-secondary whitespace-pre-wrap break-words leading-relaxed">
                    {rep.summary || '—'}
                  </dd>
                </div>

                <div className="pt-2 border-t border-border/70 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                  <span>Waktu Kirim</span>
                  <span className="font-code tabular-nums text-ink-secondary">
                    {formatDateTimeWIB(rep.createdAt)}
                  </span>
                </div>
              </dl>
            ) : (
              <p className="text-[12.5px] text-ink-muted leading-relaxed">
                {reportsError
                  ? `Data Report Installer belum dapat dimuat: ${reportsError}`
                  : 'Data Report Installer belum tersedia untuk sesi ini.'}
              </p>
            )}
          </section>

          {/* B. REPORT DISPATCH */}
          <section aria-label="Report Dispatch" className="p-4 space-y-3 min-w-0">
            <h3 className="font-display text-[13px] font-bold text-ink">
              B. Report Dispatch
            </h3>

            {session.dispatchReports.length > 0 ? (
              <div className="divide-y divide-border/80">
                {session.dispatchReports.map((ver, idx) => (
                  <dl
                    key={ver.id}
                    className={`space-y-2.5 text-[12.5px] ${idx > 0 ? 'pt-3' : ''} ${
                      idx < session.dispatchReports.length - 1 ? 'pb-3' : ''
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2">
                      <div className="min-w-0 space-y-0.5">
                        <dt className="text-[11px] font-medium text-ink-muted">Hasil Verifikasi</dt>
                        <dd className="flex items-center gap-2 flex-wrap">
                          <StatusText status={getDispatchDecisionLabel(ver.decision)} />
                        </dd>
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <dt className="text-[11px] font-medium text-ink-muted">Nama Dispatch</dt>
                        <dd className="font-semibold text-ink break-words">
                          {ver.verifiedByName || 'Dispatch'}
                        </dd>
                      </div>
                    </div>

                    {ver.resultStatus && (
                      <div className="min-w-0 space-y-0.5">
                        <dt className="text-[11px] font-medium text-ink-muted">Result Status</dt>
                        <dd className="font-semibold text-ink break-words">{ver.resultStatus}</dd>
                      </div>
                    )}

                    <div className="min-w-0 space-y-0.5">
                      <dt className="text-[11px] font-medium text-ink-muted">Remarks Dispatch</dt>
                      <dd className="text-[13px] text-ink-secondary whitespace-pre-wrap break-words leading-relaxed">
                        {ver.note || '—'}
                      </dd>
                    </div>

                    <div className="pt-2 border-t border-border/70 flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span>Waktu Verifikasi</span>
                      <span className="font-code tabular-nums text-ink-secondary">
                        {formatDateTimeWIB(ver.createdAt)}
                      </span>
                    </div>
                  </dl>
                ))}
              </div>
            ) : (
              <p className="text-[12.5px] text-ink-muted leading-relaxed">
                {verificationsTableMissing
                  ? 'Tabel verifications belum tersedia di Supabase.'
                  : verificationsError
                    ? `Data Report Dispatch belum dapat dimuat: ${verificationsError}`
                    : 'Belum ada verifikasi Dispatch untuk sesi ini.'}
              </p>
            )}
          </section>
        </div>
      )}
    </article>
  );
}

export function TicketReportsSection({
  orderId,
  scrollRoot,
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
  const verificationsTableMissing = isControlled
    ? prefetchedVerificationsTableMissing
    : Boolean(bundle?.verificationsTableMissing);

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
      {!activeLoading && !hasFatalSectionError && (reportsError || verificationsError) && (
        <div
          role="status"
          className="rounded-[12px] border border-status-pending-border bg-status-pending-bg px-3.5 py-2.5 text-[12px] text-status-pending flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.85} />
          <div className="min-w-0 space-y-0.5">
            {reportsError && <p className="break-words">{reportsError}</p>}
            {verificationsError && <p className="break-words">{verificationsError}</p>}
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
              reportsError={reportsError}
              verificationsError={verificationsError}
              verificationsTableMissing={verificationsTableMissing}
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
}

export function TicketActionFooter({
  order,
  canReschedule,
  onReschedule,
  onBack,
}: TicketActionFooterProps) {
  const statusMeta = getWoStatusMeta(order);

  return (
    <footer className="fixed bottom-0 left-0 right-0 z-40 bg-surface/95 backdrop-blur-sm border-t border-border pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_-8px_rgba(22,13,41,0.14)]">
      <div className="max-w-[1240px] mx-auto px-3 sm:px-5 lg:px-6 pt-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0 hidden sm:flex items-center gap-2 text-[12px] text-ink-secondary">
          {statusMeta.locked ? (
            <>
              <Lock className="w-4 h-4 text-primary shrink-0" strokeWidth={1.75} />
              <span className="truncate font-medium">
                Tiket berstatus <strong className="text-ink">{statusMeta.label}</strong> (tidak
                dapat dijadwalkan ulang).
              </span>
            </>
          ) : (
            <span className="truncate tabular-nums">
              WO <strong className="font-code text-ink">{order.ticketCode}</strong>
              <span className="mx-1.5 text-border" aria-hidden="true">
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
      zIndexClass="z-[55]"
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
