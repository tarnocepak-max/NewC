import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSingleExpanded } from '../hooks/useSingleExpanded';
import { ArrowRight, MapPin, MessageCircle, Phone, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useInstallerRuntime } from '../context/InstallerRuntimeContext';
import { formatDateWIB, getTodayIsoWIB } from '../lib/date';
import { buildGoogleMapsUrl, formatWorkDuration } from '../lib/geo';
import { buildWhatsAppUrl } from '../lib/whatsapp';
import { getAllDrafts } from '../lib/installerDb';
import {
  fetchCheckinMapForWorkOrders,
  fetchInstallerTasksForToday,
  isRevisionWorkOrder,
} from '../lib/installerOps';
import type { WorkOrderRow } from '../types/app';
import { SyncStatusBanner } from '../components/installer/SyncStatusBanner';
import { LegacyOfflineBanner } from '../components/installer/LegacyOfflineBanner';
import { InstallerWoFlow } from '../components/installer/InstallerWoFlow';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { Button, EmptyState, LoadingSkeleton } from '../components/ui';

type WoTabId = 'untouch' | 'progress' | 'verification' | 'closed';

interface WoTabConfig {
  id: WoTabId;
  label: string;
  emptyTitle: string;
  emptyDescription: string;
}

const WO_TABS: readonly WoTabConfig[] = [
  {
    id: 'untouch',
    label: 'Untouch',
    emptyTitle: 'Tidak ada WO baru',
    emptyDescription: 'WO yang belum dikerjakan akan tampil di sini.',
  },
  {
    id: 'progress',
    label: 'Progress',
    emptyTitle: 'Tidak ada WO dalam proses',
    emptyDescription: 'WO yang sedang dikerjakan atau perlu revisi tampil di sini.',
  },
  {
    id: 'verification',
    label: 'Verifikasi',
    emptyTitle: 'Tidak ada WO menunggu verifikasi',
    emptyDescription: 'Laporan yang sudah terkirim akan tampil di sini.',
  },
  {
    id: 'closed',
    label: 'Closed',
    emptyTitle: 'Belum ada WO selesai',
    emptyDescription: 'WO yang sudah diputuskan dispatch akan tampil di sini.',
  },
];

function classifyInstallerWoTab(order: WorkOrderRow, currentUserId?: string): WoTabId | null {
  const status = (order.status ?? '').trim().toLowerCase();

  if (status === 'unassigned') return null;

  if (status === 'reschedule' && (!currentUserId || order.installerId !== currentUserId)) {
    return null;
  }

  if (
    status === 'done' ||
    status === 'approved' ||
    status === 'pending' ||
    status === 'cancelled'
  ) {
    return 'closed';
  }

  if (status === 'waiting_verification') {
    return 'verification';
  }

  if (status === 'on_progress' || status === 'revision' || isRevisionWorkOrder(order)) {
    return 'progress';
  }

  return 'untouch';
}

export function InstallerTasksPage() {
  const { user, isPreviewMode } = useAuth();
  const { isOnline, syncSnapshot } = useInstallerRuntime();

  const [tasks, setTasks] = useState<WorkOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinMap, setCheckinMap] = useState<Map<string, string>>(new Map());
  const [draftWoIds, setDraftWoIds] = useState<Set<string>>(new Set());
  const { expandedId, toggle: toggleExpand } = useSingleExpanded();
  const [selectedWoId, setSelectedWoId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('wo');
  });
  const [activeTab, setActiveTab] = useState<WoTabId>('untouch');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const hasLoadedRef = useRef(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const animTimerRef = useRef<number | null>(null);

  const triggerEnterMotion = useCallback(() => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
    }
    setIsAnimating(true);
    animTimerRef.current = window.setTimeout(() => {
      setIsAnimating(false);
      animTimerRef.current = null;
    }, 1250);
  }, []);

  const stopEnterMotion = useCallback(() => {
    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
    setIsAnimating(false);
  }, []);

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  const hasActiveCheckinTimer = !selectedWoId && checkinMap.size > 0;
  useEffect(() => {
    if (!hasActiveCheckinTimer) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveCheckinTimer]);

  const loadTasks = useCallback(async (options?: { silent?: boolean }) => {
    if (!user) return;
    const isSilent = Boolean(options?.silent && hasLoadedRef.current);
    if (isPreviewMode) {
      hasLoadedRef.current = true;
      setTasks([]);
      setLoading(false);
      setError('Mode pratinjau tidak terhubung ke Supabase.');
      return;
    }
    if (!isSilent) {
      setLoading(true);
    }
    setError(null);
    const [taskRes, drafts] = await Promise.all([
      fetchInstallerTasksForToday(user),
      getAllDrafts(user.id),
    ]);
    const isFirstLoad = !hasLoadedRef.current;
    hasLoadedRef.current = true;
    setTasks(taskRes.rows);
    setError(taskRes.error);
    setDraftWoIds(new Set(drafts.map((d) => d.woId)));

    if (taskRes.rows.length > 0) {
      const cMap = await fetchCheckinMapForWorkOrders(taskRes.rows.map((r) => r.id));
      setCheckinMap(cMap);
    } else {
      setCheckinMap(new Map());
    }
    if (!isSilent) {
      setLoading(false);
    }
    if (!isSilent && isFirstLoad) {
      triggerEnterMotion();
    }
  }, [isPreviewMode, user, triggerEnterMotion]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const openWo = useCallback((woId: string) => {
    stopEnterMotion();
    const url = new URL(window.location.href);
    url.searchParams.set('wo', woId);
    window.history.pushState({}, '', url.pathname + url.search);
    setSelectedWoId(woId);
  }, [stopEnterMotion]);

  const closeWo = useCallback(() => {
    stopEnterMotion();
    const url = new URL(window.location.href);
    url.searchParams.delete('wo');
    window.history.pushState({}, '', url.pathname + url.search);
    setSelectedWoId(null);
    void loadTasks({ silent: true });
  }, [loadTasks, stopEnterMotion]);

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      const nextWo = params.get('wo');
      if (!nextWo) {
        stopEnterMotion();
      }
      setSelectedWoId(nextWo);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [stopEnterMotion]);


  const selectedOrder = useMemo(
    () => (selectedWoId ? (tasks.find((t) => t.id === selectedWoId) ?? null) : null),
    [selectedWoId, tasks],
  );

  const queuedUploadsByWo = useMemo(() => {
    const map = new Map<string, number>();
    for (const u of syncSnapshot.uploads) {
      if (u.itemType === 'evidence' || u.itemType === 'signature') {
        map.set(u.woId, (map.get(u.woId) ?? 0) + 1);
      }
    }
    return map;
  }, [syncSnapshot.uploads]);

  const queuedReportsByWo = useMemo(() => {
    const set = new Set<string>();
    for (const r of syncSnapshot.reports) {
      set.add(r.woId);
    }
    return set;
  }, [syncSnapshot.reports]);

  const groupedTasks = useMemo(() => {
    const groups: Record<WoTabId, WorkOrderRow[]> = {
      untouch: [],
      progress: [],
      verification: [],
      closed: [],
    };
    for (const order of tasks) {
      const tab = classifyInstallerWoTab(order, user?.id);
      if (tab) {
        groups[tab].push(order);
      }
    }
    return groups;
  }, [tasks, user?.id]);

  const activeTabConfig = WO_TABS.find((t) => t.id === activeTab) ?? WO_TABS[0];
  const visibleTasks = groupedTasks[activeTab];

  if (selectedOrder) {
    return (
      <InstallerWoFlow
        order={selectedOrder}
        onBack={closeWo}
        onCompleted={closeWo}
      />
    );
  }

  const installerName = user?.fullName || user?.email || 'Installer';
  const todayLabel = formatDateWIB(getTodayIsoWIB());
  const revisionCount = tasks.filter(isRevisionWorkOrder).length;

  return (
    <div className="space-y-4">
      <SyncStatusBanner />
      {user && !isPreviewMode && (
        <LegacyOfflineBanner
          userId={user.id}
          userLabel={installerName}
          isOnline={isOnline}
          onClaimed={() => void loadTasks({ silent: true })}
        />
      )}

      <section aria-label="Daftar Tugas Hari Ini" className="space-y-2.5">
        <div className="flex items-center justify-between gap-3 px-0.5 pb-1">
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-semibold text-ink">
              Tugas Hari Ini
            </h2>
            <p className="text-[12px] text-ink-secondary tabular-nums">
              {todayLabel} · {tasks.length} WO
              {revisionCount > 0 ? ` · ${revisionCount} revisi di atas` : ''}
            </p>
          </div>
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void loadTasks({ silent: hasLoadedRef.current })}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
          >
            Muat Ulang
          </Button>
        </div>

        {loading && (
          <LoadingSkeleton variant="list" count={3} ariaLabel="Memuat daftar tugas hari ini..." />
        )}

        {!loading && error && (
          <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[14px] px-3.5 py-3 text-[13px]">
            {error}
          </div>
        )}

        {!loading && !error && tasks.length === 0 && (
          <EmptyState
            title="Belum ada tugas hari ini"
            description="Work Order yang ditugaskan untuk hari ini atau berstatus revisi akan tampil di sini."
            action={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadTasks({ silent: hasLoadedRef.current })}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
              >
                Periksa Lagi
              </Button>
            }
          />
        )}

        {!loading && tasks.length > 0 && (
          <>
            <div className="wo-tabs" role="tablist" aria-label="Filter status tugas">
              {WO_TABS.map((tab) => {
                const isSelected = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    className="wo-tab"
                    onClick={() => {
                      if (activeTab !== tab.id) {
                        setActiveTab(tab.id);
                        triggerEnterMotion();
                      }
                    }}
                  >
                    <span>{tab.label}</span>
                    <b>{groupedTasks[tab.id].length}</b>
                  </button>
                );
              })}
            </div>

            {visibleTasks.length === 0 ? (
              <EmptyState
                title={activeTabConfig.emptyTitle}
                description={activeTabConfig.emptyDescription}
              />
            ) : (
              <div
                key={activeTab}
                className="grid grid-cols-1 gap-[22px] lg:grid-cols-2 xl:grid-cols-3 lg:gap-4 items-start"
              >
                {visibleTasks.map((order, index) => {
                  const revision = isRevisionWorkOrder(order);
                  const checkinIso = checkinMap.get(order.id) ?? null;
                  const hasDraft = draftWoIds.has(order.id);
                  const queuedCount = queuedUploadsByWo.get(order.id) ?? 0;
                  const hasQueuedReport = queuedReportsByWo.has(order.id);
                  const primaryPhone = order.phone1 || order.phone2 || order.phone3 || '';
                  const fullAddress = [order.address, order.clusterName, order.area]
                    .filter(Boolean)
                    .join(', ');
                  const streetAlt = (order.streetAlt ?? '').trim();
                  const mapsUrl = buildGoogleMapsUrl({
                    address: order.address,
                    clusterName: order.clusterName,
                    area: order.area,
                  });
                  const waUrl = buildWhatsAppUrl(
                    primaryPhone,
                    `Halo ${order.customerName || 'Pelanggan'}, saya ${installerName} dari MoraJaws terkait instalasi WO ${order.ticketCode}.`,
                  );

                  const extraDetailFields = [
                    {
                      label: 'Progres',
                      value: checkinIso
                        ? `Durasi ${formatWorkDuration(checkinIso, nowMs)}`
                        : 'Belum check-in',
                      mono: Boolean(checkinIso),
                    },
                    ...(hasDraft
                      ? [{ label: 'Draft', value: <span className="text-primary font-semibold">Ada draft tersimpan</span> }]
                      : []),
                    ...(queuedCount > 0
                      ? [{ label: 'Antrean', value: <span className="text-status-pending font-semibold">{queuedCount} foto menunggu kirim</span> }]
                      : []),
                    ...(hasQueuedReport
                      ? [{ label: 'Laporan', value: <span className="text-status-pending font-semibold">Laporan dalam antrean</span> }]
                      : []),
                  ];

                  return (
                    <div
                      key={order.id}
                      className={isAnimating ? 'wo-item' : undefined}
                      style={
                        isAnimating
                          ? ({ '--i': Math.min(index, 9) } as React.CSSProperties)
                          : undefined
                      }
                    >
                      <WorkOrderMobileCard
                        ticketCode={order.ticketCode}
                        status={order.status}
                        customerName={order.customerName}
                        customerId={order.customerId}
                        slotTime={order.slotTime}
                        area={order.area}
                        revisionTag={revision}
                        extraMeta={
                          <p className="w-full min-w-0 text-[12px] leading-relaxed text-ink-secondary whitespace-pre-wrap break-words">
                            <span className="font-semibold text-ink">
                              Alternatif Address / Patokan:
                            </span>{' '}
                            {streetAlt || (
                              <span className="italic text-ink-muted">Belum ada patokan lokasi</span>
                            )}
                          </p>
                        }
                        expanded={expandedId === order.id}
                        onToggleExpand={() => toggleExpand(order.id)}
                        address={fullAddress}
                        fdtCode={order.fdtCode}
                        fatCode={order.fatCode}
                        category={order.serviceType}
                        contractor={order.contractor}
                        installer={order.installer || installerName}
                        phone={primaryPhone}
                        primaryAction={{
                          label: `Buka Tugas ${order.ticketCode || order.id}`,
                          ariaLabel: `Buka Tugas WO ${order.ticketCode || order.id}`,
                          title: 'Buka Tugas',
                          icon: <ArrowRight className="w-5 h-5" strokeWidth={2.2} />,
                          onClick: () => openWo(order.id),
                        }}
                        extraDetailFields={extraDetailFields}
                        actions={
                          <div className="w-full">
                            <div className="grid grid-cols-3 gap-2 text-[12px] font-semibold">
                              <a
                                href={primaryPhone ? `tel:${primaryPhone}` : undefined}
                                onClick={(e) => e.stopPropagation()}
                                aria-disabled={!primaryPhone}
                                className={`mj-btn-glass mj-btn-glass-secondary min-h-[44px] rounded-full flex items-center justify-center gap-1.5 ${
                                  primaryPhone
                                    ? 'text-ink-secondary'
                                    : 'text-ink-muted pointer-events-none opacity-60'
                                }`}
                              >
                                <Phone className="w-3.5 h-3.5 relative z-[2]" strokeWidth={1.75} />
                                <span className="relative z-[2]">Telepon</span>
                              </a>
                              <a
                                href={waUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="mj-btn-glass min-h-[44px] rounded-full border border-status-done-border bg-status-done-bg flex items-center justify-center gap-1.5 text-status-done hover:opacity-90 shadow-[inset_0_1.5px_1px_rgba(255,255,255,0.85),0_4px_12px_-6px_rgba(21,128,61,0.2)]"
                              >
                                <MessageCircle className="w-3.5 h-3.5 relative z-[2]" strokeWidth={1.75} />
                                <span className="relative z-[2]">WhatsApp</span>
                              </a>
                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="mj-btn-glass mj-btn-glass-soft min-h-[44px] rounded-full flex items-center justify-center gap-1.5 text-primary"
                              >
                                <MapPin className="w-3.5 h-3.5 relative z-[2]" strokeWidth={1.75} />
                                <span className="relative z-[2]">Maps</span>
                              </a>
                            </div>
                          </div>
                        }
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
