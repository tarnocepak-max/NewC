import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageSquare, Plus, RefreshCw, Search, X } from 'lucide-react';
import { LiveChatThread } from '../components/LiveChatThread';
import { LiveChatFullviewOverlay } from '../components/chat/LiveChatFullviewOverlay';
import {
  LiveChatThemeProvider,
  useLiveChatTheme,
} from '../components/chat/LiveChatThemeContext';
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
  sumConversationUnread,
} from '../lib/chatOps';
import { fetchWorkOrders } from '../lib/workOrders';
import type { ConversationSummary, WorkOrderRow } from '../types/app';
import './livechat-inbox-glass.css';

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

export function LiveChatPage(props: LiveChatPageProps) {
  return (
    <LiveChatThemeProvider>
      <LiveChatPageInner {...props} />
    </LiveChatThemeProvider>
  );
}

function LiveChatPageInner({ initialWoId }: LiveChatPageProps) {
  const { user } = useAuth();
  const { theme, isDark } = useLiveChatTheme();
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
    () => sumConversationUnread(conversations),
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
      ? 'h-[calc(100dvh-70px-56px-32px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[380px]'
      : 'h-[calc(100dvh-70px-32px-env(safe-area-inset-top)-env(safe-area-inset-bottom))] min-h-[420px]';

  return (
    <div className="w-full" data-livechat-theme={theme}>
      <div
        style={
          isDark
            ? {
                backgroundColor: 'var(--lc-panel-bg)',
                borderColor: 'var(--lc-panel-border)',
                color: 'var(--lc-panel-ink)',
              }
            : undefined
        }
        className={`mj-livechat-frame-glass grid grid-cols-1 lg:grid-cols-[320px_minmax(0,1fr)] xl:grid-cols-[348px_minmax(0,1fr)] border rounded-[16px] overflow-hidden shadow-[0_6px_24px_-10px_rgba(31,16,43,0.18)] transition-colors duration-200 ${containerHeightClass}`}
      >
        {/* Panel Kiri: Daftar Percakapan (latar polos senada, tanpa lengkungan pelangi) */}
        <aside
          aria-label="Daftar percakapan"
          style={
            isDark
              ? {
                  backgroundColor: 'var(--lc-panel-bg)',
                  borderColor: 'var(--lc-panel-border)',
                }
              : undefined
          }
          className={`mj-livechat-inbox-glass border-b lg:border-b-0 lg:border-r flex flex-col min-h-0 transition-colors duration-200 ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div
            style={isDark ? { borderColor: 'var(--lc-panel-border)' } : undefined}
            className="mj-inbox-header px-3.5 py-3 border-b space-y-2.5 shrink-0"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-1.5">
                <h2
                  style={isDark ? { color: 'var(--lc-panel-ink)' } : undefined}
                  className="mj-inbox-title text-[15px] font-semibold font-display truncate shrink-0"
                >
                  Percakapan
                </h2>
                {totalUnread > 0 && (
                  <span
                    className={`mj-inbox-unread-pill text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                      isDark ? 'text-[#D8ADFF]' : 'text-primary'
                    }`}
                  >
                    {totalUnread} belum dibaca
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setNewChatOpen(true)}
                  aria-label="Mulai chat Work Order baru"
                  style={
                    isDark
                      ? {
                          backgroundColor: 'var(--lc-accent-bg)',
                          color: 'var(--lc-accent-fg)',
                        }
                      : undefined
                  }
                  className={`mj-inbox-btn-primary h-9 px-3 rounded-full text-[12px] font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer ${
                    isDark ? 'hover:opacity-90 transition-opacity' : ''
                  }`}
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={2.2} />
                  <span>WO Baru</span>
                </button>
                <button
                  type="button"
                  onClick={() => void loadConversations(false)}
                  aria-label="Muat ulang daftar percakapan"
                  style={
                    isDark
                      ? {
                          backgroundColor: 'var(--lc-panel-surface)',
                          borderColor: 'var(--lc-panel-border)',
                          color: 'var(--lc-panel-ink-secondary)',
                        }
                      : undefined
                  }
                  className={`mj-inbox-btn-icon w-9 h-9 border rounded-full inline-flex items-center justify-center shrink-0 cursor-pointer ${
                    isDark ? 'hover:opacity-85 transition-opacity' : ''
                  }`}
                >
                  <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.9} />
                </button>
              </div>
            </div>

            <div className="mj-search-morph mj-search-morph-wrap mj-inbox-search-wrap relative">
              <Search
                style={isDark ? { color: 'var(--lc-panel-ink-muted)' } : undefined}
                className="mj-search-morph-icon mj-inbox-search-icon w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.9}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari WO, pelanggan, atau pesan..."
                aria-label="Cari percakapan"
                style={
                  isDark
                    ? {
                        backgroundColor: 'var(--lc-input-bg)',
                        borderColor: 'var(--lc-panel-border)',
                        color: 'var(--lc-panel-ink)',
                      }
                    : undefined
                }
                className={`mj-inbox-search-input w-full h-9 pl-9 pr-9 text-[12.5px] border rounded-full focus:outline-none ${
                  isDark
                    ? 'focus:ring-2 focus:ring-[#8A0CFF]/35 transition-colors placeholder:text-[#ABA0C7]'
                    : 'placeholder:text-[#75829B]'
                }`}
              />
              {search && (
                <button
                  type="button"
                  onClick={() => setSearch('')}
                  aria-label="Bersihkan pencarian"
                  style={isDark ? { color: 'var(--lc-panel-ink-muted)' } : undefined}
                  className={`mj-inbox-search-clear w-7 h-7 rounded-full inline-flex items-center justify-center absolute right-1 top-1/2 -translate-y-1/2 cursor-pointer ${
                    isDark ? 'hover:bg-black/10' : ''
                  }`}
                >
                  <X className="w-3.5 h-3.5" strokeWidth={2} />
                </button>
              )}
            </div>

            <div
              role="tablist"
              aria-label="Filter percakapan"
              data-active-tab={unreadOnly ? 'unread' : 'all'}
              style={isDark ? { backgroundColor: 'var(--lc-tab-track)' } : undefined}
              className="mj-inbox-tabs flex items-center gap-1 p-1 rounded-full"
            >
              <button
                type="button"
                role="tab"
                aria-selected={!unreadOnly}
                onClick={() => setUnreadOnly(false)}
                style={
                  isDark
                    ? !unreadOnly
                      ? {
                          backgroundColor: 'var(--lc-tab-active-bg)',
                          color: 'var(--lc-tab-active-fg)',
                        }
                      : { color: 'var(--lc-panel-ink-secondary)' }
                    : undefined
                }
                className={`mj-inbox-tab flex-1 h-8 text-[12px] rounded-full cursor-pointer tabular-nums whitespace-nowrap ${
                  isDark
                    ? `transition-colors ${
                        !unreadOnly ? 'font-semibold shadow-2xs' : 'font-medium hover:opacity-85'
                      }`
                    : !unreadOnly
                      ? 'font-semibold'
                      : 'font-medium'
                }`}
              >
                Semua ({conversations.length})
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={unreadOnly}
                onClick={() => setUnreadOnly(true)}
                style={
                  isDark
                    ? unreadOnly
                      ? {
                          backgroundColor: 'var(--lc-tab-active-bg)',
                          color: 'var(--lc-tab-active-fg)',
                        }
                      : { color: 'var(--lc-panel-ink-secondary)' }
                    : undefined
                }
                className={`mj-inbox-tab flex-1 h-8 text-[12px] rounded-full cursor-pointer tabular-nums whitespace-nowrap ${
                  isDark
                    ? `transition-colors ${
                        unreadOnly ? 'font-semibold shadow-2xs' : 'font-medium hover:opacity-85'
                      }`
                    : unreadOnly
                      ? 'font-semibold'
                      : 'font-medium'
                }`}
              >
                Belum Dibaca ({totalUnread})
              </button>
            </div>
          </div>

          <div
            style={isDark ? { borderColor: 'var(--lc-panel-border)' } : undefined}
            className={`mj-inbox-list flex-1 overflow-y-auto lc-scroll-area ${
              isDark ? 'divide-y' : ''
            }`}
          >
            {loading ? (
              <div className="p-3 space-y-2">
                {[1, 2, 3, 4, 5].map((n) => (
                  <div
                    key={n}
                    className={`h-16 rounded-[14px] ${
                      isDark ? 'skeleton-shimmer-dark' : 'mj-inbox-skeleton'
                    }`}
                  />
                ))}
              </div>
            ) : errorMessage ? (
              <div
                className={`mj-inbox-error p-4 text-[12px] leading-relaxed ${
                  isDark ? 'text-rose-300' : 'text-status-cancel'
                }`}
              >
                {tableMissing
                  ? errorMessage
                  : `Gagal memuat daftar percakapan: ${errorMessage}`}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div
                style={isDark ? { color: 'var(--lc-panel-ink-muted)' } : undefined}
                className="p-6 text-center text-[12px] space-y-2"
              >
                <div
                  style={
                    isDark
                      ? {
                          backgroundColor: 'var(--lc-panel-selected)',
                          color: '#E9D8FD',
                        }
                      : undefined
                  }
                  className="mj-inbox-empty-icon w-11 h-11 rounded-full inline-flex items-center justify-center mx-auto"
                >
                  <MessageSquare className="w-5 h-5" strokeWidth={1.7} />
                </div>
                <p
                  style={isDark ? { color: 'var(--lc-panel-ink-secondary)' } : undefined}
                  className="mj-inbox-empty-title font-medium"
                >
                  {unreadOnly
                    ? 'Semua percakapan sudah dibaca'
                    : 'Belum ada percakapan aktif'}
                </p>
                {user?.role === 'leader' && !unreadOnly && (
                  <p className="mj-inbox-empty-text text-[11px] leading-relaxed">
                    Hanya menampilkan percakapan Work Order dalam cakupan kontraktor dan area Anda.
                  </p>
                )}
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const active = conv.woId === selectedWoId;
                const hasUnread = conv.unreadCount > 0;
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
                    style={
                      isDark
                        ? {
                            backgroundColor: active
                              ? 'var(--lc-panel-selected)'
                              : 'var(--lc-panel-surface)',
                            borderColor: 'var(--lc-panel-border)',
                          }
                        : undefined
                    }
                    className={`mj-inbox-row w-full text-left px-3.5 py-3 flex items-start gap-2.5 cursor-pointer ${
                      active ? 'mj-inbox-row-active' : ''
                    } ${hasUnread ? 'mj-inbox-row-unread' : ''} ${
                      isDark ? 'transition-colors hover:bg-[#2A2140]' : ''
                    }`}
                  >
                    <div
                      aria-hidden="true"
                      style={
                        isDark
                          ? active
                            ? { backgroundColor: '#8A0CFF', color: '#FFFFFF' }
                            : {
                                backgroundColor: '#2A2140',
                                color: '#E9D8FD',
                              }
                          : undefined
                      }
                      className="mj-inbox-avatar w-10 h-10 rounded-full shrink-0 inline-flex items-center justify-center text-[12px] font-semibold font-display"
                    >
                      {initials}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          style={isDark ? { color: 'var(--lc-panel-ink)' } : undefined}
                          className="mj-inbox-wo text-[13px] font-semibold truncate tabular-nums"
                        >
                          {conv.woNumber}
                        </span>
                        <span
                          style={isDark ? { color: 'var(--lc-panel-ink-muted)' } : undefined}
                          className="mj-inbox-time text-[10.5px] tabular-nums shrink-0"
                        >
                          {formatDateTimeWIB(conv.lastMessageAt)}
                        </span>
                      </div>

                      <p
                        style={isDark ? { color: 'var(--lc-panel-ink-secondary)' } : undefined}
                        className="mj-inbox-meta text-[12px] truncate mt-0.5"
                      >
                        {[conv.customerName, conv.installerName]
                          .filter((v) => v && v !== '—')
                          .join(' · ') || '—'}
                      </p>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          style={isDark ? { color: 'var(--lc-panel-ink-muted)' } : undefined}
                          className="mj-inbox-preview text-[12px] truncate min-w-0"
                        >
                          <span
                            style={isDark ? { color: 'var(--lc-panel-ink-secondary)' } : undefined}
                            className="mj-inbox-sender font-medium"
                          >
                            {conv.lastSenderName}:
                          </span>{' '}
                          {conv.lastMessageBody}
                        </p>
                        {hasUnread && (
                          <CounterBadge
                            count={conv.unreadCount}
                            variant="neon-reschedule"
                            className="mj-inbox-unread-badge"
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

        {/* Panel Kanan: Percakapan Aktif */}
        <section
          aria-label="Ruang percakapan aktif"
          style={{ backgroundColor: 'var(--lc-panel-bg)' }}
          className={`flex flex-col min-h-0 ${
            !mobileShowThread || mobileFullviewOpen ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!selectedWoId ? (
            <div
              style={{
                backgroundColor: 'var(--lc-panel-bg)',
                color: 'var(--lc-panel-ink)',
              }}
              className="flex-1 flex flex-col items-center justify-center text-center p-8"
            >
              <div
                style={{
                  backgroundColor: isDark ? '#2A2140' : '#FFEAF0',
                  color: isDark ? '#D8ADFF' : 'var(--color-primary)',
                  borderColor: 'var(--lc-panel-border)',
                }}
                className="w-14 h-14 rounded-full border inline-flex items-center justify-center mb-3"
              >
                <MessageSquare className="w-6 h-6" strokeWidth={1.8} />
              </div>
              <p className="text-[15px] font-semibold font-display">
                Pilih percakapan Work Order
              </p>
              <p
                style={{ color: 'var(--lc-panel-ink-muted)' }}
                className="text-[12.5px] mt-1 max-w-xs leading-relaxed"
              >
                Pilih percakapan di daftar sebelah kiri atau tekan WO Baru untuk memulai obrolan.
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

      {/* Overlay Fullview Layar Penuh di HP (<768px) */}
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

      {/* Modal Informasi WO (Baca Saja) — mengikuti tema LiveChat */}
      <WoInfoModal
        order={activeWorkOrder}
        open={woInfoOpen}
        onClose={() => setWoInfoOpen(false)}
        stacked={mobileFullviewOpen}
        liveChatTheme={theme}
      />

      {/* Modal Mulai Chat WO Baru — mengikuti tema LiveChat */}
      {newChatOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mulai chat Work Order baru"
          data-livechat-theme={theme}
          className={`fixed inset-0 z-modal flex items-center justify-center p-4 ${
            isDark ? 'bg-black/65' : 'bg-deep/35'
          }`}
          onClick={() => setNewChatOpen(false)}
        >
          <div
            style={{
              backgroundColor: 'var(--lc-modal-bg)',
              borderColor: 'var(--lc-modal-border)',
              color: 'var(--lc-modal-ink)',
            }}
            className="w-full max-w-lg border rounded-[18px] overflow-hidden shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                backgroundColor: 'var(--lc-modal-header)',
                borderColor: 'var(--lc-modal-border)',
              }}
              className="px-4 py-3 border-b flex items-center justify-between gap-2"
            >
              <h3 className="text-[14px] font-semibold font-display">
                Pilih Work Order
              </h3>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                aria-label="Tutup dialog"
                style={{
                  backgroundColor: 'var(--lc-panel-surface)',
                  borderColor: 'var(--lc-modal-border)',
                  color: 'var(--lc-modal-ink)',
                }}
                className="w-[40px] h-[40px] inline-flex items-center justify-center border rounded-full cursor-pointer transition-opacity hover:opacity-85"
              >
                <X className="w-4 h-4" strokeWidth={2} />
              </button>
            </div>
            <div
              style={{ borderColor: 'var(--lc-modal-border)' }}
              className="p-3 border-b"
            >
              <input
                type="text"
                autoFocus
                value={woSearch}
                onChange={(e) => setWoSearch(e.target.value)}
                placeholder="Cari nomor WO atau nama pelanggan..."
                aria-label="Cari Work Order"
                style={{
                  backgroundColor: 'var(--lc-input-bg)',
                  borderColor: 'var(--lc-modal-border)',
                  color: 'var(--lc-modal-ink)',
                }}
                className={`mj-search-morph w-full h-10 px-3.5 text-[12.5px] border rounded-full focus:outline-none focus:ring-2 ${
                  isDark
                    ? 'focus:ring-[#8A0CFF]/35 placeholder:text-[#ABA0C7]'
                    : 'focus:ring-primary/35 placeholder:text-[#7D668A]'
                }`}
              />
            </div>
            <div
              style={{ borderColor: 'var(--lc-modal-border)' }}
              className="max-h-[340px] overflow-y-auto lc-scroll-area divide-y"
            >
              {loadingWoCandidates ? (
                <div
                  style={{ color: 'var(--lc-modal-muted)' }}
                  className="p-6 text-center text-[12px]"
                >
                  Mencari Work Order...
                </div>
              ) : woCandidates.length === 0 ? (
                <div
                  style={{ color: 'var(--lc-modal-muted)' }}
                  className="p-6 text-center text-[12px]"
                >
                  Tidak ada Work Order dalam cakupan akses Anda.
                </div>
              ) : (
                woCandidates.map((wo) => (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => handleStartNewChat(wo)}
                    style={{ borderColor: 'var(--lc-modal-border)' }}
                    className={`w-full text-left px-4 py-3 cursor-pointer transition-colors ${
                      isDark ? 'hover:bg-[#2A2140]' : 'hover:bg-[#FFEAF0]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        style={{ color: 'var(--lc-modal-ink)' }}
                        className="text-[13px] font-semibold font-mono tabular-nums"
                      >
                        {wo.ticketCode}
                      </span>
                      {isDark ? (
                        <span className="text-[11.5px] font-medium text-[#D8ADFF]">
                          {wo.status}
                        </span>
                      ) : (
                        <StatusText status={wo.status} />
                      )}
                    </div>
                    <p
                      style={{ color: 'var(--lc-modal-muted)' }}
                      className="text-[12px] truncate mt-0.5"
                    >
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
