import { useCallback, useEffect, useMemo, useState } from 'react';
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
import { InstallerWoFlow } from '../components/installer/InstallerWoFlow';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { Button, EmptyState, LoadingSkeleton } from '../components/ui';

export function InstallerTasksPage() {
  const { user, isPreviewMode } = useAuth();
  const { syncSnapshot } = useInstallerRuntime();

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
  const [nowMs, setNowMs] = useState(() => Date.now());

  const hasActiveCheckinTimer = !selectedWoId && checkinMap.size > 0;
  useEffect(() => {
    if (!hasActiveCheckinTimer) return;
    setNowMs(Date.now());
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [hasActiveCheckinTimer]);

  const loadTasks = useCallback(async () => {
    if (!user) return;
    if (isPreviewMode) {
      setTasks([]);
      setLoading(false);
      setError('Mode pratinjau tidak terhubung ke Supabase.');
      return;
    }
    setLoading(true);
    setError(null);
    const [taskRes, drafts] = await Promise.all([
      fetchInstallerTasksForToday(user),
      getAllDrafts(),
    ]);
    setTasks(taskRes.rows);
    setError(taskRes.error);
    setDraftWoIds(new Set(drafts.map((d) => d.woId)));

    if (taskRes.rows.length > 0) {
      const cMap = await fetchCheckinMapForWorkOrders(taskRes.rows.map((r) => r.id));
      setCheckinMap(cMap);
    } else {
      setCheckinMap(new Map());
    }
    setLoading(false);
  }, [isPreviewMode, user]);

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const openWo = useCallback((woId: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set('wo', woId);
    window.history.pushState({}, '', url.pathname + url.search);
    setSelectedWoId(woId);
  }, []);

  const closeWo = useCallback(() => {
    const url = new URL(window.location.href);
    url.searchParams.delete('wo');
    window.history.pushState({}, '', url.pathname + url.search);
    setSelectedWoId(null);
    void loadTasks();
  }, [loadTasks]);

  useEffect(() => {
    const onPop = () => {
      const params = new URLSearchParams(window.location.search);
      setSelectedWoId(params.get('wo'));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);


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
            onClick={() => void loadTasks()}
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
                onClick={() => void loadTasks()}
                leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
              >
                Periksa Lagi
              </Button>
            }
          />
        )}

        {!loading && tasks.length > 0 && (
          <div className="grid grid-cols-1 gap-[22px] lg:grid-cols-2 xl:grid-cols-3 lg:gap-4 items-start">
            {tasks.map((order) => {
              const revision = isRevisionWorkOrder(order);
              const checkinIso = checkinMap.get(order.id) ?? null;
              const hasDraft = draftWoIds.has(order.id);
              const queuedCount = queuedUploadsByWo.get(order.id) ?? 0;
              const hasQueuedReport = queuedReportsByWo.has(order.id);
              const primaryPhone = order.phone1 || order.phone2 || order.phone3 || '';
              const fullAddress = [order.address, order.clusterName, order.area]
                .filter(Boolean)
                .join(', ');
              const mapsUrl = buildGoogleMapsUrl({
                address: order.address,
                streetAlt: order.streetAlt,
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
                <WorkOrderMobileCard
                  key={order.id}
                  ticketCode={order.ticketCode}
                  status={order.status}
                  customerName={order.customerName}
                  customerId={order.customerId}
                  slotTime={order.slotTime}
                  area={order.area}
                  revisionTag={revision}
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
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
