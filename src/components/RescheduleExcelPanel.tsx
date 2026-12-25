import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import * as XLSX from 'xlsx';
import { AlertTriangle, Download, FileSpreadsheet, Upload } from 'lucide-react';
import type { RescheduleExcelPreviewRow, RescheduleResultRow } from '../types/app';
import { extractSheetRows, parsePastedTable } from '../lib/importWo';
import {
  autoMapRescheduleColumns,
  buildReschedulePreviewRows,
  detectIgnoredRescheduleColumns,
  downloadRescheduleTemplate,
  exportRescheduleResults,
  parseRescheduleDrafts,
  type RescheduleExcelMapping,
} from '../lib/rescheduleExcel';
import { fetchWorkOrdersByNumbers, rescheduleWorkOrder } from '../lib/workOrders';
import { formatDateWIB, getTodayIsoWIB, isDateBeforeTodayWIB } from '../lib/date';
import {
  RESCHEDULE_REASSIGN_WARNING,
  getRescheduleSkipReason,
} from '../lib/woStatus';
import { useAuth } from '../context/AuthContext';

interface RescheduleExcelPanelProps {
  onExecuted: () => void;
  onNavigate?: (path: string) => void;
}

const PREVIEW_STATUS_LABEL: Record<RescheduleExcelPreviewRow['previewStatus'], string> = {
  ready: 'Siap',
  missing_wo: 'WO Kosong',
  invalid_date: 'Tanggal Invalid',
  duplicate: 'Duplikat',
  not_found: 'Tidak Ditemukan',
  final_status: 'Dilewati',
};

const PREVIEW_STATUS_TONE: Record<RescheduleExcelPreviewRow['previewStatus'], string> = {
  ready: 'text-status-done',
  missing_wo: 'text-status-cancel',
  invalid_date: 'text-status-cancel',
  duplicate: 'text-status-pending',
  not_found: 'text-status-cancel',
  final_status: 'text-status-pending',
};

export function RescheduleExcelPanel({ onExecuted, onNavigate }: RescheduleExcelPanelProps) {
  const { user } = useAuth();
  const canOpenAssign = user?.role === 'leader' || user?.role === 'superadmin';
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('file');
  const [fileName, setFileName] = useState('');
  const [pasteText, setPasteText] = useState('');

  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<RescheduleExcelMapping>({
    woNumber: null,
    newDate: null,
  });
  const [ignoredColumns, setIgnoredColumns] = useState<string[]>([]);

  const [matching, setMatching] = useState(false);
  const [previewRows, setPreviewRows] = useState<RescheduleExcelPreviewRow[] | null>(null);
  const [previewFilter, setPreviewFilter] = useState<'all' | 'ready' | 'issues'>('all');
  const [error, setError] = useState<string | null>(null);

  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [results, setResults] = useState<RescheduleResultRow[] | null>(null);

  const applySourceMatrix = (nextHeaders: string[], nextRows: string[][], nextLabel: string) => {
    setHeaders(nextHeaders);
    setRawRows(nextRows);
    setMapping(autoMapRescheduleColumns(nextHeaders));
    setIgnoredColumns(detectIgnoredRescheduleColumns(nextHeaders));
    setFileName(nextLabel);
    setPreviewRows(null);
    setResults(null);
    setError(null);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: false });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setError('Berkas Excel tidak memiliki sheet.');
        return;
      }
      const extracted = extractSheetRows(workbook, firstSheet);
      if (extracted.headers.length === 0 || extracted.rows.length === 0) {
        setError('Sheet Excel kosong atau tidak memiliki baris data.');
        return;
      }
      applySourceMatrix(extracted.headers, extracted.rows, file.name);
    } catch {
      setError('Gagal membaca berkas Excel. Pastikan format .xlsx, .xls, atau .csv valid.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleParsePaste = () => {
    const parsed = parsePastedTable(pasteText);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setError('Tempelkan minimal baris header dan satu baris data (WO Number, Tanggal Baru).');
      return;
    }
    applySourceMatrix(parsed.headers, parsed.rows, 'Teks tempel');
  };

  const handleBuildPreview = async () => {
    if (mapping.woNumber === null || mapping.newDate === null) {
      setError('Kolom "WO Number" dan "Tanggal Baru" wajib dipetakan terlebih dahulu.');
      return;
    }

    setError(null);
    setResults(null);
    setMatching(true);

    const drafts = parseRescheduleDrafts(rawRows, mapping);
    const woNumbers = drafts.map((d) => d.woNumber).filter(Boolean);
    const lookup = await fetchWorkOrdersByNumbers(woNumbers);
    setMatching(false);

    if (lookup.error) {
      setError(lookup.error);
      return;
    }

    const built = buildReschedulePreviewRows(drafts, lookup.rowsByNumber);
    setPreviewRows(built);
    setPreviewFilter('all');
  };

  const readyRows = useMemo(
    () => (previewRows ?? []).filter((r) => r.previewStatus === 'ready' && r.matchedOrder),
    [previewRows],
  );

  const issueCount = useMemo(
    () => (previewRows ?? []).filter((r) => r.previewStatus !== 'ready').length,
    [previewRows],
  );

  const filteredPreview = useMemo(() => {
    if (!previewRows) return [];
    if (previewFilter === 'ready') {
      return previewRows.filter((r) => r.previewStatus === 'ready');
    }
    if (previewFilter === 'issues') {
      return previewRows.filter((r) => r.previewStatus !== 'ready');
    }
    return previewRows;
  }, [previewRows, previewFilter]);

  const handleExecuteBatch = async () => {
    if (readyRows.length === 0 || running) return;
    const todayIso = getTodayIsoWIB();
    const runnable = readyRows.filter(
      (r) =>
        r.matchedOrder &&
        !getRescheduleSkipReason(r.matchedOrder.status) &&
        !isDateBeforeTodayWIB(r.newDate, todayIso),
    );
    if (runnable.length === 0) {
      setError(
        `Tidak ada baris yang valid untuk dijalankan (pastikan tanggal minimal ${formatDateWIB(todayIso)} WIB dan status WO bukan approved, cancelled, atau waiting_verification).`,
      );
      return;
    }
    if (runnable.length !== readyRows.length) {
      setError(
        `Sebagian baris dilewati karena tanggal sebelum hari ini (${formatDateWIB(todayIso)} WIB) atau status WO terkunci. Muat ulang pratinjau.`,
      );
      return;
    }

    setRunning(true);
    setProgress(0);
    setError(null);

    const out: RescheduleResultRow[] = [];
    for (let i = 0; i < runnable.length; i += 1) {
      const row = runnable[i];
      const matched = row.matchedOrder!;
      const res = await rescheduleWorkOrder({
        woId: matched.id,
        newDate: row.newDate,
      });
      out.push({
        woId: matched.id,
        woNumber: matched.ticketCode,
        oldDate: matched.scheduledAt,
        newDate: row.newDate,
        ok: res.ok,
        error: res.error,
      });
      setProgress(i + 1);
      setResults([...out]);
    }

    setRunning(false);
    onExecuted();
  };

  const resetAll = () => {
    setFileName('');
    setPasteText('');
    setHeaders([]);
    setRawRows([]);
    setMapping({ woNumber: null, newDate: null });
    setIgnoredColumns([]);
    setPreviewRows(null);
    setResults(null);
    setProgress(0);
    setError(null);
  };

  const successCount = (results ?? []).filter((r) => r.ok).length;
  const failCount = (results ?? []).length - successCount;

  return (
    <div className="space-y-4">
      <section className="bg-white border border-border rounded-[6px] p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              Reschedule Massal dari Excel
            </h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Unggah berkas berisi WO Number dan Tanggal Baru, lalu periksa pratinjau pencocokan database sebelum menjalankan reschedule_wo.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadRescheduleTemplate}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Unduh Template Excel</span>
          </button>
        </div>

        {/* Switch file vs paste */}
        <div className="inline-flex items-center p-0.5 bg-hover border border-border rounded-[6px]">
          <button
            type="button"
            onClick={() => setInputMode('file')}
            className={`px-3 py-1 text-[12px] font-medium rounded-[4px] cursor-pointer ${
              inputMode === 'file' ? 'bg-white text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Unggah File Excel / CSV
          </button>
          <button
            type="button"
            onClick={() => setInputMode('paste')}
            className={`px-3 py-1 text-[12px] font-medium rounded-[4px] cursor-pointer ${
              inputMode === 'paste' ? 'bg-white text-ink' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Tempel Tabel
          </button>
        </div>

        {error && (
          <div className="text-[13px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-3 py-2">
            {error}
          </div>
        )}

        {ignoredColumns.length > 0 && (
          <div
            role="alert"
            className="text-[12px] text-status-pending bg-status-pending-bg border border-status-pending-border rounded-[6px] px-3 py-2"
          >
            Kolom <strong>{ignoredColumns.join(' dan ')}</strong> terdeteksi pada file dan diabaikan karena proses reschedule saat ini hanya memperbarui tanggal jadwal.
          </div>
        )}

        {inputMode === 'file' ? (
          <div className="border border-dashed border-border bg-secondary rounded-[6px] p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <FileSpreadsheet className="w-6 h-6 text-ink-secondary shrink-0" strokeWidth={1.5} />
              <div className="min-w-0">
                <p className="text-[13px] font-medium text-ink truncate">
                  {fileName || 'Pilih berkas .xlsx, .xls, atau .csv'}
                </p>
                <p className="text-[12px] text-ink-muted">
                  {rawRows.length > 0
                    ? `${rawRows.length} baris terbaca · ${headers.length} kolom`
                    : 'Header: WO Number, Tanggal Baru'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={(e) => void handleFileChange(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Pilih File</span>
              </button>
              {headers.length > 0 && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] text-ink-secondary cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <textarea
              rows={5}
              value={pasteText}
              onChange={(e) => setPasteText(e.target.value)}
              placeholder={'WO Number\tTanggal Baru\nWO-001\t2026-12-22'}
              className="w-full px-3 py-2 text-[12px] font-mono bg-white border border-border rounded-[6px] text-ink"
            />
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleParsePaste}
                className="h-8 px-3 bg-ink hover:bg-ink rounded-[6px] text-[13px] font-medium text-white cursor-pointer"
              >
                Baca Tabel
              </button>
              {headers.length > 0 && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] text-ink-secondary cursor-pointer"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        )}

        {/* Pemetaan kolom */}
        {headers.length > 0 && (
          <div className="pt-3 border-t border-border space-y-3">
            <h3 className="text-[12px] font-semibold text-ink-secondary">
              Pemetaan Kolom
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {(
                [
                  { key: 'woNumber', label: 'WO Number *' },
                  { key: 'newDate', label: 'Tanggal Baru *' },
                ] as const
              ).map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={`map-${field.key}`}
                    className="block text-[12px] text-ink-secondary mb-1"
                  >
                    {field.label}
                  </label>
                  <select
                    id={`map-${field.key}`}
                    value={mapping[field.key] ?? ''}
                    onChange={(e) => {
                      const val = e.target.value === '' ? null : Number(e.target.value);
                      setMapping((prev) => ({ ...prev, [field.key]: val }));
                      setPreviewRows(null);
                      setResults(null);
                    }}
                    className="w-full h-8 px-2 text-[13px] bg-white border border-border rounded-[6px] text-ink"
                  >
                    <option value="">— Abaikan —</option>
                    {headers.map((h, idx) => (
                      <option key={`${h}-${idx}`} value={idx}>
                        {h || `Kolom ${idx + 1}`}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={matching || running}
                onClick={() => void handleBuildPreview()}
                className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:opacity-50 rounded-[6px] text-[13px] font-medium text-white cursor-pointer"
              >
                {matching ? 'Mencocokkan database...' : 'Muat Pratinjau'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Tabel Pratinjau */}
      {previewRows && (
        <section className="bg-white border border-border rounded-[6px]">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h3 className="text-[14px] font-semibold text-ink">
                Pratinjau Reschedule Excel
              </h3>
              <p className="text-[12px] text-ink-secondary tabular-nums">
                Total: {previewRows.length} · Siap: <span className="font-semibold text-status-done">{readyRows.length}</span> · Bermasalah: <span className="font-semibold text-status-cancel">{issueCount}</span>
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center p-0.5 bg-hover border border-border rounded-[6px]">
                {(
                  [
                    { id: 'all', label: `Semua (${previewRows.length})` },
                    { id: 'ready', label: `Siap (${readyRows.length})` },
                    { id: 'issues', label: `Bermasalah (${issueCount})` },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setPreviewFilter(tab.id)}
                    className={`px-2.5 py-1 text-[12px] font-medium rounded-[4px] tabular-nums cursor-pointer ${
                      previewFilter === tab.id
                        ? 'bg-white text-ink'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={readyRows.length === 0 || running}
                onClick={() => void handleExecuteBatch()}
                className="h-8 px-3.5 bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed rounded-[6px] text-[13px] font-medium text-white whitespace-nowrap cursor-pointer"
              >
                {running
                  ? `Memproses ${progress}/${readyRows.length}...`
                  : `Jalankan Reschedule (${readyRows.length})`}
              </button>
            </div>
          </div>

          <div
            role="alert"
            className="mx-4 my-3 flex items-start gap-2.5 text-[12px] text-status-pending bg-status-pending-bg border border-status-pending-border rounded-[6px] px-3 py-2.5"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" strokeWidth={1.75} />
            <p className="font-medium">{RESCHEDULE_REASSIGN_WARNING}</p>
          </div>

          {(running || results) && (
            <div className="px-4 py-3 bg-secondary border-y border-border space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[12px] tabular-nums">
                <span className="font-medium text-ink">
                  {running ? 'Sedang menjalankan reschedule_wo...' : 'Eksekusi selesai'}
                  {!running && results && (
                    <span className="ml-2 font-normal text-ink-secondary">
                      Berhasil: <strong className="text-status-done">{successCount}</strong> · Gagal:{' '}
                      <strong className="text-status-cancel">{failCount}</strong>
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-ink-secondary">
                    {progress} / {readyRows.length}
                  </span>
                  {!running && results && results.length > 0 && (
                    <button
                      type="button"
                      onClick={() => exportRescheduleResults(results)}
                      className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                    >
                      Unduh Hasil (.xlsx)
                    </button>
                  )}
                </div>
              </div>
              <div className="w-full h-2 bg-border rounded-[4px] overflow-hidden">
                <div
                  className="h-full bg-primary transition-all duration-150"
                  style={{ width: `${(progress / Math.max(1, readyRows.length)) * 100}%` }}
                />
              </div>
              {!running && results && successCount > 0 && (
                <div className="text-[12px] text-status-done bg-status-done-bg border border-status-done-border rounded-[6px] px-3 py-2 flex flex-wrap items-center justify-between gap-2">
                  <span>{RESCHEDULE_REASSIGN_WARNING}</span>
                  {canOpenAssign ? (
                    <a
                      href="/assign"
                      onClick={(e) => {
                        if (onNavigate) {
                          e.preventDefault();
                          onNavigate('/assign');
                        }
                      }}
                      className="font-semibold text-primary underline underline-offset-2 whitespace-nowrap cursor-pointer"
                    >
                      Buka Assign
                    </a>
                  ) : (
                    <span className="text-ink-secondary">
                      Minta Leader atau Superadmin membuka halaman Assign.
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full border-collapse text-[12px]">
              <thead className="sticky top-0 z-sticky-header bg-secondary border-b border-border">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-ink-secondary">Baris</th>
                  <th className="px-3 py-2 text-left font-semibold text-ink-secondary">WO Number</th>
                  <th className="px-3 py-2 text-left font-semibold text-ink-secondary">Pelanggan</th>
                  <th className="px-3 py-2 text-left font-semibold text-ink-secondary">Jadwal Lama</th>
                  <th className="px-3 py-2 text-left font-semibold text-ink-secondary">Tanggal Baru</th>
                  <th className="px-3 py-2 text-left font-semibold text-ink-secondary">Status</th>
                  <th className="px-3 py-2 text-left font-semibold text-ink-secondary">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPreview.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-3 py-8 text-center text-ink-muted">
                      Tidak ada baris pada filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredPreview.map((row) => (
                    <tr key={`${row.rowNumber}-${row.woNumber}`}>
                      <td className="px-3 py-2 text-ink-muted tabular-nums">{row.rowNumber}</td>
                      <td className="px-3 py-2 font-medium text-ink tabular-nums whitespace-nowrap">
                        {row.woNumber || '—'}
                      </td>
                      <td className="px-3 py-2 text-ink-secondary max-w-[160px] truncate">
                        {row.matchedOrder?.customerName || '—'}
                      </td>
                      <td className="px-3 py-2 text-ink-muted tabular-nums whitespace-nowrap">
                        {row.matchedOrder ? formatDateWIB(row.matchedOrder.scheduledAt) : '—'}
                      </td>
                      <td className="px-3 py-2 font-medium text-primary tabular-nums whitespace-nowrap">
                        {row.newDate ? formatDateWIB(row.newDate) : row.rawDate || '—'}
                      </td>
                      <td className={`px-3 py-2 font-medium whitespace-nowrap ${PREVIEW_STATUS_TONE[row.previewStatus]}`}>
                        {PREVIEW_STATUS_LABEL[row.previewStatus]}
                      </td>
                      <td className="px-3 py-2 text-ink-secondary">{row.message}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
