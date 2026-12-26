import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, RotateCcw, Trash2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeWIB, formatDateWIB } from '../lib/date';
import { fetchTableSummaries } from '../lib/settingsOps';
import {
  BACKUP_TABLES,
  buildDatabaseBackupSnapshot,
  downloadBackupAsExcel,
  downloadBackupAsJson,
  exportDataQualityToExcel,
  fetchManagedWorkOrders,
  permanentDeleteWoApi,
  runDataQualityScan,
  setWoDeletedRpc,
} from '../lib/databaseOps';
import { PaginationBar } from '../components/PaginationBar';
import { StatusText } from '../components/StatusText';
import { KpiLiftBox } from '../components/kpi/KpiLiftBox';
import {
  ActiveFilterChipsBar,
  ColumnSearchPopover,
  MobileFilterSheet,
  type ActiveFilterChip,
} from '../components/table/ColumnHeaderFilter';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { GlowButton } from '../components/ui';
import type {
  DataQualityReport,
  ManagedWorkOrderRow,
  TableSummaryItem,
} from '../types/app';

export type DatabaseTabId = 'summary' | 'wo_delete' | 'quality' | 'backup';

interface DatabasePageProps {
  initialTab?: DatabaseTabId;
  deleteOnlyMode?: boolean;
  pageTitle?: string;
}

export function DatabasePage({
  initialTab = 'summary',
  deleteOnlyMode = false,
  pageTitle,
}: DatabasePageProps) {
  const { user, accessToken } = useAuth();
  const isSuperadmin = user?.role === 'superadmin';

  const [tab, setTab] = useState<DatabaseTabId>(deleteOnlyMode ? 'wo_delete' : initialTab);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Ringkasan tabel
  const [summaries, setSummaries] = useState<TableSummaryItem[]>([]);
  const [loadingSummary, setLoadingSummary] = useState(false);

  // Hapus / pulihkan WO
  const [woMode, setWoMode] = useState<'active' | 'deleted'>('active');
  const [woSearch, setWoSearch] = useState('');
  const [woSearchApplied, setWoSearchApplied] = useState('');
  const [woPage, setWoPage] = useState(1);
  const [woPageSize, setWoPageSize] = useState(25);
  const [woTotal, setWoTotal] = useState(0);
  const [woRows, setWoRows] = useState<ManagedWorkOrderRow[]>([]);
  const [deletedSupported, setDeletedSupported] = useState(true);
  const [loadingWo, setLoadingWo] = useState(false);
  const [woError, setWoError] = useState<string | null>(null);
  const [busyWoId, setBusyWoId] = useState<string | null>(null);
  const [woMobileFilterOpen, setWoMobileFilterOpen] = useState(false);
  const [expandedWoId, setExpandedWoId] = useState<string | null>(null);

  // Modal hapus permanen (superadmin, konfirmasi ketik)
  const [hardDeleteTarget, setHardDeleteTarget] = useState<ManagedWorkOrderRow | null>(null);
  const [confirmTyped, setConfirmTyped] = useState('');
  const [hardDeleting, setHardDeleting] = useState(false);

  // Kualitas data
  const [qualityReport, setQualityReport] = useState<DataQualityReport | null>(null);
  const [qualitySubTab, setQualitySubTab] = useState<'duplicates' | 'phones' | 'leaders'>('duplicates');
  const [scanningQuality, setScanningQuality] = useState(false);
  const [qualityError, setQualityError] = useState<string | null>(null);

  // Backup export
  const [selectedBackupTables, setSelectedBackupTables] = useState<string[]>(() =>
    BACKUP_TABLES.map((t) => t.table),
  );
  const [backupProgress, setBackupProgress] = useState<{
    running: boolean;
    label: string;
    done: number;
    total: number;
  } | null>(null);

  useEffect(() => {
    setTab(deleteOnlyMode ? 'wo_delete' : initialTab);
  }, [deleteOnlyMode, initialTab]);

  const loadSummaries = useCallback(async () => {
    setLoadingSummary(true);
    const list = await fetchTableSummaries();
    setSummaries(list);
    setLoadingSummary(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setWoSearchApplied((prev) => {
        if (prev === woSearch) return prev;
        setWoPage(1);
        return woSearch;
      });
    }, 280);
    return () => window.clearTimeout(timer);
  }, [woSearch]);

  const loadWoRows = useCallback(async () => {
    setLoadingWo(true);
    setWoError(null);
    const res = await fetchManagedWorkOrders({
      mode: woMode,
      search: woSearchApplied,
      page: woPage,
      pageSize: woPageSize,
    });
    setWoRows(res.rows);
    setWoTotal(res.total);
    setDeletedSupported(res.deletedColumnSupported);
    setWoError(res.error);
    setLoadingWo(false);
  }, [woMode, woPage, woPageSize, woSearchApplied]);

  const executeQualityScan = useCallback(async () => {
    setScanningQuality(true);
    setQualityError(null);
    const res = await runDataQualityScan();
    setQualityReport(res.report);
    setQualityError(res.error);
    setScanningQuality(false);
  }, []);

  useEffect(() => {
    if (tab === 'summary') void loadSummaries();
    if (tab === 'wo_delete') void loadWoRows();
    if (tab === 'quality' && !qualityReport) void executeQualityScan();
  }, [executeQualityScan, loadSummaries, loadWoRows, qualityReport, tab]);

  const woFilterChips = useMemo<ActiveFilterChip[]>(() => {
    const list: ActiveFilterChip[] = [];
    if (woMode === 'deleted') {
      list.push({
        id: 'db-wo-mode',
        label: 'Daftar',
        value: 'WO Terhapus',
        onRemove: () => {
          setWoMode('active');
          setWoPage(1);
        },
      });
    }
    if (woSearchApplied.trim()) {
      list.push({
        id: 'db-wo-search',
        label: 'Cari',
        value: woSearchApplied.trim(),
        onRemove: () => {
          setWoSearch('');
          setWoSearchApplied('');
          setWoPage(1);
        },
      });
    }
    return list;
  }, [woMode, woSearchApplied]);

  if (!user) return null;

  const tabs: Array<{ id: DatabaseTabId; label: string }> = deleteOnlyMode
    ? [{ id: 'wo_delete', label: 'Hapus / Pulihkan WO' }]
    : [
        { id: 'summary', label: 'Ringkasan Tabel' },
        { id: 'wo_delete', label: 'Hapus / Pulihkan WO' },
        { id: 'quality', label: 'Kualitas Data' },
        { id: 'backup', label: 'Backup Export' },
      ];

  const handleToggleSoftDelete = async (row: ManagedWorkOrderRow, deleted: boolean) => {
    setBusyWoId(row.id);
    setFeedback(null);
    const res = await setWoDeletedRpc(row.id, deleted, row.ticketCode, user.id);
    setBusyWoId(null);
    if (!res.ok) {
      setFeedback({
        kind: 'error',
        text: `Gagal ${deleted ? 'menghapus' : 'memulihkan'} WO ${row.ticketCode}: ${res.error}`,
      });
      return;
    }
    setFeedback({
      kind: 'success',
      text: deleted
        ? `WO ${row.ticketCode} dipindahkan ke daftar terhapus (soft delete).`
        : `WO ${row.ticketCode} berhasil dipulihkan ke daftar aktif.`,
    });
    await loadWoRows();
  };

  const handleConfirmHardDelete = async () => {
    if (!hardDeleteTarget || !isSuperadmin) return;
    if (confirmTyped.trim() !== hardDeleteTarget.ticketCode) {
      setFeedback({
        kind: 'error',
        text: `Ketik persis nomor WO "${hardDeleteTarget.ticketCode}" untuk konfirmasi hapus permanen.`,
      });
      return;
    }
    setHardDeleting(true);
    const res = await permanentDeleteWoApi({
      accessToken,
      woId: hardDeleteTarget.id,
      confirmWoNumber: confirmTyped.trim(),
    });
    setHardDeleting(false);
    const targetCode = hardDeleteTarget.ticketCode;
    setHardDeleteTarget(null);
    setConfirmTyped('');
    if (!res.ok) {
      setFeedback({ kind: 'error', text: res.error || 'Gagal menghapus permanen WO.' });
      return;
    }
    setFeedback({
      kind: 'success',
      text: `WO ${targetCode} telah dihapus permanen dan dicatat di Audit Log.`,
    });
    await Promise.all([loadWoRows(), loadSummaries()]);
  };

  const handleRunBackup = async (format: 'json' | 'excel') => {
    if (selectedBackupTables.length === 0) {
      setFeedback({ kind: 'error', text: 'Pilih minimal satu tabel untuk diekspor.' });
      return;
    }
    setFeedback(null);
    setBackupProgress({
      running: true,
      label: 'Menyiapkan snapshot...',
      done: 0,
      total: selectedBackupTables.length,
    });
    try {
      const snapshot = await buildDatabaseBackupSnapshot({
        tables: selectedBackupTables,
        actorUserId: user.id,
        onProgress: (label, done, total) => {
          setBackupProgress({ running: true, label, done, total });
        },
      });
      if (format === 'json') {
        downloadBackupAsJson(snapshot);
      } else {
        downloadBackupAsExcel(snapshot);
      }
      const totalRows = Object.values(snapshot.rowCounts).reduce((a, b) => a + b, 0);
      setFeedback({
        kind: 'success',
        text: `Backup ${format === 'json' ? 'JSON' : 'Excel multi-sheet'} selesai (${Object.keys(snapshot.tables).length} tabel, ${totalRows.toLocaleString('id-ID')} baris).${
          snapshot.skipped.length > 0 ? ` ${snapshot.skipped.length} tabel dilewati.` : ''
        }`,
      });
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal membuat file backup.',
      });
    } finally {
      setBackupProgress(null);
    }
  };

  const toggleBackupTable = (table: string) => {
    setSelectedBackupTables((prev) =>
      prev.includes(table) ? prev.filter((t) => t !== table) : [...prev, table],
    );
  };

  const totalRowsCount = summaries.reduce((acc, s) => acc + (s.count ?? 0), 0);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">
            {pageTitle || (deleteOnlyMode ? 'Hapus Data Work Order' : 'Manajemen Database & Backup')}
          </h2>
          <p className="text-[12px] text-ink-secondary">
            {deleteOnlyMode
              ? 'Hapus sementara dan pulihkan Work Order melalui set_wo_deleted. Hapus permanen hanya tersedia untuk Superadmin.'
              : 'Ringkasan tabel, hapus/pulihkan WO, cek kualitas data, dan ekspor backup JSON lengkap atau Excel multi-sheet.'}
          </p>
        </div>
      </div>

      {!deleteOnlyMode && (
        <div className="flex flex-wrap items-center gap-1 p-1 bg-secondary border border-border rounded-[6px]">
          {tabs.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setTab(item.id);
                setFeedback(null);
              }}
              className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] whitespace-nowrap cursor-pointer ${
                tab === item.id
                  ? 'bg-white text-primary border border-border'
                  : 'text-ink-secondary hover:text-ink border border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-[6px] border text-[13px] flex items-center justify-between gap-3 ${
            feedback.kind === 'success'
              ? 'bg-status-done-bg border-status-done-border text-status-done'
              : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[12px] underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* TAB 1: Ringkasan Tabel */}
      {tab === 'summary' && (
        <section className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5">
              <p className="text-[12px] text-ink-secondary">Total Baris Terbaca</p>
              <p className="text-[20px] font-semibold text-ink tabular-nums mt-0.5">
                {totalRowsCount.toLocaleString('id-ID')}
              </p>
            </KpiLiftBox>
            <KpiLiftBox tone="surface" className="bg-white border border-border rounded-[6px] p-3.5">
              <p className="text-[12px] text-ink-secondary">Tabel Siap</p>
              <p className="text-[20px] font-semibold text-ink tabular-nums mt-0.5">
                {summaries.filter((s) => s.status === 'ready').length} / {summaries.length}
              </p>
            </KpiLiftBox>
            <KpiLiftBox
              tone="surface"
              ignoreNestedInteractive
              className="bg-white border border-border rounded-[6px] p-3.5 flex items-center justify-between gap-2"
            >
              <div>
                <p className="text-[12px] text-ink-secondary">Belum Tersedia / Terbatas</p>
                <p className="text-[20px] font-semibold text-ink tabular-nums mt-0.5">
                  {summaries.filter((s) => s.status !== 'ready').length}
                </p>
              </div>
              <button
                type="button"
                disabled={loadingSummary}
                onClick={() => void loadSummaries()}
                className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingSummary ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                <span>Muat Ulang</span>
              </button>
            </KpiLiftBox>
          </div>

          <div className="wo-table-shell">
            {loadingSummary ? (
              <div className="p-6 text-center text-[13px] text-ink-secondary">Menghitung baris tabel...</div>
            ) : (
              <>
                <div className="md:hidden divide-y divide-border">
                  {summaries.map((item) => (
                    <article key={item.table} className="p-3.5 space-y-1.5 bg-white">
                      <div className="flex items-start justify-between gap-2 min-w-0">
                        <div className="min-w-0">
                          <div className="text-[13px] font-semibold text-ink truncate">{item.label}</div>
                          <div className="font-code text-[11px] text-ink-secondary truncate">{item.table}</div>
                        </div>
                        <span className="shrink-0 text-[12px] font-medium">
                          {item.status === 'ready' && <span className="text-status-done">Tersedia</span>}
                          {item.status === 'missing' && <span className="text-status-pending">Belum Ada</span>}
                          {item.status === 'restricted' && <span className="text-status-pending">Dibatasi RLS</span>}
                          {item.status === 'error' && <span className="text-status-cancel">Error</span>}
                        </span>
                      </div>
                      <div className="text-[12px] text-ink-secondary">
                        Jumlah baris:{' '}
                        <span className="font-semibold text-ink tabular-nums">
                          {item.count !== null ? item.count.toLocaleString('id-ID') : '—'}
                        </span>
                      </div>
                      {item.message && (
                        <MobileCardDetails>
                          <MobileDetailRow label="Catatan" value={item.message} />
                        </MobileCardDetails>
                      )}
                    </article>
                  ))}
                </div>
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="wo-table-thead border-b border-border text-[12px] font-semibold text-ink-secondary">
                      <tr>
                        <th className="wo-table-cell font-semibold whitespace-nowrap">Entitas</th>
                        <th className="wo-table-cell font-semibold whitespace-nowrap">Nama Tabel</th>
                        <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Jumlah Baris</th>
                        <th className="wo-table-cell font-semibold whitespace-nowrap">Status</th>
                        <th className="wo-table-cell font-semibold whitespace-nowrap">Catatan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {summaries.map((item) => (
                        <tr key={item.table} className="wo-table-row">
                          <td className="wo-table-cell font-medium text-ink whitespace-nowrap">
                            {item.label}
                          </td>
                          <td className="wo-table-cell font-code text-[12px] text-ink-secondary whitespace-nowrap">
                            {item.table}
                          </td>
                          <td className="wo-table-cell text-right tabular-nums font-medium text-ink">
                            {item.count !== null ? item.count.toLocaleString('id-ID') : '—'}
                          </td>
                          <td className="wo-table-cell whitespace-nowrap text-[12px] font-medium">
                            {item.status === 'ready' && <span className="text-status-done">Tersedia</span>}
                            {item.status === 'missing' && <span className="text-status-pending">Belum Ada</span>}
                            {item.status === 'restricted' && <span className="text-status-pending">Dibatasi RLS</span>}
                            {item.status === 'error' && <span className="text-status-cancel">Error</span>}
                          </td>
                          <td className="wo-table-cell text-[12px] text-ink-secondary">
                            {item.message || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </section>
      )}

      {/* TAB 2: Hapus / Pulihkan WO */}
      {tab === 'wo_delete' && (
        <section className="wo-table-shell">
          <ActiveFilterChipsBar
            chips={woFilterChips}
            onResetAll={() => {
              setWoMode('active');
              setWoSearch('');
              setWoSearchApplied('');
              setWoPage(1);
            }}
            uncolumnedFiltersSlot={
              <div className="flex items-center gap-1 p-1 bg-secondary border border-border rounded-[10px]">
                <button
                  type="button"
                  onClick={() => {
                    setWoMode('active');
                    setWoPage(1);
                  }}
                  className={`px-3 py-1 text-[12px] font-medium rounded-[8px] whitespace-nowrap cursor-pointer ${
                    woMode === 'active'
                      ? 'bg-surface text-primary border border-border font-semibold'
                      : 'text-ink-secondary hover:text-ink border border-transparent'
                  }`}
                >
                  WO Aktif
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWoMode('deleted');
                    setWoPage(1);
                  }}
                  className={`px-3 py-1 text-[12px] font-medium rounded-[8px] whitespace-nowrap cursor-pointer ${
                    woMode === 'deleted'
                      ? 'bg-surface text-primary border border-border font-semibold'
                      : 'text-ink-secondary hover:text-ink border border-transparent'
                  }`}
                >
                  WO Terhapus
                </button>
              </div>
            }
            trailingSlot={
              <button
                type="button"
                disabled={loadingWo}
                onClick={() => void loadWoRows()}
                className="min-h-[44px] md:min-h-0 md:h-8 px-3 border border-border bg-surface hover:bg-hover rounded-[10px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingWo ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                <span>Muat Ulang</span>
              </button>
            }
            mobileSearch={{
              value: woSearch,
              placeholder: 'Cari WO / pelanggan / Customer ID / telepon',
              onChange: setWoSearch,
              onSubmit: () => {
                setWoSearchApplied(woSearch);
                setWoPage(1);
              },
              activeFilterCount: woMode === 'deleted' ? 1 : 0,
              onOpenSheet: () => setWoMobileFilterOpen(true),
            }}
          />

          {!deletedSupported && (
            <div className="px-4 py-2 bg-status-pending-bg border-b border-status-pending-border text-[12px] text-status-pending">
              Kolom <code>deleted_at</code> belum terdeteksi pada tabel <code>work_orders</code>. Aksi hapus/pulihkan tetap memanggil RPC <code>set_wo_deleted</code>.
            </div>
          )}

          {woError ? (
            <div className="p-4 text-[13px] text-status-cancel">{woError}</div>
          ) : loadingWo ? (
            <div className="p-6 text-center text-[13px] text-ink-secondary">Memuat daftar Work Order...</div>
          ) : woRows.length === 0 ? (
            <div className="p-6 text-center text-[13px] text-ink-secondary">
              {woMode === 'deleted'
                ? 'Tidak ada Work Order di daftar terhapus.'
                : 'Tidak ada Work Order aktif yang cocok.'}
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="wo-table-thead border-b border-border text-[12px] font-semibold text-ink-secondary">
                    <tr>
                      <th className="wo-table-cell">
                        <ColumnSearchPopover
                          label="WO Number"
                          value={woSearchApplied}
                          placeholder="Nomor WO / Customer ID..."
                          onApply={(val) => {
                            setWoSearch(val);
                            setWoSearchApplied(val);
                            setWoPage(1);
                          }}
                        />
                      </th>
                      <th className="wo-table-cell">
                        <ColumnSearchPopover
                          label="Pelanggan"
                          value={woSearchApplied}
                          placeholder="Nama / telepon / Customer ID..."
                          onApply={(val) => {
                            setWoSearch(val);
                            setWoSearchApplied(val);
                            setWoPage(1);
                          }}
                        />
                      </th>
                      <th className="wo-table-cell font-semibold whitespace-nowrap">Kontraktor</th>
                      <th className="wo-table-cell font-semibold whitespace-nowrap">Area</th>
                      <th className="wo-table-cell font-semibold whitespace-nowrap">Jadwal (WIB)</th>
                      <th className="wo-table-cell font-semibold whitespace-nowrap">Status</th>
                      {woMode === 'deleted' && (
                        <th className="wo-table-cell font-semibold whitespace-nowrap">Dihapus (WIB)</th>
                      )}
                      <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {woRows.map((row) => (
                      <tr key={row.id} className="wo-table-row">
                        <td className="wo-table-cell font-code font-medium text-primary whitespace-nowrap">
                          {row.ticketCode}
                        </td>
                        <td className="wo-table-cell whitespace-nowrap">
                          <p className="text-[13px] font-medium text-ink leading-tight">
                            {row.customerName || '—'}
                          </p>
                          <p className="font-code text-[11px] text-ink-muted tabular-nums leading-tight mt-0.5">
                            {row.customerId || '—'}
                          </p>
                        </td>
                        <td className="wo-table-cell text-ink-secondary whitespace-nowrap">
                          {row.contractor || '—'}
                        </td>
                        <td className="wo-table-cell text-ink-secondary whitespace-nowrap">
                          {row.area || '—'}
                        </td>
                        <td className="wo-table-cell text-ink-secondary tabular-nums whitespace-nowrap">
                          {formatDateWIB(row.scheduledAt)}
                        </td>
                        <td className="wo-table-cell whitespace-nowrap">
                          <StatusText status={row.status || '—'} />
                        </td>
                        {woMode === 'deleted' && (
                          <td className="wo-table-cell text-ink-secondary tabular-nums whitespace-nowrap">
                            {row.deletedAt ? formatDateTimeWIB(row.deletedAt) : '—'}
                          </td>
                        )}
                        <td className="wo-table-cell text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            {woMode === 'active' ? (
                              <button
                                type="button"
                                disabled={busyWoId === row.id}
                                onClick={() => void handleToggleSoftDelete(row, true)}
                                className="h-7 px-2.5 border border-border bg-surface hover:border-status-pending hover:text-status-pending rounded-[8px] text-[12px] font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Hapus</span>
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyWoId === row.id}
                                onClick={() => void handleToggleSoftDelete(row, false)}
                                className="h-7 px-2.5 border border-border bg-surface hover:border-status-done hover:text-status-done rounded-[8px] text-[12px] font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
                                <span>Pulihkan</span>
                              </button>
                            )}

                            {isSuperadmin && (
                              <button
                                type="button"
                                onClick={() => {
                                  setHardDeleteTarget(row);
                                  setConfirmTyped('');
                                }}
                                className="h-7 px-2.5 border border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel rounded-[8px] text-[12px] font-medium cursor-pointer"
                              >
                                Hapus Permanen
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile expandable cards */}
              <div className="md:hidden p-2.5 bg-background space-y-2">
                {woRows.map((row) => (
                  <WorkOrderMobileCard
                    key={row.id}
                    ticketCode={row.ticketCode}
                    status={row.status || '—'}
                    customerName={row.customerName}
                    customerId={row.customerId}
                    slotTime={row.slotTime}
                    area={row.area}
                    expanded={expandedWoId === row.id}
                    onToggleExpand={() =>
                      setExpandedWoId((prev) => (prev === row.id ? null : row.id))
                    }
                    address={row.address}
                    fdtCode={row.fdtCode}
                    fatCode={row.fatCode}
                    category={row.serviceType}
                    contractor={row.contractor}
                    installer={row.installer}
                    phone={row.phone1}
                    extraDetailFields={[
                      {
                        label: 'Jadwal (WIB)',
                        value: formatDateWIB(row.scheduledAt),
                        mono: true,
                      },
                      ...(woMode === 'deleted'
                        ? [
                            {
                              label: 'Dihapus (WIB)',
                              value: row.deletedAt ? formatDateTimeWIB(row.deletedAt) : '—',
                              mono: true,
                            },
                          ]
                        : []),
                    ]}
                    actions={
                      <>
                        {woMode === 'active' ? (
                          <GlowButton
                            type="button"
                            disabled={busyWoId === row.id}
                            loading={busyWoId === row.id}
                            loadingText="Menghapus..."
                            isLightSurface
                            outerGlowColor="#9D5CFF"
                            onClick={() => void handleToggleSoftDelete(row, true)}
                            className="min-h-[44px] flex-1 px-3 border border-border bg-surface hover:border-status-pending hover:text-status-pending rounded-[10px] text-[13px] font-semibold text-ink inline-flex items-center justify-center cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                            <span>Hapus</span>
                          </GlowButton>
                        ) : (
                          <GlowButton
                            type="button"
                            disabled={busyWoId === row.id}
                            loading={busyWoId === row.id}
                            loadingText="Memulihkan..."
                            isLightSurface
                            outerGlowColor="#9D5CFF"
                            onClick={() => void handleToggleSoftDelete(row, false)}
                            className="min-h-[44px] flex-1 px-3 border border-border bg-surface hover:border-status-done hover:text-status-done rounded-[10px] text-[13px] font-semibold text-ink inline-flex items-center justify-center cursor-pointer"
                          >
                            <RotateCcw className="w-4 h-4" strokeWidth={1.75} />
                            <span>Pulihkan</span>
                          </GlowButton>
                        )}
                        {isSuperadmin && (
                          <GlowButton
                            type="button"
                            outerGlowColor="#BA1A1A"
                            touchGlowGradient="radial-gradient(circle, rgba(186, 26, 26, 0.42) 0%, rgba(186, 26, 26, 0.18) 45%, rgba(186, 26, 26, 0) 72%)"
                            onClick={() => {
                              setHardDeleteTarget(row);
                              setConfirmTyped('');
                            }}
                            className="min-h-[44px] flex-1 px-3 border border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel rounded-[10px] text-[13px] font-semibold inline-flex items-center justify-center cursor-pointer"
                          >
                            Hapus Permanen
                          </GlowButton>
                        )}
                      </>
                    }
                  />
                ))}
              </div>
            </>
          )}

          <PaginationBar
            page={woPage}
            pageSize={woPageSize}
            total={woTotal}
            loading={loadingWo}
            onPageChange={setWoPage}
            onPageSizeChange={(s) => {
              setWoPageSize(s);
              setWoPage(1);
            }}
          />

          <MobileFilterSheet
            open={woMobileFilterOpen}
            title="Filter Daftar WO"
            onClose={() => setWoMobileFilterOpen(false)}
            onReset={() => {
              setWoMode('active');
              setWoSearch('');
              setWoSearchApplied('');
              setWoPage(1);
            }}
          >
            <div className="space-y-1.5">
              <label className="block text-[12px] font-semibold text-ink-secondary">
                Status Data WO
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setWoMode('active');
                    setWoPage(1);
                  }}
                  className={`min-h-[44px] px-3 rounded-[10px] border text-[13px] font-semibold cursor-pointer ${
                    woMode === 'active'
                      ? 'bg-selected border-lilac text-primary'
                      : 'bg-surface border-border text-ink-secondary'
                  }`}
                >
                  WO Aktif
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setWoMode('deleted');
                    setWoPage(1);
                  }}
                  className={`min-h-[44px] px-3 rounded-[10px] border text-[13px] font-semibold cursor-pointer ${
                    woMode === 'deleted'
                      ? 'bg-selected border-lilac text-primary'
                      : 'bg-surface border-border text-ink-secondary'
                  }`}
                >
                  WO Terhapus
                </button>
              </div>
            </div>
          </MobileFilterSheet>
        </section>
      )}

      {/* TAB 3: Cek Kualitas Data */}
      {tab === 'quality' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-[12px] text-ink-secondary tabular-nums">
              {qualityReport
                ? `Dipindai ${formatDateTimeWIB(qualityReport.scannedAt)} · ${qualityReport.totalWoScanned.toLocaleString('id-ID')} WO aktif · ${qualityReport.totalContractorsScanned} kontraktor`
                : 'Jalankan pemindaian untuk mendeteksi duplikat pelanggan, telepon tidak valid, dan kontraktor tanpa leader.'}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {qualityReport && (
                <button
                  type="button"
                  onClick={() => exportDataQualityToExcel(qualityReport)}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Export Temuan Excel</span>
                </button>
              )}
              <button
                type="button"
                disabled={scanningQuality}
                onClick={() => void executeQualityScan()}
                className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${scanningQuality ? 'animate-spin' : ''}`} strokeWidth={1.75} />
                <span>{scanningQuality ? 'Memindai...' : 'Pindai Ulang'}</span>
              </button>
            </div>
          </div>

          {qualityError && (
            <div className="bg-status-cancel-bg border border-status-cancel-border text-status-cancel px-4 py-2.5 rounded-[6px] text-[13px]">
              {qualityError}
            </div>
          )}

          {qualityReport && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <KpiLiftBox
                  tone="surface"
                  onClick={() => setQualitySubTab('duplicates')}
                  className={`text-left bg-white border rounded-[6px] p-3.5 cursor-pointer ${
                    qualitySubTab === 'duplicates' ? 'border-primary' : 'border-border'
                  }`}
                >
                  <p className="text-[12px] text-ink-secondary">Duplikat Pelanggan</p>
                  <p className="text-[20px] font-semibold tabular-nums text-ink mt-0.5">
                    {qualityReport.duplicateCustomers.length}
                  </p>
                </KpiLiftBox>
                <KpiLiftBox
                  tone="surface"
                  onClick={() => setQualitySubTab('phones')}
                  className={`text-left bg-white border rounded-[6px] p-3.5 cursor-pointer ${
                    qualitySubTab === 'phones' ? 'border-primary' : 'border-border'
                  }`}
                >
                  <p className="text-[12px] text-ink-secondary">Telepon Tidak Valid</p>
                  <p className="text-[20px] font-semibold tabular-nums text-ink mt-0.5">
                    {qualityReport.invalidPhones.length}
                  </p>
                </KpiLiftBox>
                <KpiLiftBox
                  tone="surface"
                  onClick={() => setQualitySubTab('leaders')}
                  className={`text-left bg-white border rounded-[6px] p-3.5 cursor-pointer ${
                    qualitySubTab === 'leaders' ? 'border-primary' : 'border-border'
                  }`}
                >
                  <p className="text-[12px] text-ink-secondary">Kontraktor Tanpa Leader</p>
                  <p className="text-[20px] font-semibold tabular-nums text-ink mt-0.5">
                    {qualityReport.contractorsWithoutLeader.length}
                  </p>
                </KpiLiftBox>
              </div>

              <div className="wo-table-shell">
                {qualitySubTab === 'duplicates' &&
                  (qualityReport.duplicateCustomers.length === 0 ? (
                    <div className="p-6 text-center text-[13px] text-status-done">
                      Tidak ditemukan duplikat pelanggan.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden divide-y divide-border">
                        {qualityReport.duplicateCustomers.map((d) => (
                          <article key={d.key} className="p-3.5 space-y-1.5 bg-white">
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="min-w-0">
                                <div className="text-[13px] font-semibold text-ink truncate">{d.customerName}</div>
                                <div className="font-code text-[11px] text-ink-secondary truncate">{d.customerId}</div>
                              </div>
                              <span className="shrink-0 inline-flex items-center rounded-md bg-status-pending-bg px-2 py-0.5 text-[11px] font-semibold text-status-pending tabular-nums">
                                {d.count} WO
                              </span>
                            </div>
                            <div className="text-[12px] text-ink-secondary">
                              {d.reason === 'customer_id' ? 'ID sama' : 'Nama & telepon'} · <span className="font-code">{d.phone}</span>
                            </div>
                            <MobileCardDetails>
                              <MobileDetailRow
                                label="Nomor WO"
                                value={
                                  <span className="font-code break-words">
                                    {d.woNumbers.slice(0, 6).join(', ')}
                                    {d.woNumbers.length > 6 ? ` (+${d.woNumbers.length - 6})` : ''}
                                  </span>
                                }
                              />
                            </MobileCardDetails>
                          </article>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="wo-table-thead border-b border-border text-[12px] font-semibold text-ink-secondary">
                            <tr>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Kriteria</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">ID Pelanggan</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Nama</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Telepon</th>
                              <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Jumlah WO</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Nomor WO Terkait</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {qualityReport.duplicateCustomers.map((d) => (
                              <tr key={d.key} className="wo-table-row">
                                <td className="wo-table-cell whitespace-nowrap text-ink-secondary">
                                  {d.reason === 'customer_id' ? 'ID sama' : 'Nama & telepon'}
                                </td>
                                <td className="wo-table-cell font-code text-[12px] text-ink whitespace-nowrap">
                                  {d.customerId}
                                </td>
                                <td className="wo-table-cell text-ink whitespace-nowrap">
                                  {d.customerName}
                                </td>
                                <td className="wo-table-cell font-code text-[12px] text-ink-secondary whitespace-nowrap">
                                  {d.phone}
                                </td>
                                <td className="wo-table-cell text-right tabular-nums font-semibold text-status-pending">
                                  {d.count}
                                </td>
                                <td className="wo-table-cell font-code text-[12px] text-ink-secondary">
                                  {d.woNumbers.slice(0, 6).join(', ')}
                                  {d.woNumbers.length > 6 ? ` (+${d.woNumbers.length - 6})` : ''}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ))}

                {qualitySubTab === 'phones' &&
                  (qualityReport.invalidPhones.length === 0 ? (
                    <div className="p-6 text-center text-[13px] text-status-done">
                      Semua nomor telepon valid.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden divide-y divide-border">
                        {qualityReport.invalidPhones.slice(0, 300).map((p, idx) => (
                          <article key={`${p.woId}-${p.field}-${idx}`} className="p-3.5 space-y-1.5 bg-white">
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="min-w-0">
                                <div className="font-code text-[13px] font-semibold text-ink truncate">{p.woNumber}</div>
                                <div className="text-[12px] text-ink-secondary truncate">{p.customerName || '—'}</div>
                              </div>
                              <span className="shrink-0 font-code text-[11px] rounded-md bg-secondary px-2 py-0.5 text-ink-secondary">
                                {p.field}
                              </span>
                            </div>
                            <div className="font-code text-[12px] text-status-cancel break-all">{p.value}</div>
                            <div className="text-[12px] text-ink-secondary">{p.reason}</div>
                          </article>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="wo-table-thead border-b border-border text-[12px] font-semibold text-ink-secondary">
                            <tr>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">WO Number</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Pelanggan</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Kolom</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Nilai</th>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Keterangan</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {qualityReport.invalidPhones.slice(0, 300).map((p, idx) => (
                              <tr key={`${p.woId}-${p.field}-${idx}`} className="wo-table-row">
                                <td className="wo-table-cell font-code text-[12px] text-ink whitespace-nowrap">
                                  {p.woNumber}
                                </td>
                                <td className="wo-table-cell text-ink whitespace-nowrap">
                                  {p.customerName || '—'}
                                </td>
                                <td className="wo-table-cell font-code text-[12px] text-ink-secondary whitespace-nowrap">
                                  {p.field}
                                </td>
                                <td className="wo-table-cell font-code text-[12px] text-status-cancel whitespace-nowrap">
                                  {p.value}
                                </td>
                                <td className="wo-table-cell text-ink-secondary">{p.reason}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ))}

                {qualitySubTab === 'leaders' &&
                  (qualityReport.contractorsWithoutLeader.length === 0 ? (
                    <div className="p-6 text-center text-[13px] text-status-done">
                      Semua kontraktor telah memiliki pemetaan leader aktif.
                    </div>
                  ) : (
                    <>
                      <div className="md:hidden divide-y divide-border">
                        {qualityReport.contractorsWithoutLeader.map((c) => (
                          <article key={c.contractorId} className="p-3.5 bg-white flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-[13px] font-semibold text-ink truncate">{c.contractorName}</div>
                              <div className="text-[12px] text-ink-secondary tabular-nums">
                                Installer aktif: {c.activeInstallers}
                              </div>
                            </div>
                            <span className="shrink-0 rounded-md bg-secondary px-2 py-0.5 text-[12px] font-semibold text-ink tabular-nums">
                              {c.totalWo} WO
                            </span>
                          </article>
                        ))}
                      </div>
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead className="wo-table-thead border-b border-border text-[12px] font-semibold text-ink-secondary">
                            <tr>
                              <th className="wo-table-cell font-semibold whitespace-nowrap">Kontraktor</th>
                              <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Installer Aktif</th>
                              <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Total WO</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {qualityReport.contractorsWithoutLeader.map((c) => (
                              <tr key={c.contractorId} className="wo-table-row">
                                <td className="wo-table-cell font-medium text-ink">
                                  {c.contractorName}
                                </td>
                                <td className="wo-table-cell text-right tabular-nums text-ink-secondary">
                                  {c.activeInstallers}
                                </td>
                                <td className="wo-table-cell text-right tabular-nums text-ink font-medium">
                                  {c.totalWo}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* TAB 4: Backup Export */}
      {tab === 'backup' && (
        <section className="bg-white border border-border rounded-[6px] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-ink">Backup Export Database</h3>
              <p className="text-[12px] text-ink-secondary">
                Unduh snapshot lengkap seluruh tabel terpilih dalam format JSON terstruktur atau
                Excel (.xlsx) multi-sheet (diambil bertahap per 1.000 baris hingga tuntas; jika
                gagal di tengah, proses dibatalkan tanpa membuat file tidak lengkap).
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={Boolean(backupProgress)}
                onClick={() => void handleRunBackup('json')}
                className="h-9 px-3.5 border border-primary text-primary bg-white hover:bg-hover disabled:opacity-50 rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={1.75} />
                <span>Export JSON Lengkap</span>
              </button>
              <button
                type="button"
                disabled={Boolean(backupProgress)}
                onClick={() => void handleRunBackup('excel')}
                className="h-9 px-3.5 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={1.75} />
                <span>Export Excel Multi-Sheet</span>
              </button>
            </div>
          </div>

          {backupProgress && (
            <div className="px-3.5 py-2.5 border border-border bg-background rounded-[6px] text-[13px] text-ink tabular-nums">
              Mengambil data: {backupProgress.label} ({backupProgress.done}/{backupProgress.total})
            </div>
          )}

          <div className="flex items-center gap-3 text-[12px]">
            <button
              type="button"
              onClick={() => setSelectedBackupTables(BACKUP_TABLES.map((t) => t.table))}
              className="text-primary hover:underline cursor-pointer"
            >
              Pilih semua
            </button>
            <span className="text-border">·</span>
            <button
              type="button"
              onClick={() => setSelectedBackupTables([])}
              className="text-ink-secondary hover:underline cursor-pointer"
            >
              Kosongkan pilihan
            </button>
            <span className="text-border">·</span>
            <span className="text-ink-secondary tabular-nums">
              {selectedBackupTables.length} dari {BACKUP_TABLES.length} tabel dipilih
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {BACKUP_TABLES.map((item) => {
              const checked = selectedBackupTables.includes(item.table);
              return (
                <label
                  key={item.table}
                  className={`flex items-center gap-2 px-3 py-2 border rounded-[6px] cursor-pointer text-[13px] ${
                    checked ? 'border-primary bg-background' : 'border-border bg-white'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleBackupTable(item.table)}
                    className="w-4 h-4 accent-primary"
                  />
                  <span className="min-w-0 truncate">
                    <span className="text-ink font-medium block truncate">{item.label}</span>
                    <span className="text-[11px] font-mono text-ink-secondary">{item.table}</span>
                  </span>
                </label>
              );
            })}
          </div>
        </section>
      )}

      {/* Modal Konfirmasi Ketik Hapus Permanen (Superadmin) */}
      {hardDeleteTarget && isSuperadmin && (
        <div
          className="fixed inset-0 z-modal flex items-center justify-center bg-black/45 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md bg-surface border border-border rounded-[16px] shadow-[var(--shadow-tactile-menu)] p-5 space-y-4">
            <div className="space-y-1.5">
              <h3 className="font-display text-[15px] font-semibold text-status-cancel">
                Konfirmasi Hapus Permanen WO
              </h3>
              <p className="text-[13px] text-ink-secondary">
                Tindakan ini akan menghapus Work Order{' '}
                <strong className="font-code text-ink">{hardDeleteTarget.ticketCode}</strong>{' '}
                beserta relasi foto, laporan, pesan, dan verifikasi secara permanen. Tidak dapat
                dipulihkan.
              </p>
            </div>

            <div>
              <label className="block text-[12px] text-ink-secondary mb-1">
                Ketik persis nomor WO <strong className="font-code text-ink">{hardDeleteTarget.ticketCode}</strong>:
              </label>
              <input
                type="text"
                autoFocus
                value={confirmTyped}
                onChange={(e) => setConfirmTyped(e.target.value)}
                placeholder={hardDeleteTarget.ticketCode}
                className="w-full min-h-[44px] md:min-h-0 md:h-9 px-3 border border-border rounded-[10px] font-code text-[13px] text-ink"
              />
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setHardDeleteTarget(null);
                  setConfirmTyped('');
                }}
                className="min-h-[44px] md:min-h-0 md:h-8 px-3 border border-border bg-surface hover:bg-hover rounded-[10px] text-[13px] text-ink cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={hardDeleting || confirmTyped.trim() !== hardDeleteTarget.ticketCode}
                onClick={() => void handleConfirmHardDelete()}
                className="min-h-[44px] md:min-h-0 md:h-8 px-3.5 bg-status-cancel hover:bg-status-cancel disabled:opacity-45 text-surface rounded-[10px] text-[13px] font-semibold cursor-pointer"
              >
                {hardDeleting ? 'Menghapus...' : 'Hapus Permanen'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
