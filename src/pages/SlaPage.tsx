import { useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { Download, RefreshCw, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button, GlowButton } from '../components/ui';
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
import {
  ActiveFilterChipsBar,
  ColumnDateSortPopover,
  ColumnSearchPopover,
  ColumnSelectDropdown,
  MobileFilterSheet,
  type ActiveFilterChip,
} from '../components/table/ColumnHeaderFilter';
import { WorkOrderMobileCard } from '../components/table/WorkOrderMobileCard';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';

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
  const [mobileFilterOpen, setMobileFilterOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);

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
        const hay = `${row.order.ticketCode} ${row.order.customerName} ${row.order.customerId} ${cName} ${row.order.area} ${row.order.fatCode} ${row.order.fdtCode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, evaluatedRows, search, statusFilter]);

  const slaStatusOptions = useMemo(
    () => [
      { value: 'terlambat', label: 'Terlambat' },
      { value: 'mendekati_batas', label: 'Mendekati batas (< 3 jam)' },
      { value: 'dalam_batas', label: 'Dalam batas' },
      { value: 'tepat_waktu', label: 'Tepat waktu' },
      { value: 'no_report', label: 'Data laporan tidak ada' },
    ],
    [],
  );

  const resetFilters = useCallback(() => {
    setDateFrom(today);
    setDateTo(today);
    setContractorFilter('');
    setStatusFilter('all');
    setSearch('');
    setPage(1);
  }, [today]);

  const filterChips = useMemo<ActiveFilterChip[]>(() => {
    const list: ActiveFilterChip[] = [];
    if (dateFrom !== today || dateTo !== today) {
      list.push({
        id: 'sla-date',
        label: 'Appointment',
        value: `${dateFrom || '…'} s.d. ${dateTo || '…'}`,
        onRemove: () => {
          setDateFrom(today);
          setDateTo(today);
          setPage(1);
        },
      });
    }
    if (contractorFilter) {
      list.push({
        id: 'sla-contractor',
        label: 'Kontraktor',
        value: contractorFilter,
        onRemove: () => {
          setContractorFilter('');
          setPage(1);
        },
      });
    }
    if (statusFilter !== 'all') {
      const label = slaStatusOptions.find((o) => o.value === statusFilter)?.label ?? statusFilter;
      list.push({
        id: 'sla-status',
        label: 'Status SLA',
        value: label,
        onRemove: () => {
          setStatusFilter('all');
          setPage(1);
        },
      });
    }
    if (search.trim()) {
      list.push({
        id: 'sla-search',
        label: 'Cari',
        value: search.trim(),
        onRemove: () => {
          setSearch('');
          setPage(1);
        },
      });
    }
    return list;
  }, [contractorFilter, dateFrom, dateTo, search, slaStatusOptions, statusFilter, today]);

  const mobileActiveFilterCount = useMemo(() => {
    let count = 0;
    if (dateFrom !== today || dateTo !== today) count += 1;
    if (contractorFilter) count += 1;
    if (statusFilter !== 'all') count += 1;
    return count;
  }, [contractorFilter, dateFrom, dateTo, statusFilter, today]);

  const startIdx = (page - 1) * pageSize;
  const pageRows = filteredRows.slice(startIdx, startIdx + pageSize);

  return (
    <div className="space-y-4">
      {/* Header info + actions */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-ink-secondary">
          Batas SLA dihitung dari pukul <span className="tabular-nums font-semibold text-ink">00.00 WIB</span> appointment_date +{' '}
          <span className="tabular-nums font-semibold text-ink">{slaHours} jam</span> (settings.sla_hours). Status cancelled tidak dihitung.
        </p>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadData()}
            className="min-h-[44px] md:min-h-0 md:h-8 px-3 border border-border bg-surface hover:bg-hover rounded-[10px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            disabled={evaluatedRows.length === 0}
            onClick={() => exportSlaExcel(recaps, filteredRows, slaHours)}
            className="min-h-[44px] md:min-h-0 md:h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-surface rounded-[10px] text-[12px] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="px-3.5 py-2 bg-status-cancel-bg border border-status-cancel/40 rounded-[12px] text-[13px] text-status-cancel">
          {error}
        </div>
      )}

      {/* Tabel Rekap SLA per Kontraktor (klik untuk menyaring tabel detail) */}
      <section className="wo-table-shell neu-mobile-seamless">
        <div className="px-4 py-2.5 border-b-[1.5px] border-[var(--neu-border)] flex items-center justify-between gap-2">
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
              className="text-[12px] font-semibold text-primary hover:underline cursor-pointer"
            >
              Tampilkan Semua Kontraktor
            </button>
          )}
        </div>
        <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
          {loading ? (
            <div className="neu-card py-6 text-center text-[13px] text-ink-secondary">
              Menghitung SLA per kontraktor...
            </div>
          ) : recaps.length === 0 ? (
            <div className="neu-card py-6 text-center text-[13px] text-ink-secondary px-4">
              Tidak ada WO non-cancelled pada rentang tanggal ini.
            </div>
          ) : (
            recaps.map((r) => {
              const active = contractorFilter === r.contractor;
              return (
                <article
                  key={r.contractor}
                  data-selected={active ? 'true' : undefined}
                  onClick={() => {
                    setContractorFilter(active ? '' : r.contractor);
                    setPage(1);
                  }}
                  className={`neu-card neu-card-interactive space-y-3 ${active ? 'neu-card-selected' : ''}`}
                >
                  <div className="neu-card-header">
                    <div className="text-[13.5px] font-bold text-ink truncate">{r.contractor}</div>
                    <span className="neu-inset-badge text-[11px] font-bold tabular-nums text-ink">
                      {r.compliancePct}% SLA
                    </span>
                  </div>
                  <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Dinilai</div>
                      <div className="mt-0.5 font-bold text-ink tabular-nums">{r.total}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Tepat Waktu</div>
                      <div className="mt-0.5 font-bold text-status-done tabular-nums">{r.tepatWaktu}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Terlambat</div>
                      <div className="mt-0.5 font-bold text-status-cancel tabular-nums">{r.terlambat}</div>
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <MobileCardDetails>
                      <MobileDetailRow label="Mendekati Batas" value={<span className="text-status-pending tabular-nums">{r.mendekatiBatas}</span>} />
                      <MobileDetailRow label="Dalam Batas" value={<span className="text-status-info tabular-nums">{r.dalamBatas}</span>} />
                    </MobileCardDetails>
                  </div>
                </article>
              );
            })
          )}
        </div>
        <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
          <table className="w-full text-left border-collapse">
            <thead className="wo-table-thead border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="wo-table-cell font-semibold whitespace-nowrap">Kontraktor</th>
                <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Dinilai</th>
                <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Tepat Waktu</th>
                <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Mendekati Batas</th>
                <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Dalam Batas</th>
                <th className="wo-table-cell font-semibold text-right whitespace-nowrap">Terlambat</th>
                <th className="wo-table-cell font-semibold text-right whitespace-nowrap">% Sesuai SLA</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[13px] text-ink-secondary">
                    Menghitung SLA per kontraktor...
                  </td>
                </tr>
              ) : recaps.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-[13px] text-ink-secondary">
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
                      className={`wo-table-row cursor-pointer ${active ? 'wo-table-row-selected' : ''}`}
                    >
                      <td className="wo-table-cell font-semibold text-ink whitespace-nowrap">
                        {r.contractor}
                      </td>
                      <td className="wo-table-cell text-right tabular-nums text-ink">
                        {r.total}
                      </td>
                      <td className="wo-table-cell text-right tabular-nums text-status-done font-semibold">
                        {r.tepatWaktu}
                      </td>
                      <td className="wo-table-cell text-right tabular-nums text-status-pending">
                        {r.mendekatiBatas}
                      </td>
                      <td className="wo-table-cell text-right tabular-nums text-status-info">
                        {r.dalamBatas}
                      </td>
                      <td className="wo-table-cell text-right tabular-nums text-status-cancel font-semibold">
                        {r.terlambat}
                      </td>
                      <td className="wo-table-cell text-right tabular-nums text-ink">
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
      <section className="wo-table-shell neu-mobile-seamless">
        <ActiveFilterChipsBar
          title="Detail Umur & Status SLA WO"
          chips={filterChips}
          onResetAll={resetFilters}
          mobileSearch={{
            value: search,
            placeholder: 'Cari nomor WO, pelanggan, Customer ID, FAT/FDT...',
            onChange: (next) => {
              setSearch(next);
              setPage(1);
            },
            activeFilterCount: mobileActiveFilterCount,
            onOpenSheet: () => setMobileFilterOpen(true),
          }}
        />

        {/* Desktop table with column-header filters */}
        <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
          <table className="w-full text-left border-collapse">
            <thead className="wo-table-thead border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="wo-table-cell">
                  <ColumnSearchPopover
                    label="WO"
                    value={search}
                    placeholder="Nomor WO / Customer ID..."
                    helperText="Mencari nomor WO, pelanggan, Customer ID, FAT/FDT."
                    submitOnType
                    onApply={(val) => {
                      setSearch(val);
                      setPage(1);
                    }}
                  />
                </th>
                <th className="wo-table-cell">
                  <ColumnSearchPopover
                    label="Pelanggan"
                    value={search}
                    placeholder="Nama pelanggan / Customer ID..."
                    helperText="Mencari nomor WO, pelanggan, Customer ID, FAT/FDT."
                    submitOnType
                    onApply={(val) => {
                      setSearch(val);
                      setPage(1);
                    }}
                  />
                </th>
                <th className="wo-table-cell">
                  <ColumnSelectDropdown
                    label="Kontraktor / Area"
                    value={contractorFilter}
                    allLabel="Semua Kontraktor"
                    options={contractorOptions.map((c) => ({ value: c, label: c }))}
                    onChange={(val) => {
                      setContractorFilter(val);
                      setPage(1);
                    }}
                  />
                </th>
                <th className="wo-table-cell">
                  <ColumnDateSortPopover
                    label="Appointment"
                    dateFrom={dateFrom}
                    dateTo={dateTo}
                    onDateFromChange={(val) => {
                      setDateFrom(val);
                      setPage(1);
                    }}
                    onDateToChange={(val) => {
                      setDateTo(val);
                      setPage(1);
                    }}
                    align="left"
                  />
                </th>
                <th className="wo-table-cell font-semibold whitespace-nowrap">Batas SLA</th>
                <th className="wo-table-cell font-semibold whitespace-nowrap">Umur / Selisih</th>
                <th className="wo-table-cell">
                  <ColumnSelectDropdown
                    label="Status SLA"
                    value={statusFilter}
                    allLabel="Semua Status SLA"
                    allValue="all"
                    options={slaStatusOptions}
                    onChange={(val) => {
                      setStatusFilter(val as 'all' | SlaStatus);
                      setPage(1);
                    }}
                    align="right"
                  />
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[13px] text-ink-secondary">
                    Memuat detail SLA Work Order...
                  </td>
                </tr>
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-[13px] text-ink-secondary">
                    Tidak ada Work Order sesuai filter SLA ini.
                  </td>
                </tr>
              ) : (
                pageRows.map((row) => {
                  const isSelected = selectedRow?.order.id === row.order.id;
                  return (
                    <tr
                      key={row.order.id}
                      onClick={() => setSelectedRow(row)}
                      className={`wo-table-row cursor-pointer ${isSelected ? 'wo-table-row-selected' : ''}`}
                    >
                      <td className="wo-table-cell font-code font-medium text-primary whitespace-nowrap">
                        {row.order.ticketCode}
                      </td>
                      <td className="wo-table-cell whitespace-nowrap">
                        <p className="text-[13px] font-medium text-ink leading-tight">
                          {row.order.customerName || '—'}
                        </p>
                        <p className="font-code text-[11px] text-ink-muted tabular-nums leading-tight mt-0.5">
                          {row.order.customerId || '—'}
                        </p>
                      </td>
                      <td className="wo-table-cell text-ink-secondary whitespace-nowrap">
                        {row.order.contractor || '—'} · {row.order.area || '—'}
                      </td>
                      <td className="wo-table-cell tabular-nums text-ink whitespace-nowrap">
                        {formatDateWIB(row.appointmentIso)}
                      </td>
                      <td className="wo-table-cell tabular-nums text-ink-secondary whitespace-nowrap">
                        {formatDateTimeWIB(row.deadlineAtIso)}
                      </td>
                      <td className="wo-table-cell tabular-nums whitespace-nowrap">
                        <span
                          className={
                            row.slaStatus === 'terlambat'
                              ? 'text-status-cancel font-semibold'
                              : row.slaStatus === 'mendekati_batas'
                                ? 'text-status-pending font-semibold'
                                : row.slaStatus === 'tepat_waktu'
                                  ? 'text-status-done'
                                  : 'text-ink'
                          }
                        >
                          {row.ageText}
                        </span>
                        <span className="text-ink-secondary text-[12px]"> · {row.durationText}</span>
                      </td>
                      <td className="wo-table-cell whitespace-nowrap">
                        <StatusText status={row.slaLabel} />
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Mobile expandable cards */}
        <div className={`${TABLE_MOBILE_BLOCK} py-3 px-0.5 neu-card-list`}>
          {loading ? (
            <div className="py-8 text-center text-[13px] text-ink-secondary">
              Memuat detail SLA Work Order...
            </div>
          ) : pageRows.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-ink-secondary">
              Tidak ada Work Order sesuai filter SLA ini.
            </div>
          ) : (
            pageRows.map((row) => (
              <WorkOrderMobileCard
                key={row.order.id}
                ticketCode={row.order.ticketCode}
                status={row.slaLabel}
                customerName={row.order.customerName}
                customerId={row.order.customerId}
                slotTime={row.order.slotTime}
                area={row.order.area}
                selected={selectedRow?.order.id === row.order.id}
                expanded={expandedId === row.order.id}
                onToggleExpand={() =>
                  setExpandedId((prev) => (prev === row.order.id ? null : row.order.id))
                }
                address={row.order.address}
                fdtCode={row.order.fdtCode}
                fatCode={row.order.fatCode}
                category={row.order.serviceType}
                contractor={row.order.contractor}
                installer={row.order.installer}
                phone={row.order.phone1}
                primaryAction={{
                  label: `Rincian SLA ${row.order.ticketCode || row.order.id}`,
                  ariaLabel: `Buka Rincian SLA ${row.order.ticketCode || row.order.id}`,
                  title: 'Rincian SLA',
                  onClick: () => setSelectedRow(row),
                }}
                extraDetailFields={[
                  {
                    label: 'Appointment',
                    value: formatDateWIB(row.appointmentIso),
                    mono: true,
                  },
                  {
                    label: 'Batas SLA',
                    value: formatDateTimeWIB(row.deadlineAtIso),
                    mono: true,
                  },
                  {
                    label: 'Umur / Selisih',
                    value: `${row.ageText} · ${row.durationText}`,
                    mono: true,
                  },
                ]}
              />
            ))
          )}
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

      <MobileFilterSheet
        open={mobileFilterOpen}
        title="Filter SLA"
        onClose={() => setMobileFilterOpen(false)}
        onReset={resetFilters}
      >
        <div className="space-y-1.5">
          <label className="block text-[12px] font-semibold text-ink-secondary">
            Dari Tanggal Appointment (WIB)
          </label>
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDateFrom(e.target.value);
              setPage(1);
            }}
            className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-[12px] font-semibold text-ink-secondary">
            Sampai Tanggal Appointment (WIB)
          </label>
          <input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDateTo(e.target.value);
              setPage(1);
            }}
            className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink tabular-nums"
          />
        </div>
        <div className="space-y-1.5">
          <label className="block text-[12px] font-semibold text-ink-secondary">
            Kontraktor
          </label>
          <select
            value={contractorFilter}
            onChange={(e) => {
              setContractorFilter(e.target.value);
              setPage(1);
            }}
            className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
          >
            <option value="">Semua Kontraktor</option>
            {contractorOptions.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div className="space-y-1.5">
          <label className="block text-[12px] font-semibold text-ink-secondary">
            Status SLA
          </label>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | SlaStatus);
              setPage(1);
            }}
            className="w-full min-h-[44px] px-3 rounded-[10px] border border-border bg-surface text-[13px] text-ink"
          >
            <option value="all">Semua Status SLA</option>
            {slaStatusOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </MobileFilterSheet>

      {/* Panel Samping Rincian Perhitungan SLA */}
      {selectedRow && (
        <div className="fixed inset-0 z-drawer flex justify-end">
          <div className="fixed inset-0 bg-ink/35" onClick={() => setSelectedRow(null)} aria-hidden="true" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Rincian SLA ${selectedRow.order.ticketCode}`}
            className="relative z-10 w-full max-w-[460px] h-full bg-white border-l border-border flex flex-col"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <h3 className="font-display text-[15px] font-semibold text-ink truncate">
                Rincian SLA
              </h3>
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
              <section className="border border-border rounded-[12px] bg-surface p-4 space-y-3">
                <div className="space-y-1.5 min-w-0">
                  <div>
                    <StatusText status={selectedRow.slaLabel} size="default" />
                  </div>
                  <p className="font-code text-[20px] sm:text-[22px] font-bold text-primary tracking-tight tabular-nums break-all leading-tight">
                    {selectedRow.order.ticketCode}
                  </p>
                  {(selectedRow.order.contractor || selectedRow.order.area) && (
                    <p className="text-[12.5px] font-medium text-ink-secondary">
                      {[selectedRow.order.contractor, selectedRow.order.area].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <dl className="divide-y divide-border border-t border-border pt-1 text-[13px]">
                {[
                  { label: 'Pelanggan', value: selectedRow.order.customerName || '—' },
                  { label: 'Customer ID', value: selectedRow.order.customerId || '—', mono: true },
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
              </section>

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
