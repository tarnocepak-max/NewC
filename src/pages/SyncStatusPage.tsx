import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useInstallerRuntime } from '../context/InstallerRuntimeContext';
import { usePresence } from '../context/PresenceContext';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { formatDateTimeWIB } from '../lib/date';
import { fetchTableSummaries, runSystemHealthCheck } from '../lib/settingsOps';
import {
  getQueueStatusLabel,
  useOfflineSyncFeedback,
} from '../context/OfflineSyncFeedbackContext';
import { Badge, Button } from '../components/ui';
import { KpiLiftBox } from '../components/kpi/KpiLiftBox';
import { StatusText } from '../components/StatusText';
import type { SystemHealthSnapshot, TableSummaryItem } from '../types/app';

export function SyncStatusPage() {
  const { isOnline, syncSnapshot, pendingCount, triggerSync } = useInstallerRuntime();
  const { recentlySent } = useOfflineSyncFeedback();
  const { onlineUsers } = usePresence();

  const [health, setHealth] = useState<SystemHealthSnapshot | null>(null);
  const [tables, setTables] = useState<TableSummaryItem[]>([]);
  const [realtimeState, setRealtimeState] = useState<string>('Memeriksa...');
  const [checking, setChecking] = useState(false);

  const checkAll = useCallback(async () => {
    setChecking(true);
    const [healthRes, tableRes] = await Promise.all([
      runSystemHealthCheck(),
      fetchTableSummaries(),
    ]);
    setHealth(healthRes);
    setTables(tableRes);
    setChecking(false);
  }, []);

  useEffect(() => {
    void checkAll();
  }, [checkAll]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setRealtimeState('Belum dikonfigurasi');
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) {
      setRealtimeState('Klien belum siap');
      return;
    }

    const ch = supabase
      .channel('morajaws-sync-probe')
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') setRealtimeState('Terhubung');
        else if (status === 'CHANNEL_ERROR') setRealtimeState('Gangguan channel');
        else if (status === 'TIMED_OUT') setRealtimeState('Timeout');
        else if (status === 'CLOSED') setRealtimeState('Tertutup');
        else setRealtimeState(status);
      });

    return () => {
      void supabase.removeChannel(ch);
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Status Sinkronisasi</h2>
          <p className="text-[12px] text-ink-secondary">
            Pantau status koneksi Supabase, saluran Realtime, pengguna online, dan antrean unggah/laporan offline lokal.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {pendingCount > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              loading={syncSnapshot.syncing}
              loadingText="Mengirim…"
              disabled={!isOnline}
              onClick={() => void triggerSync()}
            >
              Sinkronkan Antrean ({pendingCount})
            </Button>
          )}
          <Button
            type="button"
            variant="primary"
            liquidGlass
            size="sm"
            loading={checking}
            loadingText="Memeriksa…"
            onClick={() => void checkAll()}
            leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
          >
            Uji Koneksi
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5 space-y-1.5">
          <p className="text-[12px] text-ink-secondary">Jaringan Browser</p>
          <div>
            <Badge variant={isOnline ? 'neon-success' : 'neon-danger'} dot={isOnline} size="default">
              {isOnline ? 'Online' : 'Offline'}
            </Badge>
          </div>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            Database: {health?.dbLatencyMs !== null && health?.dbLatencyMs !== undefined ? `${health.dbLatencyMs} ms` : '—'}
          </p>
        </KpiLiftBox>
        <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5 space-y-1.5">
          <p className="text-[12px] text-ink-secondary">Supabase Realtime</p>
          <div>
            <StatusText status={realtimeState} size="default" />
          </div>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            Staff online: {onlineUsers.length}
          </p>
        </KpiLiftBox>
        <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Antrean Offline Lokal</p>
          <p className="text-[18px] font-semibold text-ink tabular-nums mt-0.5">
            {pendingCount} item
          </p>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            Upload {syncSnapshot.uploads.length} · Laporan {syncSnapshot.reports.length}
          </p>
        </KpiLiftBox>
        <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Sinkronisasi Terakhir</p>
          <p className="text-[14px] font-semibold text-ink tabular-nums mt-1">
            {syncSnapshot.lastSyncAt ? formatDateTimeWIB(syncSnapshot.lastSyncAt) : 'Belum ada sesi sync'}
          </p>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            API: {health?.apiOk ? `${health.apiLatencyMs ?? 0} ms` : 'Belum dicek'}
          </p>
        </KpiLiftBox>
      </div>

      {syncSnapshot.lastError && (
        <div className="bg-status-cancel-bg border border-status-cancel-border text-status-cancel px-4 py-2.5 rounded-[6px] text-[13px]">
          Error sinkronisasi terakhir: {syncSnapshot.lastError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="neu-panel-light overflow-hidden">
          <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface-header)] text-[13px] font-bold text-ink">
            Antrean Offline Perangkat Ini
          </div>
          {pendingCount === 0 && recentlySent.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-status-done">
              Tidak ada antrean upload atau laporan tertunda di perangkat ini.
            </div>
          ) : (
            <div className="neu-list-light text-[13px] max-h-[320px] overflow-y-auto">
              {recentlySent.map((item) => (
                <div key={`sent-${item.id}`} className="success-mark-pop px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink truncate">{item.label}</p>
                    <p className="text-[12px] text-status-done truncate">Berhasil dikirim ke server</p>
                  </div>
                  <Badge variant="neon-success" size="compact">
                    Terkirim
                  </Badge>
                </div>
              ))}
              {syncSnapshot.uploads.map((item) => {
                const statusLabel = getQueueStatusLabel(item.status);
                return (
                  <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        Upload {item.itemType} · {item.woNumber}
                      </p>
                      <p className="text-[12px] text-ink-secondary truncate">
                        {item.lastError || `Percobaan ${item.attempts} · ${statusLabel}`}
                      </p>
                    </div>
                    <Badge
                      variant={
                        item.status === 'uploading'
                          ? 'neon-progress'
                          : item.status === 'error'
                            ? 'neon-danger'
                            : 'neon-pending'
                      }
                      dot={item.status === 'uploading'}
                      size="compact"
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                );
              })}
              {syncSnapshot.reports.map((item) => {
                const statusLabel = getQueueStatusLabel(item.status);
                return (
                  <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-medium text-ink truncate">
                        Laporan ({item.pResult}) · {item.woNumber}
                      </p>
                      <p className="text-[12px] text-ink-secondary truncate">
                        {item.lastError || `Percobaan ${item.attempts} · ${statusLabel}`}
                      </p>
                    </div>
                    <Badge
                      variant={
                        item.status === 'uploading'
                          ? 'neon-progress'
                          : item.status === 'error'
                            ? 'neon-danger'
                            : 'neon-pending'
                      }
                      dot={item.status === 'uploading'}
                      size="compact"
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="neu-panel-light overflow-hidden">
          <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface-header)] text-[13px] font-bold text-ink">
            Ketersediaan Tabel Sinkronisasi
          </div>
          <div className="max-h-[320px] overflow-y-auto neu-list-light text-[13px]">
            {tables.length === 0 ? (
              <div className="p-6 text-center text-ink-secondary">Memeriksa tabel...</div>
            ) : (
              tables.map((t) => (
                <div key={t.table} className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-ink">
                    {t.label}{' '}
                    <span className="text-[12px] font-mono text-ink-secondary">({t.table})</span>
                  </span>
                  <Badge
                    variant={
                      t.status === 'ready'
                        ? 'neon-success'
                        : t.status === 'missing'
                          ? 'neon-pending'
                          : 'neon-danger'
                    }
                    size="compact"
                  >
                    {t.status === 'ready' ? `${t.count ?? 0} baris` : t.status}
                  </Badge>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
