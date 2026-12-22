import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, MapPin, MessageCircle, Phone, RefreshCw } from 'lucide-react';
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
import { AttendanceCard } from '../components/installer/AttendanceCard';
import { SyncStatusBanner } from '../components/installer/SyncStatusBanner';
import { InstallerWoFlow } from '../components/installer/InstallerWoFlow';

export function InstallerTasksPage() {
  const { user, isPreviewMode } = useAuth();
  const { syncSnapshot } = useInstallerRuntime();

  const [tasks, setTasks] = useState<WorkOrderRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [checkinMap, setCheckinMap] = useState<Map<string, string>>(new Map());
  const [draftWoIds, setDraftWoIds] = useState<Set<string>>(new Set());
  const [selectedWoId, setSelectedWoId] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('wo');
  });
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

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

  // Refresh URL query when selecting/closing WO so back button & reload preserve state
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
      <AttendanceCard />
      <SyncStatusBanner />

      <section aria-label="Daftar Tugas Hari Ini" className="space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-semibold text-ink">
              Tugas Hari Ini
            </h2>
            <p className="text-[12px] text-ink-secondary tabular-nums">
              {todayLabel} · {tasks.length} WO
              {revisionCount > 0 ? ` · ${revisionCount} revisi di atas` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTasks()}
            className="min-h-[40px] px-3 rounded-[6px] border border-border bg-white hover:bg-hover text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
        </div>

        {loading && (
          <div className="bg-white border border-border rounded-[6px] p-4 text-[13px] text-ink-muted">
            Memuat daftar tugas hari ini...
          </div>
        )}

        {!loading && error && (
          <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[6px] px-3 py-2.5 text-[13px]">
            {error}
          </div>
        )}

        {!loading && !error && tasks.length === 0 && (
          <div className="bg-white border border-border rounded-[6px] p-6 text-center space-y-1">
            <p className="text-[14px] font-medium text-ink">
              Belum ada tugas hari ini
            </p>
            <p className="text-[12px] text-ink-muted">
              Work Order yang ditugaskan untuk hari ini atau berstatus revisi akan tampil di sini.
            </p>
          </div>
        )}

        {!loading && tasks.length > 0 && (
          <ul className="space-y-2.5">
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

              return (
                <li
                  key={order.id}
                  className="bg-white border border-border rounded-[6px] overflow-hidden"
                >
                  <button
                    type="button"
                    onClick={() => openWo(order.id)}
                    className="w-full text-left p-4 hover:bg-hover cursor-pointer space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] tabular-nums">
                          <span className="font-semibold text-primary">
                            Slot {order.slotTime || '—'}
                          </span>
                          <span className="text-border" aria-hidden="true">
                            ·
                          </span>
                          <span className="font-medium text-ink">{order.ticketCode}</span>
                          {revision && (
                            <>
                              <span className="text-border" aria-hidden="true">
                                ·
                              </span>
                              <span className="font-semibold text-status-cancel">Revisi</span>
                            </>
                          )}
                        </div>
                        <p className="text-[15px] font-semibold text-ink truncate">
                          {order.customerName || '—'}
                        </p>
                      </div>
                      <ChevronRight
                        className="w-4 h-4 text-ink-muted shrink-0 mt-1"
                        strokeWidth={1.75}
                      />
                    </div>

                    <p className="text-[13px] text-ink-secondary line-clamp-2">
                      {fullAddress || 'Alamat belum tersedia'}
                    </p>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-ink-muted tabular-nums">
                      <span>{order.status}</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {checkinIso
                          ? `Durasi ${formatWorkDuration(checkinIso, nowMs)}`
                          : 'Belum check-in'}
                      </span>
                      {hasDraft && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-primary font-medium">Ada draft</span>
                        </>
                      )}
                      {queuedCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-status-pending font-medium">
                            {queuedCount} foto antrean
                          </span>
                        </>
                      )}
                      {hasQueuedReport && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-status-pending font-medium">
                            Laporan antrean
                          </span>
                        </>
                      )}
                    </div>
                  </button>

                  <div className="border-t border-border grid grid-cols-3 divide-x divide-border text-[12px] font-medium">
                    <a
                      href={primaryPhone ? `tel:${primaryPhone}` : undefined}
                      onClick={(e) => e.stopPropagation()}
                      aria-disabled={!primaryPhone}
                      className={`min-h-[44px] flex items-center justify-center gap-1.5 ${
                        primaryPhone
                          ? 'text-ink-secondary hover:bg-hover'
                          : 'text-ink-muted pointer-events-none'
                      }`}
                    >
                      <Phone className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Telepon</span>
                    </a>
                    <a
                      href={waUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 text-status-done hover:bg-hover"
                    >
                      <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>WhatsApp</span>
                    </a>
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="min-h-[44px] flex items-center justify-center gap-1.5 text-primary hover:bg-hover"
                    >
                      <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Maps</span>
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
