import { useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { Download, RefreshCw } from 'lucide-react';
import { formatDateTimeWIB, getTodayIsoWIB } from '../lib/date';
import {
  LOGIN_LOG_ACTIONS,
  exportAuditLogsToExcel,
  fetchAuditLogs,
} from '../lib/auditOps';
import type { AuditLogEntry } from '../types/app';
import { MobileCardDetails } from '../components/ui';
import { KpiLiftBox } from '../components/kpi/KpiLiftBox';

const ACTION_LABEL_MAP: Record<string, string> = {
  login: 'Masuk (Login)',
  logout: 'Keluar (Logout)',
  sign_out_all: 'Keluar Semua Perangkat',
  force_logout: 'Force Logout (Superadmin)',
  end_sessions: 'Akhiri Sesi (end_sessions)',
};

export function LoginLogPage() {
  const [dateFrom, setDateFrom] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 14);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState<string>(() => getTodayIsoWIB());
  const [userFilter, setUserFilter] = useState('SEMUA');
  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; label: string; email: string; role: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchAuditLogs({
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      actionsIn: LOGIN_LOG_ACTIONS,
      userId: userFilter,
      limit: 500,
    });
    setEntries(res.entries);
    setUsers(res.users);
    setTruncated(Boolean(res.truncated));
    setError(res.error);
    setLoading(false);
  }, [dateFrom, dateTo, userFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  const stats = useMemo(() => {
    const loginEntries = entries.filter((e) => e.action === 'login');
    const uniqueUsers = new Set(loginEntries.map((e) => e.userId || e.userName));
    const forceLogoutCount = entries.filter(
      (e) => e.action === 'force_logout' || e.action === 'sign_out_all',
    ).length;
    return {
      totalLogins: loginEntries.length,
      uniqueUsers: uniqueUsers.size,
      forceLogoutCount,
    };
  }, [entries]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Login Log</h2>
          <p className="text-[12px] text-ink-secondary">
            Riwayat masuk, keluar, keluar semua perangkat, dan force logout dari tabel audit_logs.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportAuditLogsToExcel(entries, 'MoraJaws_LoginLog')}
            disabled={entries.length === 0}
            className="h-8 px-3 border border-border bg-white hover:bg-hover disabled:opacity-50 rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            onClick={() => void loadLogs()}
            className="h-8 px-3 border border-border bg-white hover:bg-hover text-ink rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Total Login Periode</p>
          <p className="text-[20px] font-semibold text-ink tabular-nums mt-0.5">
            {stats.totalLogins}
          </p>
        </KpiLiftBox>
        <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Pengguna Unik Masuk</p>
          <p className="text-[20px] font-semibold text-ink tabular-nums mt-0.5">
            {stats.uniqueUsers}
          </p>
        </KpiLiftBox>
        <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5">
          <p className="text-[12px] text-ink-secondary">Cabut Sesi / Force Logout</p>
          <p className="text-[20px] font-semibold text-ink tabular-nums mt-0.5">
            {stats.forceLogoutCount}
          </p>
        </KpiLiftBox>
      </div>

      <section className="bg-white border border-border rounded-[6px] p-3 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
        <div>
          <label className="block text-[12px] text-ink-secondary mb-1">Dari Tanggal</label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="w-full h-8 px-2 border border-border rounded-[6px] text-[12px] text-ink tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[12px] text-ink-secondary mb-1">Sampai Tanggal</label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="w-full h-8 px-2 border border-border rounded-[6px] text-[12px] text-ink tabular-nums"
          />
        </div>
        <div>
          <label className="block text-[12px] text-ink-secondary mb-1">Pengguna</label>
          <select
            value={userFilter}
            onChange={(e) => setUserFilter(e.target.value)}
            className="w-full h-8 px-2 border border-border rounded-[6px] bg-white text-[12px] text-ink"
          >
            <option value="SEMUA">Semua Pengguna</option>
            {users.map((u) => (
              <option key={u.id} value={u.id}>
                {u.label} {u.role ? `(${u.role})` : ''}
              </option>
            ))}
          </select>
        </div>
      </section>

      <section className="neu-table-panel neu-mobile-seamless overflow-hidden">
        {truncated && (
          <div className="px-4 py-2 border-b-[1.5px] border-status-pending-border bg-status-pending-bg text-[12px] text-status-pending font-medium">
            Menampilkan 500 entri terbaru — persempit rentang tanggal untuk melihat seluruh data.
          </div>
        )}
        {error ? (
          <div className="p-4 text-[13px] text-status-cancel">{error}</div>
        ) : loading ? (
          <div className="p-6 text-center text-[13px] text-ink-secondary">Memuat login log...</div>
        ) : entries.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-ink-secondary">
            Tidak ada aktivitas login/logout pada periode ini.
          </div>
        ) : (
          <>
            {/* Mobile Cards (<768px) */}
            <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
              {entries.map((entry) => (
                <article
                  key={entry.id}
                  className="neu-card space-y-2.5 text-[12px]"
                >
                  <div className="neu-card-header">
                    <span
                      className={`font-bold text-[13px] ${
                        entry.action === 'force_logout' || entry.action === 'sign_out_all'
                          ? 'text-status-cancel'
                          : entry.action === 'login'
                            ? 'text-status-done'
                            : 'text-ink-secondary'
                      }`}
                    >
                      {ACTION_LABEL_MAP[entry.action] || entry.action}
                    </span>
                    <span className="neu-inset-badge text-[10.5px] font-semibold text-ink-secondary tabular-nums shrink-0">
                      {formatDateTimeWIB(entry.createdAt)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
                    <span className="font-semibold text-ink truncate">{entry.userName}</span>
                    <span className="text-border" aria-hidden="true">·</span>
                    <span className="text-ink-secondary">{entry.userRole || '—'}</span>
                  </div>
                  {entry.metadata && (
                    <MobileCardDetails label="Keterangan">
                      <p className="font-mono text-[11px] text-ink-secondary break-all">
                        {JSON.stringify(entry.metadata)}
                      </p>
                    </MobileCardDetails>
                  )}
                </article>
              ))}
            </div>

            <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-background text-[12px] font-semibold text-ink-secondary">
                    <th className="px-4 py-2">Waktu (WIB)</th>
                    <th className="px-4 py-2">Aktivitas</th>
                    <th className="px-4 py-2">Pengguna</th>
                    <th className="px-4 py-2">Peran</th>
                    <th className="px-4 py-2">Keterangan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-secondary text-[13px]">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="table-row-hover">
                      <td className="px-4 py-2 text-ink-secondary tabular-nums whitespace-nowrap text-[12px]">
                        {formatDateTimeWIB(entry.createdAt)}
                      </td>
                      <td
                        className={`px-4 py-2 font-medium whitespace-nowrap ${
                          entry.action === 'force_logout' || entry.action === 'sign_out_all'
                            ? 'text-status-cancel'
                            : entry.action === 'login'
                              ? 'text-status-done'
                              : 'text-ink-secondary'
                        }`}
                      >
                        {ACTION_LABEL_MAP[entry.action] || entry.action}
                      </td>
                      <td className="px-4 py-2 text-ink whitespace-nowrap">
                        {entry.userName}
                      </td>
                      <td className="px-4 py-2 text-ink-secondary whitespace-nowrap text-[12px]">
                        {entry.userRole || '—'}
                      </td>
                      <td className="px-4 py-2 text-ink-secondary text-[12px] font-mono truncate max-w-[300px]">
                        {entry.metadata ? JSON.stringify(entry.metadata) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>
    </div>
  );
}
