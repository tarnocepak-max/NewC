import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Search, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateTimeWIB, formatDateWIB, getTodayIsoWIB } from '../lib/date';
import { DEFAULT_SLA_HOURS_FALLBACK, fetchAppSettings, isWoCompleted } from '../lib/leaderOps';
import {
  buildSlaContractorRecaps,
  evaluateWoSla,
  exportSlaExcel,
  fetchDoneReportsTimestampMap,
  fetchWorkOrdersPaginatedAll,
  type SlaStatus,
  type SlaWoRow,
} from '../lib/reportsAndSla';
import { PaginationBar } from '../components/PaginationBar';
import { StatusText } from '../components/StatusText';

export function SlaPage() {
  const { user, isConfigured, isPreviewMode } = useAuth();
  const today = useMemo(() => getTodayIsoWIB(), []);

  const [dateFrom, setDateFrom] = useState(today);
  const [dateTo, setDateTo] = useState(today);
  const [contractorFilter, setContractorFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SlaStatus>('all');
  const [search, setSearch] = useState('');

  const [slaHours, setSlaHours] = useState(DEFAULT_SLA_HOURS_FALLBACK);
  const [evaluatedRows, setEvaluatedRows] = useState<SlaWoRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [selectedRow, setSelectedRow] = useState<SlaWoRow | null>(null);

  const loadData = useCallback(async () => {
    if (!user) return;
    if (!isConfigured || isPreviewMode) {
      setLoading(false);
      setError(
        !isConfigured
          ? 'Supabase belum dikonfigurasi.'
          : 'Mode pratinjau tidak terhubung ke database Supabase.',
      );
      return;
    }

    setLoading(true);
    setError(null);

    const [settingsRes, wosRes] = await Promise.all([
      fetchAppSettings(),
      fetchWorkOrdersPaginatedAll({
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        user,
      }),
    ]);

    const hours =
      Number.isFinite(settingsRes.settings.slaHours) && settingsRes.settings.slaHours > 0
        ? settingsRes.settings.slaHours
        : DEFAULT_SLA_HOURS_FALLBACK;
    setSlaHours(hours);

    const approvedIds = wosRes.rows.filter((w) => isWoCompleted(w.status)).map((w) => w.id);
    const reportsRes = await fetchDoneReportsTimestampMap(approvedIds);

    const nowMs = Date.now();
    const slaRows: SlaWoRow[] = [];
    for (const wo of wosRes.rows) {
      const doneAt = reportsRes.map.get(wo.id) ?? null;
      const evaluated = evaluateWoSla({
        order: wo,
        slaHours: hours,
        doneReportCreatedAt: doneAt,
        nowMs,
      });
      if (evaluated) slaRows.push(evaluated);
    }

    // Urutkan terlambat di atas berdasarkan selisih terbesar
    const rank: Record<SlaStatus, number> = {
      terlambat: 0,
      mendekati_batas: 1,
      dalam_batas: 2,
      no_report: 3,
      tepat_waktu: 4,
    };
    slaRows.sort((a, b) => rank[a.slaStatus] - rank[b.slaStatus] || b.diffMs - a.diffMs);

    setEvaluatedRows(slaRows);
    const firstErr = wosRes.error || reportsRes.error || null;
    if (firstErr) setError(firstErr);
    setLoading(false);
  }, [dateFrom, dateTo, isConfigured, isPreviewMode, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  useEffect(() => {
    if (!selectedRow) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedRow(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedRow]);

  const contractorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const r of evaluatedRows) {
      if (r.order.contractor.trim()) set.add(r.order.contractor.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [evaluatedRows]);

  const recaps = useMemo(() => buildSlaContractorRecaps(evaluatedRows), [evaluatedRows]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return evaluatedRows.filter((row) => {
      const cName = row.order.contractor.trim() || 'Tanpa Kontraktor';
      if (contractorFilter && cName !== contractorFilter) return false;
      if (statusFilter !== 'all' && row.slaStatus !== statusFilter) return false;
      if (q) {
        const hay = `${row.order.ticketCode} ${row.order.customerName} ${cName} ${row.order.area} ${row.order.fatCode} ${row.order.fdtCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, evaluatedRows, search, statusFilter]);

  const startIdx = (page - 1) * pageSize;
  const pageRows = filteredRows.slice(startIdx, startIdx + pageSize);

  return (
    <div className="space-y-4">
      {/* Header & Filter satu baris */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-ink-secondary">
          Batas SLA dihitung dari pukul <span className="tabular-nums font-bold text-ink">00.00 WIB</span> appointment_date +{' '}
          <span className="tabular-nums font-bold text-ink">{slaHours} jam</span> (settings.sla_hours). Status cancelled tidak dihitung.
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadData()}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            disabled={evaluatedRows.length === 0}
            onClick={() => exportSlaExcel(recaps, filteredRows, slaHours)}
            className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-white rounded-[6px] text-[12px] font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      <div className="bg-white border border-border rounded-[6px] p-2.5 flex flex-wrap items-center gap-2">
        <input
          type="date"
          aria-label="Dari tanggal appointment"
          value={dateFrom}
          onChange={(e) => {
            setDateFrom(e.target.value);
            setPage(1);
          }}
          className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
        />
        <span className="text-[12px] text-ink-secondary">s.d.</span>
        <input
          type="date"
          aria-label="Sampai tanggal appointment"
          value={dateTo}
          onChange={(e) => {
            setDateTo(e.target.value);
            setPage(1);
          }}
          className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
        />
        <select
          aria-label="Filter kontraktor"
          value={contractorFilter}
          onChange={(e) => {
            setContractorFilter(e.target.value);
            setPage(1);
          }}
          className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
        >
          <option value="">Semua Kontraktor</option>
          {contractorOptions.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <select
          aria-label="Filter status SLA"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'all' | SlaStatus);
            setPage(1);
          }}
          className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
        >
          <option value="all">Semua Status SLA</option>
          <option value="terlambat">Terlambat</option>
          <option value="mendekati_batas">Mendekati batas (&lt; 3 jam)</option>
          <option value="dalam_batas">Dalam batas</option>
          <option value="tepat_waktu">Tepat waktu</option>
          <option value="no_report">Data laporan tidak ada</option>
        </select>
        <div className="relative flex-1 min-w-[160px]">
          <Search className="w-3.5 h-3.5 text-ink-secondary absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" strokeWidth={1.75} />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nomor WO, pelanggan, FAT/FDT..."
            className="w-full h-8 pl-8 pr-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-secondary/70"
          />
        </div>
      </div>

      {error && (
        <div className="px-3.5 py-2 bg-status-cancel-bg border border-status-cancel/40 rounded-[6px] text-[13px] text-status-cancel">
          {error}
        </div>
      )}

      {/* Tabel Rekap SLA per Kontraktor (klik untuk menyaring tabel detail) */}
      <section className="bg-white border border-border rounded-[6px] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
          <h2 className="font-display text-[14px] font-semibold text-ink">
            Rekap SLA per Kontraktor
          </h2>
          {contractorFilter && (
            <button
              type="button"
              onClick={() => {
                setContractorFilter('');
                setPage(1);
              }}
              className="text-[12px] font-bold text-primary hover:underline cursor-pointer"
            >
              Tampilkan Semua Kontraktor
            </button>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-background border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="py-2.5 px-4 font-bold">Kontraktor</th>
                <th className="py-2.5 px-3 font-bold text-right">Dinilai</th>
                <th className="py-2.5 px-3 font-bold text-right">Tepat Waktu</th>
                <th className="py-2.5 px-3 font-bold text-right">Mendekati Batas</th>
                <th className="py-2.5 px-3 font-bold text-right">Dalam Batas</th>
                <th className="py-2.5 px-3 font-bold text-right">Terlambat</th>
                <th className="py-2.5 px-4 font-bold text-right">% Sesuai SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-ink-secondary">
                    Menghitung SLA per kontraktor...
                  </td>
                </tr>
              ) : recaps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-ink-secondary">
                    Tidak ada WO non-cancelled pada rentang tanggal ini.
                  </td>
                </tr>
              ) : (
                recaps.map((r) => {
                  const active = contractorFilter === r.contractor;
                  return (
                    <tr
                      key={r.contractor}
                      onClick={() => {
                        setContractorFilter(active ? '' : r.contractor);
                        setPage(1);
                      }}
                      className={`cursor-pointer ${active ? 'bg-selected' : 'hover:bg-hover'}`}
                    >
                      <td className="py-2.5 px-4 font-bold text-ink whitespace-nowrap">
                        {r.contractor}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink">
                        {r.total}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-status-done font-bold">
                        {r.tepatWaktu}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-status-pending">
                        {r.mendekatiBatas}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-status-info">
                        {r.dalamBatas}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-status-cancel font-bold">
                        {r.terlambat}
                      </td>
                      <td className="py-2.5 px-4 text-right tabular-nums text-ink">
                        {r.compliancePct}%
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Tabel Detail WO SLA */}
      <section className="bg-white border border-border rounded-[6px] overflow-hidden">
        <div className="px-4 py-2.5 border-b border-border flex items-center justify-between gap-2">
          <h2 className="font-display text-[14px] font-semibold text-ink">
            Detail Umur &amp; Status SLA WO
          </h2>
          {contractorFilter && (
            <span className="text-[12px] text-ink-secondary">{contractorFilter}</span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-background border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="py-2.5 px-4 font-bold">WO</th>
                <th className="py-2.5 px-3 font-bold">Pelanggan</th>
                <th className="py-2.5 px-3 font-bold">Kontraktor / Area</th>
                <th className="py-2.5 px-3 font-bold">Appointment</th>
                <th className="py-2.5 px-3 font-bold">Batas SLA</th>
                <th className="py-2.5 px-3 font-bold">Umur / Selisih</th>
                <th className="py-2.5 px-4 font-bold">Status SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-ink-secondary">
                    Memuat detail SLA Work Order...
                  </td>
                </tr>
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-ink-secondary">
                    Tidak ada Work Order sesuai filter SLA ini.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => (
                  <tr
                    key={row.order.id}
                    onClick={() => setSelectedRow(row)}
                    className="hover:bg-hover cursor-pointer"
                  >
                    <td className="py-2.5 px-4 font-code font-medium text-primary whitespace-nowrap">
                      {row.order.ticketCode}
                    </td>
                    <td className="py-2.5 px-3 text-ink whitespace-nowrap">
                      {row.order.customerName || '—'}
                    </td>
                    <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                      {row.order.contractor || '—'} · {row.order.area || '—'}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-ink whitespace-nowrap">
                      {formatDateWIB(row.appointmentIso)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums text-ink-secondary whitespace-nowrap">
                      {formatDateTimeWIB(row.deadlineAtIso)}
                    </td>
                    <td className="py-2.5 px-3 tabular-nums whitespace-nowrap">
                      <span
                        className={
                          row.slaStatus === 'terlambat'
                            ? 'text-status-cancel font-bold'
                            : row.slaStatus === 'mendekati_batas'
                              ? 'text-status-pending font-bold'
                              : row.slaStatus === 'tepat_waktu'
                                ? 'text-status-done'
                                : 'text-ink'
                        }
                      >
                        {row.ageText}
                      </span>
                      <span className="text-ink-secondary text-[12px]"> · {row.durationText}</span>
                    </td>
                    <td className="py-2.5 px-4 whitespace-nowrap">
                      <StatusText status={row.slaLabel} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <PaginationBar
          page={page}
          pageSize={pageSize}
          total={filteredRows.length}
          loading={loading}
          onPageChange={setPage}
          onPageSizeChange={(s) => {
            setPageSize(s);
            setPage(1);
          }}
        />
      </section>

      {/* Panel Samping Rincian Perhitungan SLA */}
      {selectedRow && (
        <div className="fixed inset-0 z-40 flex justify-end">
          <div className="fixed inset-0 bg-ink/35" onClick={() => setSelectedRow(null)} aria-hidden="true" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Rincian SLA ${selectedRow.order.ticketCode}`}
            className="relative z-10 w-full max-w-[460px] h-full bg-white border-l border-border flex flex-col"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <h3 className="font-code text-[14px] font-semibold text-primary truncate">
                  {selectedRow.order.ticketCode}
                </h3>
                <StatusText status={selectedRow.slaLabel} />
              </div>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                aria-label="Tutup panel SLA"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <dl className="divide-y divide-border border border-border rounded-[6px] text-[13px]">
                {[
                  { label: 'Pelanggan', value: selectedRow.order.customerName || '—' },
                  { label: 'Kontraktor / Area', value: `${selectedRow.order.contractor || '—'} · ${selectedRow.order.area || '—'}` },
                  { label: 'Status WO', value: selectedRow.order.status },
                  { label: 'Mulai Hitung SLA', value: `${formatDateWIB(selectedRow.appointmentIso)} 00:00 WIB`, mono: true },
                  { label: 'Target SLA', value: `${slaHours} jam`, mono: true },
                  { label: 'Batas SLA', value: formatDateTimeWIB(selectedRow.deadlineAtIso), mono: true },
                  {
                    label: 'Laporan Done',
                    value: selectedRow.doneReportAtIso
                      ? formatDateTimeWIB(selectedRow.doneReportAtIso)
                      : selectedRow.isApproved
                        ? 'Tidak ada baris result=done di reports'
                        : 'Belum selesai',
                    mono: Boolean(selectedRow.doneReportAtIso),
                  },
                  { label: 'Umur WO', value: selectedRow.ageText, mono: true },
                  { label: 'Selisih', value: selectedRow.durationText, mono: true },
                ].map((f) => (
                  <div key={f.label} className="px-3 py-2 flex gap-3">
                    <dt className="w-32 shrink-0 text-ink-secondary">{f.label}</dt>
                    <dd className={`text-ink min-w-0 break-words ${f.mono ? 'tabular-nums' : ''}`}>
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>

              <p className="text-[12px] text-ink-secondary leading-relaxed">
                Untuk WO done yang sudah approved, evaluasi SLA menggunakan waktu pengiriman laporan done (reports.created_at). Waktu verifikasi oleh dispatch tidak dihitung sebagai umur WO.
              </p>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
