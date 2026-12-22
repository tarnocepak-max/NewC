import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, MessageSquare, Phone, Plus, RefreshCw, Search, X } from 'lucide-react';
import { LiveChatThread } from '../components/LiveChatThread';
import { StatusText } from '../components/StatusText';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeWIB } from '../lib/date';
import { fetchConversations, subscribeWoChatRealtime } from '../lib/chatOps';
import { fetchWorkOrders } from '../lib/workOrders';
import type { ConversationSummary, WorkOrderRow } from '../types/app';

interface LiveChatPageProps {
  initialWoId?: string | null;
  onOpenWhatsApp?: (order: WorkOrderRow) => void;
}

export function LiveChatPage({ initialWoId, onOpenWhatsApp }: LiveChatPageProps) {
  const { user } = useAuth();
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [tableMissing, setTableMissing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [selectedWoId, setSelectedWoId] = useState<string | null>(initialWoId ?? null);
  const [mobileShowThread, setMobileShowThread] = useState(Boolean(initialWoId));

  // Modal / panel mulai percakapan WO baru
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [woSearch, setWoSearch] = useState('');
  const [woCandidates, setWoCandidates] = useState<WorkOrderRow[]>([]);
  const [loadingWoCandidates, setLoadingWoCandidates] = useState(false);
  const [extraSelectedWo, setExtraSelectedWo] = useState<WorkOrderRow | null>(null);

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
      void fetchWorkOrders(
        {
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
          pageSize: 15,
        },
      ).then((res) => {
        if (!active) return;
        setWoCandidates(res.rows);
        setLoadingWoCandidates(false);
      });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [newChatOpen, woSearch]);

  const totalUnread = useMemo(
    () => conversations.reduce((acc, c) => acc + c.unreadCount, 0),
    [conversations],
  );

  const filteredConversations = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (unreadOnly && conv.unreadCount === 0) return false;
      if (q) {
        const hay = `${conv.woNumber} ${conv.customerName} ${conv.installerName} ${conv.lastMessageBody}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [conversations, search, unreadOnly]);

  const selectedConversation = useMemo(() => {
    if (!selectedWoId) return null;
    return conversations.find((c) => c.woId === selectedWoId) ?? null;
  }, [conversations, selectedWoId]);

  const activeWorkOrder = selectedConversation?.workOrder ?? (extraSelectedWo?.id === selectedWoId ? extraSelectedWo : null);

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

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">LiveChat Operasional</h2>
          <p className="text-[12px] text-ink-muted tabular-nums">
            Percakapan real-time per Work Order · {conversations.length} thread · {totalUnread} belum dibaca
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setNewChatOpen(true)}
            className="h-8 px-3 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Chat WO Baru</span>
          </button>
          <button
            type="button"
            onClick={() => void loadConversations(false)}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[340px_minmax(0,1fr)] border border-border bg-white rounded-[6px] overflow-hidden min-h-[560px] max-h-[calc(100vh-170px)]">
        {/* Daftar Percakapan */}
        <aside
          className={`border-b lg:border-b-0 lg:border-r border-border flex flex-col min-h-0 ${
            mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          <div className="p-3 border-b border-border space-y-2 shrink-0">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Cari nomor WO atau pesan..."
                className="w-full h-8 pl-8 pr-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
              />
            </div>

            <div className="flex items-center gap-1 p-0.5 bg-hover rounded-[6px]">
              <button
                type="button"
                onClick={() => setUnreadOnly(false)}
                className={`flex-1 h-7 text-[12px] font-medium rounded-[5px] cursor-pointer ${
                  !unreadOnly ? 'bg-white text-ink border border-border' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Semua ({conversations.length})
              </button>
              <button
                type="button"
                onClick={() => setUnreadOnly(true)}
                className={`flex-1 h-7 text-[12px] font-medium rounded-[5px] cursor-pointer tabular-nums ${
                  unreadOnly ? 'bg-white text-ink border border-border' : 'text-ink-secondary hover:text-ink'
                }`}
              >
                Belum Dibaca ({totalUnread})
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-border">
            {loading ? (
              <div className="p-3 space-y-2">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="h-14 bg-hover rounded-[6px] animate-pulse" />
                ))}
              </div>
            ) : errorMessage ? (
              <div className="p-4 text-[12px] text-status-cancel">
                {tableMissing ? errorMessage : `Gagal memuat daftar percakapan: ${errorMessage}`}
              </div>
            ) : filteredConversations.length === 0 ? (
              <div className="p-6 text-center text-[12px] text-ink-muted space-y-2">
                <MessageSquare className="w-5 h-5 text-ink-muted mx-auto" strokeWidth={1.5} />
                <p>
                  {unreadOnly
                    ? 'Semua percakapan sudah dibaca.'
                    : 'Belum ada percakapan aktif.'}
                </p>
              </div>
            ) : (
              filteredConversations.map((conv) => {
                const active = conv.woId === selectedWoId;
                return (
                  <button
                    key={conv.woId}
                    type="button"
                    onClick={() => handleSelectConversation(conv.woId)}
                    className={`w-full text-left px-3 py-2.5 transition-colors cursor-pointer ${
                      active ? 'bg-secondary' : 'bg-white hover:bg-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink truncate tabular-nums">
                        {conv.woNumber}
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        {conv.unreadCount > 0 && (
                          <span className="text-[11px] font-semibold text-primary tabular-nums">
                            {conv.unreadCount} baru
                          </span>
                        )}
                        <span className="text-[11px] text-ink-muted tabular-nums">
                          {formatDateTimeWIB(conv.lastMessageAt)}
                        </span>
                      </div>
                    </div>
                    <p className="text-[12px] text-ink-secondary truncate mt-0.5">
                      {[conv.customerName, conv.installerName].filter((v) => v && v !== '—').join(' · ') || '—'}
                    </p>
                    <p className="text-[12px] text-ink-muted truncate mt-0.5">
                      <span className="font-medium text-ink-secondary">{conv.lastSenderName}:</span>{' '}
                      {conv.lastMessageBody}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </aside>

        {/* Ruang Chat Aktif */}
        <section
          className={`flex flex-col min-h-0 p-4 ${
            !mobileShowThread ? 'hidden lg:flex' : 'flex'
          }`}
        >
          {!selectedWoId ? (
            <div className="flex-1 flex flex-col items-center justify-center text-center p-8 text-ink-muted space-y-2">
              <MessageSquare className="w-6 h-6 text-ink-muted" strokeWidth={1.5} />
              <p className="text-[13px] font-medium text-ink-secondary">
                Pilih percakapan Work Order
              </p>
              <p className="text-[12px]">
                Klik salah satu thread di panel kiri atau buat Chat WO Baru untuk mulai berkomunikasi.
              </p>
            </div>
          ) : (
            <div className="flex flex-col h-full min-h-0 gap-3">
              {/* Header Thread */}
              <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-border shrink-0">
                <div className="min-w-0 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Kembali ke daftar chat"
                    className="lg:hidden w-8 h-8 inline-flex items-center justify-center border border-border bg-white rounded-[6px] text-ink-secondary shrink-0 cursor-pointer"
                  >
                    <ArrowLeft className="w-4 h-4" strokeWidth={1.75} />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-[14px] font-semibold text-ink tabular-nums truncate">
                        {selectedConversation?.woNumber || activeWorkOrder?.ticketCode || selectedWoId}
                      </h3>
                      {(selectedConversation?.status || activeWorkOrder?.status) && (
                        <StatusText status={selectedConversation?.status || activeWorkOrder?.status || ''} />
                      )}
                    </div>
                    <p className="text-[12px] text-ink-muted truncate">
                      {[
                        selectedConversation?.customerName || activeWorkOrder?.customerName,
                        selectedConversation?.area || activeWorkOrder?.area,
                        selectedConversation?.installerName || activeWorkOrder?.installer,
                      ]
                        .filter((v) => v && v !== '—')
                        .join(' · ') || 'Work Order'}
                    </p>
                  </div>
                </div>

                {onOpenWhatsApp && activeWorkOrder && (
                  <button
                    type="button"
                    onClick={() => onOpenWhatsApp(activeWorkOrder)}
                    className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Phone className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>WhatsApp</span>
                  </button>
                )}
              </div>

              <div className="flex-1 min-h-0">
                <LiveChatThread
                  woId={selectedWoId}
                  onMessagesRead={() => void loadConversations(true)}
                  onMessageSent={() => void loadConversations(true)}
                />
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Modal Mulai Chat WO Baru */}
      {newChatOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mulai chat Work Order baru"
          className="fixed inset-0 z-50 bg-black/30 flex items-center justify-center p-4"
          onClick={() => setNewChatOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white border border-border rounded-[6px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-ink">Pilih Work Order</h3>
              <button
                type="button"
                onClick={() => setNewChatOpen(false)}
                aria-label="Tutup dialog"
                className="w-7 h-7 inline-flex items-center justify-center border border-border rounded-[6px] text-ink-secondary cursor-pointer"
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
                className="w-full h-8 px-2.5 text-[12px] border border-border rounded-[6px] text-ink"
              />
            </div>
            <div className="max-h-[320px] overflow-y-auto divide-y divide-border">
              {loadingWoCandidates ? (
                <div className="p-6 text-center text-[12px] text-ink-muted">Mencari Work Order...</div>
              ) : woCandidates.length === 0 ? (
                <div className="p-6 text-center text-[12px] text-ink-muted">Tidak ada Work Order ditemukan.</div>
              ) : (
                woCandidates.map((wo) => (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => handleStartNewChat(wo)}
                    className="w-full text-left px-4 py-2.5 hover:bg-hover cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink tabular-nums">
                        {wo.ticketCode}
                      </span>
                      <StatusText status={wo.status} />
                    </div>
                    <p className="text-[12px] text-ink-secondary truncate">
                      {wo.customerName || '—'} · {wo.area || '—'} · {wo.installer || 'Tanpa installer'}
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
