import { useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { Download, ExternalLink, ImageOff, RefreshCw, Search, X } from 'lucide-react';
import { StatusText } from '../components/StatusText';
import { EvidenceLeafletMap } from '../components/EvidenceLeafletMap';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { KpiLiftBox } from '../components/kpi/KpiLiftBox';
import { formatDateTimeWIB } from '../lib/date';
import { formatAccuracy, formatCoords } from '../lib/geo';
import {
  QC_CHECKLIST_ITEMS,
  exportDispatchReportToExcel,
  extractEvidenceGeoPoints,
  fetchDispatchReportRows,
  fetchWoEvidenceWithUrls,
  getDefaultDispatchReportFilter,
  getEvidenceSlotDisplayLabel,
} from '../lib/verificationOps';
import type {
  DispatchReportFilter,
  DispatchReportRow,
  EvidenceRecord,
  VerificationDecision,
} from '../types/app';

export function DispatchReportPage() {
  const [filter, setFilter] = useState<DispatchReportFilter>(() => getDefaultDispatchReportFilter());
  const [rawRows, setRawRows] = useState<DispatchReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [dataState, setDataState] = useState<'ready' | 'unconfigured' | 'table_missing' | 'error'>('ready');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [selectedRow, setSelectedRow] = useState<DispatchReportRow | null>(null);
  const [loadingPhotos, setLoadingPhotos] = useState(false);
  const [detailEvidence, setDetailEvidence] = useState<EvidenceRecord[]>([]);
  const [detailUrls, setDetailUrls] = useState<Record<string, string | null>>({});
  const [brokenIds, setBrokenIds] = useState<Set<string>>(() => new Set());
  const [lightbox, setLightbox] = useState<{ url: string; title: string; subtitle: string } | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    const res = await fetchDispatchReportRows({
      dateFrom: filter.dateFrom,
      dateTo: filter.dateTo,
    });
    setRawRows(res.rows);
    setDataState(res.state);
    setErrorMessage(res.message);
    setLoading(false);
  }, [filter.dateFrom, filter.dateTo]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  useEffect(() => {
    if (!selectedRow) return;
    let active = true;
    setLoadingPhotos(true);
    setDetailEvidence([]);
    setDetailUrls({});
    setBrokenIds(new Set());
    void fetchWoEvidenceWithUrls(selectedRow.woId).then((res) => {
      if (!active) return;
      setDetailEvidence(res.evidence);
      setDetailUrls(res.signedUrlMap);
      setLoadingPhotos(false);
    });
    return () => {
      active = false;
    };
  }, [selectedRow]);

  useEffect(() => {
    if (!selectedRow && !lightbox) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (lightbox) setLightbox(null);
        else setSelectedRow(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedRow, lightbox]);

  const filterOptions = useMemo(() => {
    const contractors = new Set<string>();
    const areas = new Set<string>();
    const installers = new Set<string>();
    const dispatchers = new Set<string>();

    for (const r of rawRows) {
      if (r.contractor && r.contractor !== '—') contractors.add(r.contractor);
      if (r.area && r.area !== '—') areas.add(r.area);
      if (r.installer && r.installer !== '—') installers.add(r.installer);
      if (r.dispatchName && r.dispatchName !== '—') dispatchers.add(r.dispatchName);
    }

    const sortFn = (a: string, b: string) => a.localeCompare(b, 'id');
    return {
      contractors: Array.from(contractors).sort(sortFn),
      areas: Array.from(areas).sort(sortFn),
      installers: Array.from(installers).sort(sortFn),
      dispatchers: Array.from(dispatchers).sort(sortFn),
    };
  }, [rawRows]);

  const filteredRows = useMemo(() => {
    const q = filter.search.trim().toLowerCase();
    return rawRows.filter((row) => {
      if (filter.contractor && row.contractor !== filter.contractor) return false;
      if (filter.area && row.area !== filter.area) return false;
      if (filter.installer && row.installer !== filter.installer) return false;
      if (filter.dispatch && row.dispatchName !== filter.dispatch) return false;
      if (filter.decision !== 'all' && row.decision !== filter.decision) return false;
      if (q) {
        const hay = `${row.woNumber} ${row.customerName} ${row.contractor} ${row.area} ${row.installer} ${row.dispatchName} ${row.note} ${row.reportResult}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [rawRows, filter]);

  const metrics = useMemo(() => {
    let approveCount = 0;
    let revisionCount = 0;
    const uniqueWos = new Set<string>();
    for (const row of filteredRows) {
      if (row.decision === 'approve') approveCount += 1;
      else revisionCount += 1;
      if (row.woId) uniqueWos.add(row.woId);
    }
    return {
      total: filteredRows.length,
      approve: approveCount,
      revision: revisionCount,
      uniqueWo: uniqueWos.size,
    };
  }, [filteredRows]);

  const geoPoints = useMemo(
    () => extractEvidenceGeoPoints(detailEvidence, detailUrls),
    [detailEvidence, detailUrls],
  );

  const handleResetFilters = () => {
    setFilter(getDefaultDispatchReportFilter());
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <section className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Laporan Dispatch</h2>
          <p className="text-[12px] text-ink-muted">
            Riwayat verifikasi permanen (verifications, reports, dan work orders). Setiap revisi tercatat sebagai baris baru.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => void loadReport()}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            disabled={filteredRows.length === 0}
            onClick={() => exportDispatchReportToExcel(filteredRows)}
            className="h-8 px-3 border border-border bg-white hover:bg-hover disabled:opacity-50 disabled:cursor-not-allowed text-ink rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>
        </div>
      </section>

      {/* Ringkasan Angka */}
      <section className="kpi-lift-strip grid grid-cols-2 sm:grid-cols-4 border border-border bg-white rounded-[6px] divide-y sm:divide-y-0 sm:divide-x divide-border">
        {[
          { label: 'Total Verifikasi', value: metrics.total, tone: 'text-ink' },
          { label: 'Approve', value: metrics.approve, tone: 'text-status-done' },
          { label: 'Revisi', value: metrics.revision, tone: 'text-status-cancel' },
          { label: 'WO Unik', value: metrics.uniqueWo, tone: 'text-primary' },
        ].map((item, idx) => {
          const cornerClass =
            idx === 0
              ? 'rounded-tl-[5px] sm:rounded-l-[5px]'
              : idx === 1
                ? 'rounded-tr-[5px] sm:rounded-tr-none'
                : idx === 2
                  ? 'rounded-bl-[5px] sm:rounded-bl-none'
                  : 'rounded-br-[5px] sm:rounded-r-[5px]';
          return (
            <KpiLiftBox
              key={item.label}
              tone="surface"
              stripCell
              className={`bg-white px-4 py-3 ${cornerClass}`}
            >
              <p className="text-[11px] text-ink-muted">{item.label}</p>
              <p className={`text-[20px] font-semibold tabular-nums mt-0.5 ${item.tone}`}>
                {item.value}
              </p>
            </KpiLiftBox>
          );
        })}
      </section>

      {/* Toolbar Filter */}
      <section className="border border-border bg-white rounded-[6px] p-3 space-y-2.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div>
            <label htmlFor="dr-date-from" className="block text-[11px] text-ink-muted mb-1">
              Dari Tanggal (WIB)
            </label>
            <input
              id="dr-date-from"
              type="date"
              value={filter.dateFrom}
              onChange={(e) => setFilter((prev) => ({ ...prev, dateFrom: e.target.value }))}
              className="w-full h-8 px-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink"
            />
          </div>
          <div>
            <label htmlFor="dr-date-to" className="block text-[11px] text-ink-muted mb-1">
              Sampai Tanggal (WIB)
            </label>
            <input
              id="dr-date-to"
              type="date"
              value={filter.dateTo}
              onChange={(e) => setFilter((prev) => ({ ...prev, dateTo: e.target.value }))}
              className="w-full h-8 px-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink"
            />
          </div>
          <div>
            <label htmlFor="dr-decision" className="block text-[11px] text-ink-muted mb-1">
              Keputusan
            </label>
            <select
              id="dr-decision"
              value={filter.decision}
              onChange={(e) =>
                setFilter((prev) => ({
                  ...prev,
                  decision: e.target.value as 'all' | VerificationDecision,
                }))
              }
              className="w-full h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink"
            >
              <option value="all">Semua Keputusan</option>
              <option value="approve">Approve</option>
              <option value="revision">Revision</option>
            </select>
          </div>
          <div>
            <label htmlFor="dr-search" className="block text-[11px] text-ink-muted mb-1">
              Cari Cepat
            </label>
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                strokeWidth={1.75}
              />
              <input
                id="dr-search"
                type="text"
                value={filter.search}
                onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))}
                placeholder="WO, pelanggan, catatan..."
                className="w-full h-8 pl-8 pr-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 items-end">
          <select
            aria-label="Filter kontraktor"
            value={filter.contractor}
            onChange={(e) => setFilter((prev) => ({ ...prev, contractor: e.target.value }))}
            className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink-secondary"
          >
            <option value="">Semua Kontraktor</option>
            {filterOptions.contractors.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            aria-label="Filter area"
            value={filter.area}
            onChange={(e) => setFilter((prev) => ({ ...prev, area: e.target.value }))}
            className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink-secondary"
          >
            <option value="">Semua Area</option>
            {filterOptions.areas.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select
            aria-label="Filter installer"
            value={filter.installer}
            onChange={(e) => setFilter((prev) => ({ ...prev, installer: e.target.value }))}
            className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink-secondary"
          >
            <option value="">Semua Installer</option>
            {filterOptions.installers.map((i) => (
              <option key={i} value={i}>{i}</option>
            ))}
          </select>
          <select
            aria-label="Filter dispatch"
            value={filter.dispatch}
            onChange={(e) => setFilter((prev) => ({ ...prev, dispatch: e.target.value }))}
            className="h-8 px-2 text-[12px] bg-white border border-border rounded-[6px] text-ink-secondary"
          >
            <option value="">Semua Dispatch</option>
            {filterOptions.dispatchers.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleResetFilters}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
          >
            Reset ke Hari Ini
          </button>
        </div>
      </section>

      {/* Tabel Laporan Dispatch */}
      <section className="neu-table-panel neu-table-raised neu-mobile-seamless">
        {loading ? (
          <div className="p-4 space-y-2">
            {[1, 2, 3, 4, 5].map((n) => (
              <div key={n} className="h-9 rounded-[6px] skeleton-shimmer" />
            ))}
          </div>
        ) : dataState !== 'ready' ? (
          <div className="p-8 text-center text-[13px] text-ink-secondary">
            <p className="font-semibold text-ink mb-1">
              {dataState === 'table_missing' ? 'Tabel verifications belum tersedia' : 'Tidak dapat memuat laporan'}
            </p>
            <p>{errorMessage}</p>
          </div>
        ) : filteredRows.length === 0 ? (
          <div className="p-10 text-center text-[13px] text-ink-muted">
            Tidak ada catatan verifikasi pada rentang tanggal dan filter ini.
          </div>
        ) : (
          <>
            <div className={`${TABLE_MOBILE_BLOCK} py-1 neu-card-list`}>
              {filteredRows.map((row) => (
                <article
                  key={row.verificationId}
                  onClick={() => setSelectedRow(row)}
                  className="neu-card neu-card-interactive space-y-3"
                >
                  <div className="neu-card-header">
                    <div className="min-w-0">
                      <div className="font-code text-[13.5px] font-bold text-primary dark:text-[#C4B5FD] tabular-nums truncate">
                        {row.woNumber}
                      </div>
                      <div className="text-[13px] font-semibold text-ink truncate">
                        {row.customerName}
                      </div>
                    </div>
                    <div className="neu-inset-badge">
                      <StatusText status={row.decision === 'approve' ? 'approve' : 'revision'} />
                    </div>
                  </div>
                  <div className="neu-summary-box neu-summary-box-grid-2 text-[12px]">
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] text-ink-muted truncate">Waktu</div>
                      <div className="mt-0.5 font-semibold text-ink tabular-nums truncate">{formatDateTimeWIB(row.verifiedAt)}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] text-ink-muted truncate">Hasil</div>
                      <div className="mt-0.5 font-semibold text-ink truncate">{row.reportResult}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] text-ink-muted truncate">Installer</div>
                      <div className="mt-0.5 font-semibold text-ink truncate">{row.installer}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] text-ink-muted truncate">Dispatch</div>
                      <div className="mt-0.5 font-semibold text-ink truncate">{row.dispatchName}</div>
                    </div>
                  </div>
                  <div onClick={(e) => e.stopPropagation()}>
                    <MobileCardDetails>
                      <MobileDetailRow label="Kontraktor" value={row.contractor} />
                      <MobileDetailRow label="Area" value={row.area} />
                      <MobileDetailRow label="Catatan" value={row.note || '—'} />
                    </MobileCardDetails>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedRow(row);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-[8px] border border-border bg-secondary/60 hover:bg-hover text-[12px] font-semibold text-ink cursor-pointer"
                  >
                    Lihat Detail & Foto Bukti
                  </button>
                </article>
              ))}
            </div>
            <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
              <table className="w-full text-left border-collapse text-[12px]">
                <thead>
                  <tr className="bg-secondary border-b border-border text-ink-secondary">
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Waktu Verifikasi</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Nomor WO</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Pelanggan</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Kontraktor</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Area</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Installer</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Hasil Laporan</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Keputusan</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Catatan</th>
                    <th className="px-3 py-2 font-semibold whitespace-nowrap">Nama Dispatch</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {filteredRows.map((row) => (
                    <tr
                      key={row.verificationId}
                      onClick={() => setSelectedRow(row)}
                      className="hover:bg-hover cursor-pointer"
                    >
                      <td className="px-3 py-2.5 whitespace-nowrap tabular-nums text-ink-secondary">
                        {formatDateTimeWIB(row.verifiedAt)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap font-semibold text-primary tabular-nums">
                        {row.woNumber}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink">
                        {row.customerName}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink-secondary">
                        {row.contractor}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink-secondary">
                        {row.area}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink-secondary">
                        {row.installer}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink-secondary">
                        {row.reportResult}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <StatusText status={row.decision === 'approve' ? 'approve' : 'revision'} />
                      </td>
                      <td className="px-3 py-2.5 max-w-[240px] truncate text-ink-secondary" title={row.note}>
                        {row.note || '—'}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-ink">
                        {row.dispatchName}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Drawer Detail & Foto Bukti */}
      {selectedRow && (
        <div className="fixed inset-0 z-drawer flex justify-end">
          <div className="fixed inset-0 bg-black/25" onClick={() => setSelectedRow(null)} aria-hidden="true" />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label={`Detail verifikasi ${selectedRow.woNumber}`}
            className="relative z-10 w-full max-w-[600px] h-full bg-white border-l border-border flex flex-col"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between gap-2 shrink-0">
              <h3 className="font-display text-[15px] font-semibold text-ink truncate">
                Detail Laporan Verifikasi
              </h3>
              <button
                type="button"
                onClick={() => setSelectedRow(null)}
                aria-label="Tutup detail laporan"
                className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink-secondary cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              <section className="border border-border rounded-[12px] bg-surface p-4 space-y-3">
                <div className="space-y-1.5 min-w-0">
                  <div>
                    <StatusText
                      status={selectedRow.decision === 'approve' ? 'approve' : 'revision'}
                      size="default"
                    />
                  </div>
                  <p className="font-code text-[20px] sm:text-[22px] font-bold text-primary tracking-tight tabular-nums break-all leading-tight">
                    {selectedRow.woNumber}
                  </p>
                  {(selectedRow.contractor || selectedRow.area) && (
                    <p className="text-[12.5px] font-medium text-ink-secondary">
                      {[selectedRow.contractor, selectedRow.area].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
                <dl className="divide-y divide-border border-t border-border pt-1 text-[12px]">
                {[
                  { label: 'Waktu Verifikasi', value: formatDateTimeWIB(selectedRow.verifiedAt), mono: true },
                  { label: 'Nama Dispatch', value: selectedRow.dispatchName },
                  { label: 'Keputusan', value: selectedRow.decision === 'approve' ? 'Approve' : 'Revision' },
                  { label: 'Hasil Laporan', value: selectedRow.reportResult },
                  { label: 'Pelanggan', value: selectedRow.customerName },
                  { label: 'Kontraktor / Area', value: `${selectedRow.contractor} · ${selectedRow.area}` },
                  { label: 'Installer', value: selectedRow.installer },
                  { label: 'Catatan Dispatch', value: selectedRow.note || '—' },
                  { label: 'Catatan Laporan', value: selectedRow.reportNote || '—' },
                ].map((f) => (
                  <div key={f.label} className="px-3 py-2 flex flex-col sm:flex-row sm:gap-3">
                    <dt className="w-36 shrink-0 text-ink-muted">{f.label}</dt>
                    <dd className={`text-ink min-w-0 break-words whitespace-pre-wrap ${f.mono ? 'tabular-nums' : ''}`}>
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
              </section>

              {selectedRow.checklist && (
                <div className="border border-border rounded-[6px] p-3 space-y-2">
                  <h4 className="text-[12px] font-semibold text-ink">Checklist QC Saat Verifikasi</h4>
                  <ul className="space-y-1 text-[12px]">
                    {QC_CHECKLIST_ITEMS.map((item) => {
                      const ok = Boolean(selectedRow.checklist?.[item.key]);
                      return (
                        <li key={item.key} className="flex items-center justify-between gap-2">
                          <span className="text-ink-secondary">{item.label}</span>
                          <span className={`font-medium shrink-0 ${ok ? 'text-status-done' : 'text-ink-muted'}`}>
                            {ok ? 'OK' : 'Belum dicentang'}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="space-y-2.5">
                <h4 className="text-[13px] font-semibold text-ink">Foto Bukti Lapangan</h4>
                {loadingPhotos ? (
                  <div className="py-6 text-center text-[12px] text-ink-muted">Memuat foto bukti...</div>
                ) : detailEvidence.length === 0 ? (
                  <div className="border border-border bg-secondary rounded-[6px] px-3 py-6 text-center text-[12px] text-ink-muted">
                    Belum ada foto bukti tersimpan untuk Work Order ini.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-2.5">
                    {detailEvidence.map((ev) => {
                      const url = detailUrls[ev.id] ?? null;
                      const broken = !url || brokenIds.has(ev.id);
                      const label = getEvidenceSlotDisplayLabel(ev.slot);
                      return (
                        <button
                          key={ev.id}
                          type="button"
                          disabled={broken}
                          onClick={() => {
                            if (!broken && url) {
                              setLightbox({
                                url,
                                title: `${label} · ${selectedRow.woNumber}`,
                                subtitle: `${formatCoords(ev.lat, ev.lng)} · ${formatAccuracy(ev.accuracyM)} · ${formatDateTimeWIB(ev.createdAt)}`,
                              });
                            }
                          }}
                          className="text-left border border-border rounded-[6px] overflow-hidden bg-white hover:border-ink-muted cursor-pointer disabled:cursor-default"
                        >
                          <div className="aspect-[4/3] bg-hover flex items-center justify-center overflow-hidden">
                            {broken ? (
                              <ImageOff className="w-5 h-5 text-ink-muted" strokeWidth={1.5} />
                            ) : (
                              <img
                                src={url}
                                alt={label}
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setBrokenIds((prev) => {
                                    const next = new Set(prev);
                                    next.add(ev.id);
                                    return next;
                                  })
                                }
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>
                          <div className="px-2.5 py-1.5 text-[11px]">
                            <p className="font-medium text-ink truncate">{label}</p>
                            <p className="text-ink-muted tabular-nums truncate">
                              {formatDateTimeWIB(ev.createdAt)}
                            </p>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {geoPoints.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[13px] font-semibold text-ink">Peta Lokasi Bukti</h4>
                  <EvidenceLeafletMap points={geoPoints} />
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {lightbox && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pratinjau foto"
          className="fixed inset-0 z-lightbox bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightbox(null)}
        >
          <div
            className="max-w-4xl w-full bg-white rounded-[6px] overflow-hidden border border-border"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-semibold text-ink truncate">{lightbox.title}</p>
                <p className="text-[11px] text-ink-muted tabular-nums truncate">{lightbox.subtitle}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={lightbox.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary inline-flex items-center gap-1"
                >
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tab Baru</span>
                </a>
                <button
                  type="button"
                  onClick={() => setLightbox(null)}
                  aria-label="Tutup pratinjau"
                  className="w-8 h-8 inline-flex items-center justify-center border border-border bg-white hover:bg-hover rounded-[6px] text-ink-secondary cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            </div>
            <div className="bg-ink flex items-center justify-center max-h-[75dvh] overflow-hidden">
              <img
                src={lightbox.url}
                alt={lightbox.title}
                referrerPolicy="no-referrer"
                className="max-h-[75dvh] w-auto object-contain"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
