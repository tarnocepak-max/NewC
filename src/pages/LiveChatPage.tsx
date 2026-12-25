import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageSquare, Plus, RefreshCw, Search, X } from 'lucide-react';
import { LiveChatThread } from '../components/LiveChatThread';
import { LiveChatFullviewOverlay } from '../components/chat/LiveChatFullviewOverlay';
import { getWoStatusMeta } from '../components/installer/detail/woDetailUtils';
import { StatusText } from '../components/StatusText';
import { WoInfoModal } from '../components/WoInfoModal';
import { CounterBadge } from '../components/ui';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeWIB } from '../lib/date';
import {
  fetchConversations,
  isWorkOrderInChatScope,
  subscribeWoChatRealtime,
} from '../lib/chatOps';
import { fetchWorkOrders } from '../lib/workOrders';
import type { ConversationSummary, WorkOrderRow } from '../types/app';

interface LiveChatPageProps {
  initialWoId?: string | null;
  onOpenWhatsApp?: (order: WorkOrderRow) => void;
}

function getInitials(label: string): string {
  const cleaned = label.trim();
  if (!cleaned || cleaned === '—') return 'WO';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function LiveChatPage({ initialWoId }: LiveChatPageProps) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedWoId, setSelectedWoId] = useState<string | null>(initialWoId ?? null);
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(initialWoId));
  const [isDesktopLayout, setIsDesktopLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(min-width: 1024px)').matches
      : true,
  );
  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mqDesktop = window.matchMedia('(min-width: 1024px)');
    const mqMobile = window.matchMedia('(max-width: 767px)');
    const handleDesktopChange = (e: MediaQueryListEvent) => setIsDesktopLayout(e.matches);
    const handleMobileChange = (e: MediaQueryListEvent) => setIsMobileViewport(e.matches);
    setIsDesktopLayout(mqDesktop.matches);
    setIsMobileViewport(mqMobile.matches);
    mqDesktop.addEventListener('change', handleDesktopChange);
    mqMobile.addEventListener('change', handleMobileChange);
    return () => {
      mqDesktop.removeEventListener('change', handleDesktopChange);
      mqMobile.removeEventListener('change', handleMobileChange);
    };
  }, []);

  // Modal mulai percakapan WO baru
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [woSearch, setWoSearch] = useState('');
  const [woCandidates, setWoCandidates] = useState<WorkOrderRow[]>([]);
  const [loadingWoCandidates, setLoadingWoCandidates] = useState(false);
  const [extraSelectedWo, setExtraSelectedWo] = useState<WorkOrderRow | null>(null);

  // Modal informasi WO (baca saja)
  const [woInfoOpen, setWoInfoOpen] = useState(false);

  const loadConversations = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      const res = await fetchConversations(user);
      setConversations(res.conversations);
      setTableMissing(res.messagesTableMissing);
      setErrorMessage(res.error);
      if (!silent) setLoading(false);
    },
    [user],
  );

  useEffect(() => {
    void loadConversations(false);
  }, [loadConversations]);

  useEffect(() => {
    if (initialWoId) {
      setSelectedWoId(initialWoId);
      setMobileShowThread(true);
      setWoInfoOpen(false);
    }
  }, [initialWoId]);

  useEffect(() => {
    const unsubscribe = subscribeWoChatRealtime({
      onMessageEvent: () => void loadConversations(true),
      onReadEvent: () => void loadConversations(true),
    });
    return unsubscribe;
  }, [loadConversations]);

  useEffect(() => {
    if (!newChatOpen) return;
    let active = true;
    setLoadingWoCandidates(true);
    const timer = window.setTimeout(() => {
      void fetchWorkOrders({
        search: woSearch,
        status: '',
        dateFrom: '',
        dateTo: '',
        contractor: '',
        area: '',
        slot: '',
        installer: '',
        sortBy: 'updatedAt',
        sortDir: 'desc',
        page: 1,
        pageSize: 30,
      }).then((res) => {
        if (!active) return;
        const scoped = res.rows.filter((wo) => isWorkOrderInChatScope(wo, user));
        setWoCandidates(scoped);
        setLoadingWoCandidates(false);
      });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [newChatOpen, woSearch, user]);

  useEffect(() => {
    setWoInfoOpen(false);
  }, [selectedWoId]);

  useEffect(() => {
    if (!newChatOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNewChatOpen(false);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [newChatOpen]);

  const totalUnread = useMemo(
    () => conversations.reduce((acc, c) => acc + c.unreadCount, 0),
    [conversations],
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (unreadOnly && conv.unreadCount === 0) return false;
      if (q) {
        const hay = `${conv.woNumber} ${conv.customerName} ${conv.installerName} ${conv.area} ${conv.lastMessageBody}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [conversations, search, unreadOnly]);

  const selectedConversation = useMemo(() => {
    if (!selectedWoId) return null;
    return conversations.find((c) => c.woId === selectedWoId) ?? null;
  }, [conversations, selectedWoId]);

  const activeWorkOrder = useMemo(() => {
    const candidate =
      selectedConversation?.workOrder ??
      (extraSelectedWo?.id === selectedWoId ? extraSelectedWo : null);
    if (!candidate) return null;
    return isWorkOrderInChatScope(candidate, user) ? candidate : null;
  }, [selectedConversation, extraSelectedWo, selectedWoId, user]);

  const handleSelectConversation = (woId: string) => {
    setSelectedWoId(woId);
    setMobileShowThread(true);
  };

  const handleStartNewChat = (wo: WorkOrderRow) => {
    setExtraSelectedWo(wo);
    setSelectedWoId(wo.id);
    setMobileShowThread(true);
    setNewChatOpen(false);
  };

  const handleSilentRefresh = useCallback(() => {
    void loadConversations(true);
  }, [loadConversations]);

  const handleWorkOrderResolved = useCallback((wo: WorkOrderRow | null) => {
    if (wo) {
      setExtraSelectedWo(wo);
    }
  }, []);

  const handleCloseMobileThread = useCallback(() => {
    setWoInfoOpen(false);
    setMobileShowThread(false);
  }, []);

  const activeStatusMeta = useMemo(
    () => (activeWorkOrder ? getWoStatusMeta(activeWorkOrder) : null),
    [activeWorkOrder],
  );
  const mobileFullviewOpen = isMobileViewport && mobileShowThread && Boolean(selectedWoId);

  const containerHeightClass =
    user?.role === 'installer'
      ? 'h-[calc(100dvh-56px-56px-32px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[380px]'
      : 'h-[calc(100dvh-56px-32px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[420px]';

  return (
    <div className="w-full">
      <div
        className={`grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[348px_minmax(0,1fr)] border border-border bg-white rounded-[12px] overflow-hidden shadow-[0_2px_10px_-4px_rgba(22,13,41,0.08)] ${containerHeightClass}`}
      >
        {/* Panel Kiri: Daftar Percakapan */}
        <aside
          aria-label="Daftar percakapan"
          className={`border-b lg:border-b-0 lg:border-r border-border flex flex-col min-h-0 bg-white ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="px-3.5 py-3 border-b border-border space-y-2.5 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <h2 className="text-[14px] font-semibold font-display text-ink truncate">
                  Percakapan
                </h2>
                {totalUnread > 0 && (
                  <span className="text-[11px] font-semibold text-primary tabular-nums">
                    {totalUnread} belum dibaca
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  aria-label="Mulai chat Work Order baru"
                  className="h-8 px-2.5 bg-primary hover:bg-primary-hover text-white rounded-[8px] text-[12px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2} />
                  <span>WO Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadConversations(false)}
                  aria-label="Muat ulang daftar percakapan"
                  className="w-8 h-8 border border-border bg-white hover:bg-hover rounded-[8px] text-ink-secondary inline-flex items-center justify-center shrink-0 cursor-pointer transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              </div>
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari WO, pelanggan, atau pesan..."
                aria-label="Cari percakapan"
                className="w-full h-9 pl-8 pr-8 text-[12px] bg-canvas border border-border rounded-[8px] text-ink placeholder:text-ink-muted focus:bg-white focus:border-primary transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Bersihkan pencarian"
                  className="w-6 h-6 rounded-full text-ink-muted hover:text-ink hover:bg-hover inline-flex items-center justify-center absolute right-1.5 top-1/2 -translate-y-1/2 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Filter percakapan"
              className="flex items-center gap-1 p-1 bg-primary-soft/70 rounded-[8px]"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!unreadOnly}
                onClick={() => setUnreadOnly(false)}
                className={`flex-1 h-7 text-[12px] font-medium rounded-[6px] cursor-pointer tabular-nums transition-colors ${
                  !unreadOnly
                    ? 'bg-white text-primary font-semibold shadow-[0_1px_2px_rgba(22,13,41,0.08)]'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Semua ({conversations.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={unreadOnly}
                onClick={() => setUnreadOnly(true)}
                className={`flex-1 h-7 text-[12px] font-medium rounded-[6px] cursor-pointer tabular-nums transition-colors ${
                  unreadOnly
                    ? 'bg-white text-primary font-semibold shadow-[0_1px_2px_rgba(22,13,41,0.08)]'
                    : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Belum Dibaca ({totalUnread})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-border/70">
            {loading ? (
              <div className="p-3 space-y-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div key={n} className="h-16 rounded-[10px] skeleton-shimmer" />
                ))}
              </div>
            ) : errorMessage ? (
              <div className="p-4 text-[12px] text-status-cancel leading-relaxed">
                {tableMissing
                  ? errorMessage
                  : `Gagal memuat daftar percakapan: ${errorMessage}`}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-ink-muted space-y-2">
                <div className="w-10 h-10 rounded-full bg-primary-soft text-primary inline-flex items-center justify-center mx-auto">
                  <MessageSquare className="w-5 h-5" strokeWidth={1.6} />
                </div>
                <p className="font-medium text-ink-secondary">
                  {unreadOnly
                    ? 'Semua percakapan sudah dibaca'
                    : 'Belum ada percakapan aktif'}
                </p>
                {user?.role === 'leader' && !unreadOnly && (
                  <p className="text-[11px] text-ink-muted leading-relaxed">
                    Hanya menampilkan percakapan Work Order dalam cakupan kontraktor dan area Anda.
                  </p>
                )}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const active = conv.woId === selectedWoId;
                const initials = getInitials(
                  conv.customerName && conv.customerName !== '—'
                    ? conv.customerName
                    : conv.woNumber,
                );
                return (
                  <button
                    key={conv.woId}
                    type="button"
                    onClick={() => handleSelectConversation(conv.woId)}
                    aria-current={active ? 'true' : undefined}
                    className={`w-full text-left px-3.5 py-3 flex items-start gap-2.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-selected'
                        : 'bg-white hover:bg-hover/65'
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      className={`w-9 h-9 rounded-full shrink-0 inline-flex items-center justify-center text-[12px] font-semibold font-display ${
                        active
                          ? 'bg-primary text-white'
                          : 'bg-primary-soft text-primary'
                      }`}
                    >
                      {initials}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`text-[13px] truncate tabular-nums ${
                            active || conv.unreadCount > 0
                              ? 'font-semibold text-deep'
                              : 'font-semibold text-ink'
                          }`}
                        >
                          {conv.woNumber}
                        </span>
                        <span className="text-[11px] text-ink-muted tabular-nums shrink-0">
                          {formatDateTimeWIB(conv.lastMessageAt)}
                        </span>
                      </div>

                      <p className="text-[12px] text-ink-secondary truncate mt-0.5">
                        {[conv.customerName, conv.installerName]
                          .filter((v) => v && v !== '—')
                          .join(' · ') || '—'}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p className="text-[12px] text-ink-muted truncate min-w-0">
                          <span className="font-medium text-ink-secondary">
                            {conv.lastSenderName}:
                          </span>{' '}
                          {conv.lastMessageBody}
                        </p>
                        {conv.unreadCount > 0 && (
                          <CounterBadge
                            count={conv.unreadCount}
                            variant="neon-reschedule"
                          />
                        )}
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Panel Kanan: Percakapan Aktif (inline pada >=768px; di <768px dirender lewat portal fullview di bawah agar tidak double-mount) */}
        <section
          aria-label="Ruang percakapan aktif"
          className={`flex flex-col min-h-0 bg-white ${
            !mobileShowThread || mobileFullviewOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!selectedWoId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 bg-[#fcfbff] [background-image:radial-gradient(#e4d8f5_1px,transparent_1px)] [background-size:18px_18px]">
              <div className="w-12 h-12 rounded-2xl bg-primary-soft text-primary inline-flex items-center justify-center mb-3 border border-lilac-soft/60">
                <MessageSquare className="w-6 h-6" strokeWidth={1.6} />
              </div>
              <p className="text-[14px] font-semibold font-display text-ink">
                Pilih percakapan Work Order
              </p>
              <p className="text-[12px] text-ink-muted mt-1 max-w-xs leading-relaxed">
                Pilih thread di daftar sebelah kiri atau tekan WO Baru untuk membuka percakapan Work Order.
              </p>
            </div>
          ) : !mobileFullviewOpen ? (
            <div className="flex flex-col h-full min-h-0">
              <LiveChatThread
                woId={selectedWoId}
                workOrder={activeWorkOrder}
                isVisible={isDesktopLayout || mobileShowThread}
                onBack={() => setMobileShowThread(false)}
                onOpenWoInfo={activeWorkOrder ? () => setWoInfoOpen(true) : undefined}
                onMessagesRead={handleSilentRefresh}
                onMessageSent={handleSilentRefresh}
                onWorkOrderResolved={handleWorkOrderResolved}
              />
            </div>
          ) : null}
        </section>
      </div>

      {/* Overlay Fullview Layar Penuh di HP (<768px) memakai komponen bersama dengan Detail WO */}
      {mobileFullviewOpen && selectedWoId && (
        <LiveChatFullviewOverlay
          open={mobileFullviewOpen}
          ariaLabel={`LiveChat Work Order ${activeWorkOrder?.ticketCode || selectedWoId}`}
          onClose={handleCloseMobileThread}
          suspendEscape={woInfoOpen}
          sidePanelOnDesktop={false}
        >
          <LiveChatThread
            woId={selectedWoId}
            workOrder={activeWorkOrder}
            isVisible
            compact
            woStatusLabel={activeStatusMeta?.label}
            woStatusClassName={activeStatusMeta?.className}
            onBack={handleCloseMobileThread}
            onOpenWoInfo={activeWorkOrder ? () => setWoInfoOpen(true) : undefined}
            onMessagesRead={handleSilentRefresh}
            onMessageSent={handleSilentRefresh}
            onWorkOrderResolved={handleWorkOrderResolved}
          />
        </LiveChatFullviewOverlay>
      )}

      {/* Modal Informasi WO (Baca Saja) */}
      <WoInfoModal
        order={activeWorkOrder}
        open={woInfoOpen}
        onClose={() => setWoInfoOpen(false)}
        stacked={mobileFullviewOpen}
      />

      {/* Modal Mulai Chat WO Baru */}
      {newChatOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mulai chat Work Order baru"
          className="fixed inset-0 z-modal bg-deep/35 flex items-center justify-center p-4"
          onClick={() => setNewChatOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white border border-border rounded-[12px] overflow-hidden shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border bg-primary-soft/50 flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold font-display text-ink">
                Pilih Work Order
              </h3>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                aria-label="Tutup dialog"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[8px] text-ink-secondary cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="p-3 border-b border-border">
              <input
                type="text"
                autoFocus
                value={woSearch}
                onChange={(e) => setWoSearch(e.target.value)}
                placeholder="Cari nomor WO atau nama pelanggan..."
                aria-label="Cari Work Order"
                className="w-full h-9 px-3 text-[12px] bg-canvas border border-border rounded-[8px] text-ink focus:bg-white focus:border-primary"
              />
            </div>
            <div className="max-h-[340px] overflow-y-auto divide-y divide-border/70">
              {loadingWoCandidates ? (
                <div className="p-6 text-center text-[12px] text-ink-muted">
                  Mencari Work Order...
                </div>
              ) : woCandidates.length === 0 ? (
                <div className="p-6 text-center text-[12px] text-ink-muted">
                  Tidak ada Work Order dalam cakupan akses Anda.
                </div>
              ) : (
                woCandidates.map((wo) => (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => handleStartNewChat(wo)}
                    className="w-full text-left px-4 py-2.5 hover:bg-hover cursor-pointer transition-colors"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink tabular-nums">
                        {wo.ticketCode}
                      </span>
                      <StatusText status={wo.status} />
                    </div>
                    <p className="text-[12px] text-ink-secondary truncate mt-0.5">
                      {[wo.customerName, wo.area, wo.installer || 'Tanpa installer']
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
