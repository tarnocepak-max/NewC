import { useCallback, useEffect, useState } from 'react';
import {
  CalendarClock,
  Check,
  Copy,
  ImageOff,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  DetailFetchResult,
  WoEventRecord,
  WoPhotoRecord,
  WoReportRecord,
  WorkOrderRow,
} from '../types/app';
import { StatusText } from './StatusText';
import { LiveChatThread } from './LiveChatThread';
import {
  formatDateTimeWIB,
  formatDateWIB,
  formatOverdueDuration,
  getOverdueDaysWIB,
  isOverdueStatusFinal,
} from '../lib/date';
import { buildWorkOrderSummary, copyTextToClipboard } from '../lib/workOrders';
import {
  fetchWoEvents,
  fetchWoPhotos,
  fetchWoReports,
} from '../lib/workOrderDetails';

type DetailTab = 'data' | 'foto' | 'laporan' | 'chat' | 'events';

interface WorkOrderSidePanelProps {
  order: WorkOrderRow | null;
  onClose: () => void;
  onReschedule?: (order: WorkOrderRow) => void;
}

const TABS: Array<{ id: DetailTab; label: string }> = [
  { id: 'data', label: 'Data' },
  { id: 'foto', label: 'Foto' },
  { id: 'laporan', label: 'Laporan' },
  { id: 'chat', label: 'Chat' },
  { id: 'events', label: 'Riwayat' },
];

export function WorkOrderSidePanel({
  order,
  onClose,
  onReschedule,
}: WorkOrderSidePanelProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('data');
  const [copied, setCopied] = useState(false);

  const [photosState, setPhotosState] = useState<DetailFetchResult<WoPhotoRecord> | null>(null);
  const [reportsState, setReportsState] = useState<DetailFetchResult<WoReportRecord> | null>(null);
  const [eventsState, setEventsState] = useState<DetailFetchResult<WoEventRecord> | null>(null);
  const [loadingTab, setLoadingTab] = useState<DetailTab | null>(null);

  const [lightboxPhoto, setLightboxPhoto] = useState<WoPhotoRecord | null>(null);
  const [brokenPhotoIds, setBrokenPhotoIds] = useState<Set<string>>(() => new Set());

  const orderId = order?.id ?? '';

  // Reset state setiap kali order berganti
  useEffect(() => {
    setActiveTab('data');
    setCopied(false);
    setPhotosState(null);
    setReportsState(null);
    setEventsState(null);
    setLightboxPhoto(null);
    setBrokenPhotoIds(new Set());
  }, [orderId]);

  useEffect(() => {
    if (!order) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightboxPhoto) {
          setLightboxPhoto(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [order, lightboxPhoto, onClose]);

  const loadTabData = useCallback(
    async (tab: DetailTab, force = false) => {
      if (!orderId || tab === 'data') return;

      if (tab === 'foto' && (force || !photosState)) {
        setLoadingTab('foto');
        const res = await fetchWoPhotos(orderId);
        setPhotosState(res);
        setLoadingTab(null);
      } else if (tab === 'laporan' && (force || !reportsState)) {
        setLoadingTab('laporan');
        const res = await fetchWoReports(orderId);
        setReportsState(res);
        setLoadingTab(null);
      } else if (tab === 'events' && (force || !eventsState)) {
        setLoadingTab('events');
        const res = await fetchWoEvents(orderId);
        setEventsState(res);
        setLoadingTab(null);
      }
    },
    [orderId, photosState, reportsState, eventsState],
  );

  useEffect(() => {
    if (order && activeTab !== 'data' && activeTab !== 'chat') {
      void loadTabData(activeTab);
    }
  }, [order, activeTab, loadTabData]);

  if (!order) return null;

  const overdueDays = getOverdueDaysWIB(order.scheduledAt, order.status);
  const canReschedule = Boolean(onReschedule && !isOverdueStatusFinal(order.status));

  const handleCopySummary = async () => {
    const summary = buildWorkOrderSummary(order);
    const ok = await copyTextToClipboard(summary);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const phoneValues = [order.phone1, order.phone2, order.phone3].filter(Boolean);
  const detailFields: Array<{ label: string; value: string; mono?: boolean }> = [
    { label: 'WO Number', value: order.ticketCode || '—', mono: true },
    { label: 'Sumber', value: order.source || '—' },
    { label: 'Kategori', value: order.serviceType || '—' },
    { label: 'Jadwal (WIB)', value: formatDateWIB(order.scheduledAt), mono: true },
    { label: 'Slot Waktu', value: order.slotTime || '—', mono: true },
    { label: 'ID Pelanggan', value: order.customerId || '—', mono: true },
    { label: 'Nama Pelanggan', value: order.customerName || '—' },
    { label: 'Telepon', value: phoneValues.length > 0 ? phoneValues.join(' · ') : '—', mono: true },
    { label: 'Alamat Utama', value: order.address || '—' },
    { label: 'Alamat Alternatif', value: order.streetAlt || '—' },
    { label: 'Cluster', value: order.clusterName || '—' },
    { label: 'Area', value: order.area || '—' },
    { label: 'FDT Code', value: order.fdtCode || '—', mono: true },
    { label: 'FAT Code', value: order.fatCode || '—', mono: true },
    { label: 'Kontraktor', value: order.contractor || '—' },
    { label: 'Installer', value: order.installer || '—' },
    { label: 'Diperbarui (WIB)', value: formatDateTimeWIB(order.updatedAt), mono: true },
  ];

  const renderTabNotice = (
    res: { state: 'ready' | 'unconfigured' | 'table_missing' | 'error'; message: string | null } | null,
    emptyText: string,
  ) => {
    if (!res) return null;
    if (res.state !== 'ready') {
      return (
        <div className="border border-border bg-secondary rounded-[6px] px-3.5 py-4 text-[13px] text-ink-secondary">
          <p className="font-medium text-ink mb-1">
            {res.state === 'table_missing'
              ? 'Tabel detail belum tersedia'
              : res.state === 'error'
                ? 'Gagal memuat data'
                : 'Belum terhubung'}
          </p>
          <p>{res.message}</p>
        </div>
      );
    }
    return (
      <div className="border border-border bg-secondary rounded-[6px] px-3.5 py-6 text-center text-[13px] text-ink-muted">
        {emptyText}
      </div>
    );
  };

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <div className="fixed inset-0 bg-black/25" onClick={onClose} aria-hidden="true" />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label={`Detail Tiket ${order.ticketCode}`}
        className="relative z-10 w-full max-w-[520px] h-full bg-white border-l border-border flex flex-col"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0 flex items-center gap-2">
            <h2 className="text-[14px] font-semibold text-ink truncate tabular-nums">
              {order.ticketCode}
            </h2>
            <StatusText status={order.status} />
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className={`h-8 px-2.5 border rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer ${
                copied
                  ? 'border-status-done-border bg-status-done-bg text-status-done'
                  : 'border-border bg-white hover:bg-hover text-ink-secondary'
              }`}
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Salin Ringkasan</span>
                </>
              )}
            </button>
            {canReschedule && (
              <button
                type="button"
                onClick={() => onReschedule?.(order)}
                className="h-8 px-2.5 border border-primary bg-primary hover:bg-primary-hover rounded-[6px] text-[12px] font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Reschedule</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panel detail"
              className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink-secondary shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" strokeWidth={1.75} />
            </button>
          </div>
        </div>

        {/* Overdue strip */}
        {overdueDays > 0 && (
          <div className="px-4 py-2 bg-status-cancel-bg border-b border-status-cancel-border flex items-center justify-between gap-2 text-[12px] text-status-cancel shrink-0">
            <span className="font-medium tabular-nums">
              Overdue {formatOverdueDuration(overdueDays)} dari jadwal {formatDateWIB(order.scheduledAt)}
            </span>
          </div>
        )}

        {/* Tabs */}
        <nav
          aria-label="Tab detail Work Order"
          className="px-4 border-b border-border flex items-center gap-5 overflow-x-auto shrink-0"
        >
          {TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-2.5 text-[13px] font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  active
                    ? 'border-primary text-primary'
                    : 'border-transparent text-ink-muted hover:text-ink'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Body */}
        <div
          className={
            activeTab === 'chat'
              ? 'flex-1 min-h-0 flex flex-col overflow-hidden'
              : 'flex-1 overflow-y-auto p-4'
          }
        >
          {activeTab === 'data' && (
            <div className="space-y-4">
              <dl className="divide-y divide-border border border-border rounded-[6px]">
                {detailFields.map((field) => (
                  <div
                    key={field.label}
                    className="px-3 py-2 flex flex-col sm:flex-row sm:gap-3"
                  >
                    <dt className="text-[12px] text-ink-muted sm:w-36 shrink-0">
                      {field.label}
                    </dt>
                    <dd
                      className={`text-[13px] text-ink min-w-0 break-words ${
                        field.mono ? 'tabular-nums' : ''
                      }`}
                    >
                      {field.value}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {activeTab === 'foto' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ink">
                  Lampiran Foto
                </h3>
                <button
                  type="button"
                  onClick={() => void loadTabData('foto', true)}
                  className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" strokeWidth={1.75} />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {loadingTab === 'foto' ? (
                <div className="py-8 text-center text-[13px] text-ink-muted">
                  Memuat foto...
                </div>
              ) : !photosState || photosState.state !== 'ready' || photosState.items.length === 0 ? (
                renderTabNotice(photosState, 'Belum ada foto yang diunggah untuk tiket ini.')
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  {photosState.items.map((photo) => {
                    const isBroken = !photo.url || brokenPhotoIds.has(photo.id);
                    return (
                      <button
                        key={photo.id}
                        type="button"
                        onClick={() => {
                          if (!isBroken) setLightboxPhoto(photo);
                        }}
                        className="text-left border border-border rounded-[6px] overflow-hidden bg-white hover:border-ink-muted cursor-pointer"
                      >
                        <div className="aspect-[4/3] bg-hover flex items-center justify-center overflow-hidden">
                          {isBroken ? (
                            <div className="flex flex-col items-center gap-1 text-ink-muted text-[12px] px-2 text-center">
                              <ImageOff className="w-5 h-5" strokeWidth={1.5} />
                              <span>Gambar tidak tersedia</span>
                            </div>
                          ) : (
                            <img
                              src={photo.url}
                              alt={photo.caption || photo.category || 'Foto Work Order'}
                              referrerPolicy="no-referrer"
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
                        </div>
                        <div className="px-2.5 py-2 space-y-0.5">
                          <p className="text-[12px] font-medium text-ink truncate">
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
            </div>
          )}

          {activeTab === 'laporan' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ink">
                  Laporan Pekerjaan
                </h3>
                <button
                  type="button"
                  onClick={() => void loadTabData('laporan', true)}
                  className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" strokeWidth={1.75} />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {loadingTab === 'laporan' ? (
                <div className="py-8 text-center text-[13px] text-ink-muted">
                  Memuat laporan...
                </div>
              ) : !reportsState || reportsState.state !== 'ready' || reportsState.items.length === 0 ? (
                renderTabNotice(reportsState, 'Belum ada laporan lapangan untuk tiket ini.')
              ) : (
                <div className="space-y-2.5">
                  {reportsState.items.map((rep) => (
                    <article
                      key={rep.id}
                      className="border border-border rounded-[6px] p-3 space-y-1.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <h4 className="text-[13px] font-semibold text-ink truncate">
                          {rep.title}
                        </h4>
                        {rep.status && <StatusText status={rep.status} />}
                      </div>
                      <p className="text-[13px] text-ink-secondary whitespace-pre-wrap break-words">
                        {rep.summary || '—'}
                      </p>
                      <p className="text-[11px] text-ink-muted tabular-nums">
                        {[rep.author || 'Anonim', formatDateTimeWIB(rep.createdAt)]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {activeTab === 'chat' && (
            <div className="flex-1 min-h-0 flex flex-col">
              <LiveChatThread woId={order.id} workOrder={order} />
            </div>
          )}

          {activeTab === 'events' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-ink">
                  Riwayat wo_events
                </h3>
                <button
                  type="button"
                  onClick={() => void loadTabData('events', true)}
                  className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" strokeWidth={1.75} />
                  <span>Muat Ulang</span>
                </button>
              </div>

              {loadingTab === 'events' ? (
                <div className="py-8 text-center text-[13px] text-ink-muted">
                  Memuat riwayat event...
                </div>
              ) : !eventsState || eventsState.state !== 'ready' || eventsState.items.length === 0 ? (
                renderTabNotice(eventsState, 'Belum ada catatan riwayat wo_events untuk tiket ini.')
              ) : (
                <ol className="divide-y divide-border border border-border rounded-[6px]">
                  {eventsState.items.map((ev) => (
                    <li key={ev.id} className="px-3 py-2.5 space-y-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[13px] font-semibold text-ink">
                          {ev.eventType}
                        </span>
                        <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                          {formatDateTimeWIB(ev.createdAt)}
                        </span>
                      </div>
                      {ev.description && (
                        <p className="text-[13px] text-ink-secondary break-words">
                          {ev.description}
                        </p>
                      )}
                      {(ev.actorName || ev.actorRole) && (
                        <p className="text-[11px] text-ink-muted">
                          {[ev.actorName, ev.actorRole].filter(Boolean).join(' · ')}
                        </p>
                      )}
                      {ev.metadata && Object.keys(ev.metadata).length > 0 && (
                        <div className="mt-1 pt-1 border-t border-hover text-[11px] text-ink-secondary flex flex-wrap gap-x-3 gap-y-0.5 tabular-nums">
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
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-border flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </aside>

      {/* Lightbox Foto */}
      {lightboxPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto"
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxPhoto(null)}
        >
          <div
            className="relative max-w-4xl w-full bg-white rounded-[6px] overflow-hidden border border-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink truncate">
                  {lightboxPhoto.caption || lightboxPhoto.category || 'Foto Work Order'}
                </p>
                <p className="text-[11px] text-ink-muted tabular-nums">
                  {[
                    lightboxPhoto.category,
                    lightboxPhoto.uploadedBy,
                    formatDateTimeWIB(lightboxPhoto.createdAt),
                  ]
                    .filter((v) => v && v !== '—')
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Tutup pratinjau foto"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink-secondary shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="bg-ink flex items-center justify-center max-h-[75vh] overflow-hidden">
              <img
                src={lightboxPhoto.url}
                alt={lightboxPhoto.caption || 'Foto Work Order'}
                referrerPolicy="no-referrer"
                className="max-h-[75vh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
