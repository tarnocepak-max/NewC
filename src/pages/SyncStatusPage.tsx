import { useCallback, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useInstallerRuntime } from '../context/InstallerRuntimeContext';
import { usePresence } from '../context/PresenceContext';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { formatDateTimeWIB } from '../lib/date';
import { fetchTableSummaries, runSystemHealthCheck } from '../lib/settingsOps';
import type { SystemHealthSnapshot, TableSummaryItem } from '../types/app';

export function SyncStatusPage() {
  const { isOnline, syncSnapshot, pendingCount, triggerSync } = useInstallerRuntime();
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
            <button
              type="button"
              disabled={!isOnline || syncSnapshot.syncing}
              onClick={() => void triggerSync()}
              className="h-8 px-3 border border-primary text-primary bg-white hover:bg-hover disabled:opacity-50 rounded-[6px] text-[12px] font-medium whitespace-nowrap cursor-pointer"
            >
              {syncSnapshot.syncing ? 'Menyinkronkan...' : `Sinkronkan Antrean (${pendingCount})`}
            </button>
          )}
          <button
            type="button"
            disabled={checking}
            onClick={() => void checkAll()}
            className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>Uji Koneksi</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Jaringan Browser</p>
          <p
            className={`text-[18px] font-semibold mt-0.5 ${
              isOnline ? 'text-status-done' : 'text-status-cancel'
            }`}
          >
            {isOnline ? 'Online' : 'Offline'}
          </p>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            Database: {health?.dbLatencyMs !== null && health?.dbLatencyMs !== undefined ? `${health.dbLatencyMs} ms` : '—'}
          </p>
        </div>
        <div className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Supabase Realtime</p>
          <p
            className={`text-[18px] font-semibold mt-0.5 ${
              realtimeState === 'Terhubung' ? 'text-status-done' : 'text-status-pending'
            }`}
          >
            {realtimeState}
          </p>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            Staff online: {onlineUsers.length}
          </p>
        </div>
        <div className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Antrean Offline Lokal</p>
          <p className="text-[18px] font-semibold text-ink tabular-nums mt-0.5">
            {pendingCount} item
          </p>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            Upload {syncSnapshot.uploads.length} · Laporan {syncSnapshot.reports.length}
          </p>
        </div>
        <div className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Sinkronisasi Terakhir</p>
          <p className="text-[14px] font-semibold text-ink tabular-nums mt-1">
            {syncSnapshot.lastSyncAt ? formatDateTimeWIB(syncSnapshot.lastSyncAt) : 'Belum ada sesi sync'}
          </p>
          <p className="text-[12px] text-ink-secondary tabular-nums">
            API: {health?.apiOk ? `${health.apiLatencyMs ?? 0} ms` : 'Belum dicek'}
          </p>
        </div>
      </div>

      {syncSnapshot.lastError && (
        <div className="bg-status-cancel-bg border border-status-cancel-border text-status-cancel px-4 py-2.5 rounded-[6px] text-[13px]">
          Error sinkronisasi terakhir: {syncSnapshot.lastError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-white border border-border rounded-[6px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border text-[13px] font-semibold text-ink">
            Antrean Offline Perangkat Ini
          </div>
          {pendingCount === 0 ? (
            <div className="p-6 text-center text-[13px] text-status-done">
              Tidak ada antrean upload atau laporan tertunda di perangkat ini.
            </div>
          ) : (
            <div className="divide-y divide-secondary text-[13px] max-h-[320px] overflow-y-auto">
              {syncSnapshot.uploads.map((item) => (
                <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink truncate">
                      Upload {item.itemType} · {item.woNumber}
                    </p>
                    <p className="text-[12px] text-ink-secondary truncate">
                      {item.lastError || `Percobaan ${item.attempts} · ${item.status}`}
                    </p>
                  </div>
                  <span className="text-[12px] font-medium text-status-pending shrink-0">
                    {item.status}
                  </span>
                </div>
              ))}
              {syncSnapshot.reports.map((item) => (
                <div key={item.id} className="px-4 py-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium text-ink truncate">
                      Laporan ({item.pResult}) · {item.woNumber}
                    </p>
                    <p className="text-[12px] text-ink-secondary truncate">
                      {item.lastError || `Percobaan ${item.attempts} · ${item.status}`}
                    </p>
                  </div>
                  <span className="text-[12px] font-medium text-status-pending shrink-0">
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-border rounded-[6px] overflow-hidden">
          <div className="px-4 py-2.5 border-b border-border text-[13px] font-semibold text-ink">
            Ketersediaan Tabel Sinkronisasi
          </div>
          <div className="max-h-[320px] overflow-y-auto divide-y divide-secondary text-[13px]">
            {tables.length === 0 ? (
              <div className="p-6 text-center text-ink-secondary">Memeriksa tabel...</div>
            ) : (
              tables.map((t) => (
                <div key={t.table} className="px-4 py-2 flex items-center justify-between gap-2">
                  <span className="text-ink">
                    {t.label}{' '}
                    <span className="text-[12px] font-mono text-ink-secondary">({t.table})</span>
                  </span>
                  <span
                    className={`tabular-nums text-[12px] font-medium ${
                      t.status === 'ready'
                        ? 'text-status-done'
                        : t.status === 'missing'
                          ? 'text-status-pending'
                          : 'text-status-cancel'
                    }`}
                  >
                    {t.status === 'ready' ? `${t.count ?? 0} baris` : t.status}
                  </span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
