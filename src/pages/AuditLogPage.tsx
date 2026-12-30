import { useCallback, useEffect, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import { formatDateTimeWIB, getTodayIsoWIB } from '../lib/date';
import { exportAuditLogsToExcel, fetchAuditLogs } from '../lib/auditOps';
import type { AuditLogEntry } from '../types/app';
import { MobileCardDetails } from '../components/ui';

export function AuditLogPage() {
  const [dateFrom, setDateFrom] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 7);
    return d.toISOString().slice(0, 10);
  });
  const [dateTo, setDateTo] = useState<string>(() => getTodayIsoWIB());
  const [actionFilter, setActionFilter] = useState('SEMUA');
  const [userFilter, setUserFilter] = useState('SEMUA');
  const [search, setSearch] = useState('');

  const [entries, setEntries] = useState<AuditLogEntry[]>([]);
  const [actions, setActions] = useState<string[]>([]);
  const [users, setUsers] = useState<Array<{ id: string; label: string; email: string; role: string }>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [truncated, setTruncated] = useState(false);
  const [selected, setSelected] = useState<AuditLogEntry | null>(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchAuditLogs({
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
      action: actionFilter,
      userId: userFilter,
      search,
      limit: 500,
    });
    setEntries(res.entries);
    setActions(res.availableActions);
    setUsers(res.users);
    setTruncated(Boolean(res.truncated));
    setError(res.error);
    setLoading(false);
  }, [actionFilter, dateFrom, dateTo, search, userFilter]);

  useEffect(() => {
    void loadLogs();
  }, [loadLogs]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Audit Log</h2>
          <p className="text-[12px] text-ink-secondary">
            Catatan aktivitas operasional, perubahan pengaturan, penghapusan data, backup, dan email dari tabel audit_logs.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => exportAuditLogsToExcel(entries, 'MoraJaws_AuditLog')}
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

      {/* Filter */}
      <section className="bg-white border border-border rounded-[6px] p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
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
          <label className="block text-[12px] text-ink-secondary mb-1">Aksi</label>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="w-full h-8 px-2 border border-border rounded-[6px] bg-white text-[12px] text-ink"
          >
            <option value="SEMUA">Semua Aksi</option>
            {actions.map((act) => (
              <option key={act} value={act}>
                {act}
              </option>
            ))}
          </select>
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
        <div>
          <label className="block text-[12px] text-ink-secondary mb-1">Cari</label>
          <div className="mj-search-morph mj-search-morph-wrap relative">
            <Search className="mj-search-morph-icon w-3.5 h-3.5 text-ink-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Aksi / pengguna / metadata"
              className="w-full h-8 pl-8 pr-2 border border-border rounded-[6px] text-[12px] text-ink"
            />
          </div>
        </div>
      </section>

      <section className="neu-table-panel neu-mobile-seamless overflow-hidden">
        <div className="px-4 py-2.5 border-b-[1.5px] border-[var(--neu-border)] text-[12px] text-ink-secondary tabular-nums flex flex-wrap items-center justify-between gap-2">
          <span>Menampilkan {entries.length} entri audit log</span>
          {truncated && (
            <span className="text-status-pending font-medium">
              Dibatasi 500 entri terbaru — persempit rentang tanggal untuk melihat seluruh data.
            </span>
          )}
        </div>

        {error ? (
          <div className="p-4 text-[13px] text-status-cancel">{error}</div>
        ) : loading ? (
          <div className="p-6 text-center text-[13px] text-ink-secondary">Memuat audit log...</div>
        ) : entries.length === 0 ? (
          <div className="p-6 text-center text-[13px] text-ink-secondary">
            Tidak ada catatan audit pada rentang filter ini.
          </div>
        ) : (
          <>
            {/* Mobile Cards (<768px) */}
            <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
              {entries.map((entry) => (
                <article
                  key={entry.id}
                  className="neu-card space-y-3 text-[12px]"
                >
                  <div className="neu-card-header">
                    <span className="font-mono text-[12.5px] font-bold text-primary break-all min-w-0">
                      {entry.action}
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
                  <MobileCardDetails label="Ringkasan detail">
                    <p className="font-mono text-[11px] text-ink-secondary break-all">
                      {entry.metadata ? JSON.stringify(entry.metadata) : '—'}
                    </p>
                  </MobileCardDetails>
                  <div className="pt-1 flex justify-end">
                    <button
                      type="button"
                      onClick={() => setSelected(entry)}
                      className="min-h-[38px] px-3.5 border border-border bg-white hover:bg-hover rounded-[8px] text-[12px] font-medium text-ink cursor-pointer"
                    >
                      Lihat Detail
                    </button>
                  </div>
                </article>
              ))}
            </div>

            <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-background text-[12px] font-semibold text-ink-secondary">
                    <th className="px-4 py-2">Waktu (WIB)</th>
                    <th className="px-4 py-2">Aksi</th>
                    <th className="px-4 py-2">Pengguna</th>
                    <th className="px-4 py-2">Peran</th>
                    <th className="px-4 py-2">Ringkasan Detail</th>
                    <th className="px-4 py-2 text-right">Detail</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-secondary text-[13px]">
                  {entries.map((entry) => (
                    <tr key={entry.id} className="table-row-hover">
                      <td className="px-4 py-2 text-ink-secondary tabular-nums whitespace-nowrap text-[12px]">
                        {formatDateTimeWIB(entry.createdAt)}
                      </td>
                      <td className="px-4 py-2 font-mono text-[12px] font-medium text-primary whitespace-nowrap">
                        {entry.action}
                      </td>
                      <td className="px-4 py-2 text-ink whitespace-nowrap">
                        {entry.userName}
                      </td>
                      <td className="px-4 py-2 text-ink-secondary whitespace-nowrap text-[12px]">
                        {entry.userRole || '—'}
                      </td>
                      <td className="px-4 py-2 text-ink-secondary text-[12px] max-w-[320px] truncate font-mono">
                        {entry.metadata ? JSON.stringify(entry.metadata) : '—'}
                      </td>
                      <td className="px-4 py-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => setSelected(entry)}
                          className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[4px] text-[12px] text-ink cursor-pointer"
                        >
                          Lihat
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {selected && (
        <div
          className="fixed inset-0 z-modal flex items-center justify-center bg-black/40 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg bg-white border border-border rounded-[8px] overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-ink">Detail Audit Log</h3>
              <button
                type="button"
                aria-label="Tutup detail"
                onClick={() => setSelected(null)}
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="p-4 space-y-2.5 text-[13px]">
              <div className="flex justify-between gap-3">
                <span className="text-ink-secondary">Waktu (WIB)</span>
                <span className="text-ink tabular-nums">{formatDateTimeWIB(selected.createdAt)}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-secondary">Aksi</span>
                <span className="font-mono text-primary">{selected.action}</span>
              </div>
              <div className="flex justify-between gap-3">
                <span className="text-ink-secondary">Pengguna</span>
                <span className="text-ink">
                  {selected.userName} {selected.userRole ? `· ${selected.userRole}` : ''}
                </span>
              </div>
              <div>
                <p className="text-ink-secondary mb-1">Metadata</p>
                <pre className="p-3 bg-background border border-border rounded-[6px] text-[12px] font-mono text-ink overflow-x-auto max-h-64">
                  {selected.metadata ? JSON.stringify(selected.metadata, null, 2) : '(Tidak ada metadata)'}
                </pre>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
