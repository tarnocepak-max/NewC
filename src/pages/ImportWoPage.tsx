import { useMemo, useRef, useState, type ChangeEvent } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import * as XLSX from 'xlsx';
import { ClipboardPaste, Download, Play, RotateCcw, Square, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getSupabaseClient } from '../lib/supabase';
import { SCHEMA_MAPPING } from '../lib/schema';
import { downloadCsvFile } from '../lib/csv';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import {
  IMPORT_FIELD_DEFS,
  autoMapColumns,
  extractSheetRows,
  parsePastedTable,
  validateAndTransformRows,
  type ColumnMapping,
} from '../lib/importWo';
import type { ImportFailedRow, ImportMode, ImportWoPayload } from '../types/app';

const BATCH_SIZE = 200;

export function ImportWoPage() {
  const { isConfigured, isPreviewMode } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cancelRef = useRef(false);

  const [sourceMode, setSourceMode] = useState<'file' | 'paste'>('file');
  const [fileName, setFileName] = useState<string | null>(null);
  const [workbook, setWorkbook] = useState<XLSX.WorkBook | null>(null);
  const [sheetNames, setSheetNames] = useState<string[]>([]);
  const [selectedSheet, setSelectedSheet] = useState<string>('');
  const [pasteText, setPasteText] = useState('');

  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<ColumnMapping>(() => autoMapColumns([]));
  const [parseError, setParseError] = useState<string | null>(null);

  const [previewFilter, setPreviewFilter] = useState<'ALL' | 'VALID' | 'INVALID'>('ALL');
  const [importMode, setImportMode] = useState<ImportMode>('new_only');

  // Execution state
  const [running, setRunning] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [cancelled, setCancelled] = useState(false);
  const [progressProcessed, setProgressProcessed] = useState(0);
  const [progressTotal, setProgressTotal] = useState(0);
  const [currentBatch, setCurrentBatch] = useState(0);
  const [totalBatches, setTotalBatches] = useState(0);
  const [importedCount, setImportedCount] = useState(0);
  const [skippedExistingCount, setSkippedExistingCount] = useState(0);
  const [failedRows, setFailedRows] = useState<ImportFailedRow[]>([]);

  const applyParsedData = (nextHeaders: string[], nextRows: string[][]) => {
    setHeaders(nextHeaders);
    setRawRows(nextRows);
    setMapping(autoMapColumns(nextHeaders));
    setCompleted(false);
    setCancelled(false);
    setFailedRows([]);
    setImportedCount(0);
    setSkippedExistingCount(0);
    setProgressProcessed(0);
    setProgressTotal(0);
    setCurrentBatch(0);
    setTotalBatches(0);
  };

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParseError(null);

    try {
      const buffer = await file.arrayBuffer();
      const wb = XLSX.read(buffer, { type: 'array', cellDates: false, raw: true });
      if (!wb.SheetNames.length) {
        setParseError('Berkas tidak memiliki sheet yang dapat dibaca.');
        return;
      }
      const firstSheet = wb.SheetNames[0];
      setWorkbook(wb);
      setFileName(file.name);
      setSheetNames(wb.SheetNames);
      setSelectedSheet(firstSheet);
      const extracted = extractSheetRows(wb, firstSheet);
      applyParsedData(extracted.headers, extracted.rows);
    } catch (err) {
      setParseError(
        err instanceof Error
          ? `Gagal membaca berkas: ${err.message}`
          : 'Gagal membaca berkas Excel/CSV.',
      );
    }
  };

  const handleSelectSheet = (sheetName: string) => {
    setSelectedSheet(sheetName);
    if (!workbook) return;
    const extracted = extractSheetRows(workbook, sheetName);
    applyParsedData(extracted.headers, extracted.rows);
  };

  const handleParsePaste = () => {
    setParseError(null);
    const parsed = parsePastedTable(pasteText);
    if (parsed.headers.length === 0 || parsed.rows.length === 0) {
      setParseError('Tempel minimal 1 baris header dan 1 baris data tabel.');
      return;
    }
    setWorkbook(null);
    setFileName('Teks tabel tempel');
    setSheetNames([]);
    setSelectedSheet('');
    applyParsedData(parsed.headers, parsed.rows);
  };

  const handleReset = () => {
    cancelRef.current = true;
    setWorkbook(null);
    setFileName(null);
    setSheetNames([]);
    setSelectedSheet('');
    setPasteText('');
    setHeaders([]);
    setRawRows([]);
    setMapping(autoMapColumns([]));
    setParseError(null);
    setCompleted(false);
    setCancelled(false);
    setRunning(false);
    setFailedRows([]);
    setImportedCount(0);
    setSkippedExistingCount(0);
    setProgressProcessed(0);
    setProgressTotal(0);
    setCurrentBatch(0);
    setTotalBatches(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validatedRows = useMemo(
    () => (rawRows.length > 0 ? validateAndTransformRows(rawRows, mapping) : []),
    [mapping, rawRows],
  );

  const validRows = useMemo(
    () => validatedRows.filter((r) => r.errors.length === 0),
    [validatedRows],
  );

  const invalidRows = useMemo(
    () => validatedRows.filter((r) => r.errors.length > 0),
    [validatedRows],
  );

  const visiblePreviewRows = useMemo(() => {
    if (previewFilter === 'VALID') return validRows.slice(0, 100);
    if (previewFilter === 'INVALID') return invalidRows.slice(0, 100);
    return validatedRows.slice(0, 100);
  }, [invalidRows, previewFilter, validRows, validatedRows]);

  const handleRunImport = async () => {
    if (!isConfigured || isPreviewMode) {
      setParseError('Supabase belum dikonfigurasi. Tidak dapat menjalankan RPC import_wos.');
      return;
    }
    if (validRows.length === 0) {
      setParseError('Tidak ada baris valid yang siap diimpor.');
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setParseError('Klien Supabase belum tersedia.');
      return;
    }

    cancelRef.current = false;
    setRunning(true);
    setCompleted(false);
    setCancelled(false);
    setParseError(null);

    // Kumpulkan kegagalan validasi awal sebagai bagian dari daftar baris gagal
    const collectedFailures: ImportFailedRow[] = invalidRows.map((row) => ({
      rowNumber: row.rowNumber,
      woNumber: row.payload.wo_number,
      customerName: row.payload.customer_name,
      reason: row.errors.join('; '),
      raw: row.payload,
    }));

    setFailedRows([...collectedFailures]);
    setImportedCount(0);
    setSkippedExistingCount(0);

    const batches: (typeof validRows)[] = [];
    for (let i = 0; i < validRows.length; i += BATCH_SIZE) {
      batches.push(validRows.slice(i, i + BATCH_SIZE));
    }

    setProgressTotal(validRows.length);
    setProgressProcessed(0);
    setTotalBatches(batches.length);
    setCurrentBatch(0);

    let totalImported = 0;
    let totalSkipped = 0;
    let totalProcessed = 0;

    for (let b = 0; b < batches.length; b += 1) {
      if (cancelRef.current) {
        setCancelled(true);
        break;
      }

      setCurrentBatch(b + 1);
      const batch = batches[b];
      let rowsToSend = batch;

      // Mode "WO baru": lewati wo_number yang sudah ada di database
      if (importMode === 'new_only') {
        const woNumbers = batch.map((r) => r.payload.wo_number).filter(Boolean);
        const { data: existingRows, error: checkErr } = await supabase
          .from(SCHEMA_MAPPING.workOrdersTable)
          .select(SCHEMA_MAPPING.woColumns.ticketCode)
          .in(SCHEMA_MAPPING.woColumns.ticketCode, woNumbers);

        if (checkErr) {
          for (const row of batch) {
            collectedFailures.push({
              rowNumber: row.rowNumber,
              woNumber: row.payload.wo_number,
              customerName: row.payload.customer_name,
              reason: `Gagal memeriksa duplikasi WO: ${checkErr.message}`,
              raw: row.payload,
            });
          }
          totalProcessed += batch.length;
          setProgressProcessed(totalProcessed);
          setFailedRows([...collectedFailures]);
          continue;
        }

        const existingSet = new Set(
          ((existingRows ?? []) as unknown as Array<Record<string, unknown>>)
            .map((item) => String(item[SCHEMA_MAPPING.woColumns.ticketCode] ?? '').trim().toLowerCase())
            .filter(Boolean),
        );

        rowsToSend = batch.filter((r) => {
          const exists = existingSet.has(r.payload.wo_number.toLowerCase());
          if (exists) totalSkipped += 1;
          return !exists;
        });
      }

      if (rowsToSend.length > 0) {
        const payloadRows: ImportWoPayload[] = rowsToSend.map((r) => r.payload);
        const { data: rpcResult, error: rpcErr } = await supabase.rpc(
          SCHEMA_MAPPING.rpcs.importWos,
          { rows: payloadRows },
        );

        if (rpcErr) {
          for (const row of rowsToSend) {
            collectedFailures.push({
              rowNumber: row.rowNumber,
              woNumber: row.payload.wo_number,
              customerName: row.payload.customer_name,
              reason: `RPC import_wos gagal: ${rpcErr.message}`,
              raw: row.payload,
            });
          }
        } else {
          const count = typeof rpcResult === 'number' ? rpcResult : Number(rpcResult ?? 0);
          totalImported += Number.isFinite(count) ? count : rowsToSend.length;
        }
      }

      totalProcessed += batch.length;
      setProgressProcessed(totalProcessed);
      setImportedCount(totalImported);
      setSkippedExistingCount(totalSkipped);
      setFailedRows([...collectedFailures]);
    }

    setRunning(false);
    setCompleted(true);
  };

  const handleDownloadFailedCsv = () => {
    if (failedRows.length === 0) return;
    downloadCsvFile(
      [
        'Baris',
        'WO Number',
        'Customer Name',
        'Alasan Gagal',
        'Date',
        'ID Customer',
        'Phone 1',
        'Contractor',
        'Area',
      ],
      failedRows.map((row) => [
        row.rowNumber,
        row.woNumber,
        row.customerName,
        row.reason,
        row.raw?.appointment_date ?? '',
        row.raw?.customer_id ?? '',
        row.raw?.phone1 ?? '',
        row.raw?.contractor ?? '',
        row.raw?.area ?? '',
      ]),
      'MoraJaws_ImportGagal',
    );
  };

  const progressPercent =
    progressTotal > 0 ? Math.min(100, Math.round((progressProcessed / progressTotal) * 100)) : 0;

  return (
    <div className="space-y-4 max-w-[1320px]">
      {/* 1. Sumber Data */}
      <section className="bg-white border border-border rounded-[6px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[16px] font-semibold text-ink">Import Work Order</h2>
            <p className="mt-0.5 text-[13px] text-ink-muted">
              Unggah berkas <span className="font-mono">.xlsx</span> atau tempel teks tabel,
              sesuaikan pemetaan kolom, validasi nomor telepon <span className="font-mono">62</span>
              , lalu kirim per {BATCH_SIZE} baris lewat <span className="font-mono">import_wos</span>.
            </p>
          </div>
          {headers.length > 0 && (
            <button
              type="button"
              disabled={running}
              onClick={handleReset}
              className="h-9 px-3 border border-border bg-white hover:bg-hover disabled:opacity-50 rounded-[6px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Muat ulang sumber</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 bg-border/60 rounded-[6px] w-fit">
          <button
            type="button"
            disabled={running}
            onClick={() => setSourceMode('file')}
            className={`h-8 px-3 rounded-[4px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              sourceMode === 'file' ? 'bg-white text-ink' : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <Upload className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Upload .xlsx / .csv</span>
          </button>
          <button
            type="button"
            disabled={running}
            onClick={() => setSourceMode('paste')}
            className={`h-8 px-3 rounded-[4px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
              sourceMode === 'paste'
                ? 'bg-white text-ink'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            <ClipboardPaste className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Tempel teks tabel</span>
          </button>
        </div>

        {sourceMode === 'file' ? (
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              disabled={running}
              onChange={(e) => void handleFileChange(e)}
              className="text-[13px] text-ink-secondary file:mr-3 file:h-9 file:px-3.5 file:border file:border-border file:rounded-[6px] file:bg-white file:text-[13px] file:font-medium file:text-ink hover:file:bg-secondary file:cursor-pointer"
            />
            {sheetNames.length > 1 && (
              <div className="flex items-center gap-2 text-[13px]">
                <label htmlFor="import-sheet" className="text-ink-secondary">
                  Sheet:
                </label>
                <select
                  id="import-sheet"
                  disabled={running}
                  value={selectedSheet}
                  onChange={(e) => handleSelectSheet(e.target.value)}
                  className="h-9 px-2.5 bg-white border border-border rounded-[6px] text-ink"
                >
                  {sheetNames.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {fileName && (
              <span className="text-[12px] text-ink-muted tabular-nums">
                {fileName} · {rawRows.length} baris data
              </span>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <textarea
              value={pasteText}
              disabled={running}
              onChange={(e) => setPasteText(e.target.value)}
              rows={6}
              placeholder="Tempel salinan tabel dari Excel / Google Sheets (baris pertama sebagai header kolom)..."
              className="w-full p-3 text-[12px] font-mono bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
            />
            <button
              type="button"
              disabled={running || !pasteText.trim()}
              onClick={handleParsePaste}
              className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
            >
              Baca Teks Tabel
            </button>
          </div>
        )}

        {parseError && (
          <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px]">
            {parseError}
          </div>
        )}
      </section>

      {/* 2. Pemetaan Kolom */}
      {headers.length > 0 && (
        <section className="bg-white border border-border rounded-[6px] p-5 space-y-3">
          <div>
            <h3 className="text-[14px] font-semibold text-ink">Pemetaan Kolom</h3>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Kolom dicocokkan otomatis (termasuk ejaan file{' '}
              <span className="font-mono">Contactor Name</span> →{' '}
              <span className="font-mono">contractor</span>). ID dan nomor telepon dipaksa sebagai
              teks; nomor telepon dinormalisasi diawali <span className="font-mono">62</span>.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {IMPORT_FIELD_DEFS.map((field) => {
              const value = mapping[field.key];
              return (
                <div key={field.key}>
                  <label className="block text-[12px] font-medium text-ink-secondary mb-1 truncate">
                    {field.label}
                    {field.required && <span className="text-status-cancel"> *</span>}
                  </label>
                  <select
                    disabled={running}
                    value={value === null ? '' : String(value)}
                    onChange={(e) => {
                      const nextVal = e.target.value === '' ? null : Number(e.target.value);
                      setMapping((prev) => ({ ...prev, [field.key]: nextVal }));
                    }}
                    className={`w-full h-9 px-2.5 text-[12px] bg-white border rounded-[6px] text-ink ${
                      field.required && value === null ? 'border-status-cancel' : 'border-border'
                    }`}
                  >
                    <option value="">— Tidak dipetakan —</option>
                    {headers.map((header, idx) => (
                      <option key={`${header}-${idx}`} value={idx}>
                        {header || `(Kolom ${idx + 1})`}
                      </option>
                    ))}
                  </select>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 3. Pratinjau, Validasi & Eksekusi */}
      {rawRows.length > 0 && (
        <section className="bg-white border border-border rounded-[6px] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3 text-[13px] tabular-nums">
              <span className="font-semibold text-ink">
                Pratinjau & Validasi
              </span>
              <span className="text-border" aria-hidden="true">·</span>
              <span className="text-ink-secondary">Total {validatedRows.length} baris</span>
              <span className="text-border" aria-hidden="true">·</span>
              <span className="text-status-done font-medium">Valid {validRows.length}</span>
              <span className="text-border" aria-hidden="true">·</span>
              <span className="text-status-cancel font-medium">Bermasalah {invalidRows.length}</span>
            </div>

            <div className="flex items-center gap-1 p-1 bg-border/60 rounded-[6px]">
              <button
                type="button"
                onClick={() => setPreviewFilter('ALL')}
                className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium cursor-pointer ${
                  previewFilter === 'ALL' ? 'bg-white text-ink' : 'text-ink-secondary'
                }`}
              >
                Semua
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('VALID')}
                className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium cursor-pointer ${
                  previewFilter === 'VALID' ? 'bg-white text-ink' : 'text-ink-secondary'
                }`}
              >
                Valid
              </button>
              <button
                type="button"
                onClick={() => setPreviewFilter('INVALID')}
                className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium cursor-pointer ${
                  previewFilter === 'INVALID' ? 'bg-white text-ink' : 'text-ink-secondary'
                }`}
              >
                Bermasalah ({invalidRows.length})
              </button>
            </div>
          </div>

          <div className={`${TABLE_MOBILE_BLOCK} neu-panel-light neu-list-light overflow-hidden`}>
            {visiblePreviewRows.map((row) => {
              const hasErr = row.errors.length > 0;
              return (
                <article
                  key={row.rowNumber}
                  className={`p-3 space-y-1.5 ${hasErr ? 'bg-status-cancel-bg/60' : ''}`}
                >
                  <div className="flex items-start justify-between gap-2 min-w-0">
                    <div className="min-w-0">
                      <div className="text-[11px] font-code text-ink-muted tabular-nums">
                        Baris {row.rowNumber} · {row.payload.wo_number || '—'}
                      </div>
                      <div className="text-[13px] font-semibold text-ink truncate">
                        {row.payload.customer_name || '—'}
                      </div>
                    </div>
                    <span className={`shrink-0 text-[11px] font-semibold ${hasErr ? 'text-status-cancel' : 'text-status-done'}`}>
                      {hasErr ? 'Error' : 'Valid'}
                    </span>
                  </div>
                  {hasErr && (
                    <div className="text-[12px] text-status-cancel break-words">{row.errors.join('; ')}</div>
                  )}
                  <div className="text-[12px] text-ink-secondary tabular-nums">
                    {row.payload.appointment_date || '—'} · {row.payload.slot_time || '—'} · {row.payload.area || '—'}
                  </div>
                  <MobileCardDetails>
                    <MobileDetailRow label="Customer ID" value={<span className="font-code">{row.payload.customer_id || '—'}</span>} />
                    <MobileDetailRow label="Telepon" value={<span className="font-code">{row.payload.phone1 || '—'}</span>} />
                    <MobileDetailRow
                      label="Alternatif Address / Patokan"
                      value={
                        <span className="whitespace-pre-wrap break-words">
                          {row.payload.street_alt || '—'}
                        </span>
                      }
                    />
                    <MobileDetailRow label="Kontraktor" value={row.payload.contractor || '—'} />
                    <MobileDetailRow label="Kategori" value={row.payload.category || '—'} />
                  </MobileCardDetails>
                </article>
              );
            })}
          </div>
          <div className={`${TABLE_DESKTOP_BLOCK} neu-table-panel neu-table-raised overflow-x-auto`}>
            <table className="w-full text-left text-[12px] border-collapse">
              <thead className="text-ink-secondary">
                <tr>
                  <th className="py-2 px-3 font-medium">Baris</th>
                  <th className="py-2 px-3 font-medium">Status</th>
                  <th className="py-2 px-3 font-medium">appointment_date</th>
                  <th className="py-2 px-3 font-medium">wo_number</th>
                  <th className="py-2 px-3 font-medium">customer_id</th>
                  <th className="py-2 px-3 font-medium">customer_name</th>
                  <th className="py-2 px-3 font-medium">phone1</th>
                  <th className="py-2 px-3 font-medium">contractor</th>
                  <th className="py-2 px-3 font-medium">area</th>
                  <th className="py-2 px-3 font-medium">slot_time</th>
                  <th className="py-2 px-3 font-medium whitespace-nowrap">Alternatif Address / Patokan</th>
                  <th className="py-2 px-3 font-medium">category</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {visiblePreviewRows.map((row) => {
                  const hasErr = row.errors.length > 0;
                  return (
                    <tr key={row.rowNumber} className={hasErr ? 'bg-status-cancel-bg/60' : 'table-row-hover'}>
                      <td className="py-2 px-3 text-ink-muted tabular-nums">{row.rowNumber}</td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {hasErr ? (
                          <span className="text-status-cancel font-medium" title={row.errors.join('; ')}>
                            {row.errors[0]}
                          </span>
                        ) : (
                          <span className="text-status-done font-medium">Valid</span>
                        )}
                      </td>
                      <td className="py-2 px-3 tabular-nums whitespace-nowrap">
                        {row.payload.appointment_date || '—'}
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        {row.payload.wo_number || '—'}
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        {row.payload.customer_id || '—'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {row.payload.customer_name || '—'}
                      </td>
                      <td className="py-2 px-3 font-mono whitespace-nowrap">
                        {row.payload.phone1 || '—'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">
                        {row.payload.contractor || '—'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">{row.payload.area || '—'}</td>
                      <td className="py-2 px-3 whitespace-nowrap">{row.payload.slot_time || '—'}</td>
                      <td
                        className="py-2 px-3 max-w-[240px] truncate"
                        title={row.payload.street_alt || undefined}
                      >
                        {row.payload.street_alt || '—'}
                      </td>
                      <td className="py-2 px-3 whitespace-nowrap">{row.payload.category || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {validatedRows.length > 100 && (
            <p className="text-[12px] text-ink-muted">
              Menampilkan 100 baris pertama pada pratinjau. Seluruh {validRows.length} baris valid
              akan dikirim saat impor dimulai.
            </p>
          )}

          {/* Mode & Kontrol Eksekusi */}
          <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4 text-[13px]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="import-mode"
                  disabled={running}
                  checked={importMode === 'new_only'}
                  onChange={() => setImportMode('new_only')}
                />
                <span className="font-medium text-ink">WO baru</span>
                <span className="text-ink-muted">(lewati yang sudah ada)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  name="import-mode"
                  disabled={running}
                  checked={importMode === 'update'}
                  onChange={() => setImportMode('update')}
                />
                <span className="font-medium text-ink">Update</span>
                <span className="text-ink-muted">(kirim semua ke import_wos)</span>
              </label>
            </div>

            <div className="flex items-center gap-2">
              {running ? (
                <button
                  type="button"
                  onClick={() => {
                    cancelRef.current = true;
                  }}
                  className="h-9 px-4 border border-status-cancel bg-white hover:bg-status-cancel-bg text-status-cancel rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Hentikan</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={validRows.length === 0 || !isConfigured || isPreviewMode}
                  onClick={() => void handleRunImport()}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Mulai Import ({validRows.length} baris)</span>
                </button>
              )}
            </div>
          </div>

          {!isConfigured || isPreviewMode ? (
            <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[6px] px-3 py-2 text-[12px]">
              Pratinjau dan validasi aktif penuh. Untuk menjalankan RPC{' '}
              <span className="font-mono">import_wos</span>, hubungkan Supabase terlebih dahulu.
            </div>
          ) : null}

          {/* Progress Bar */}
          {(running || completed) && (
            <div className="pt-3 border-t border-border space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[13px] tabular-nums">
                <span className="font-medium text-ink">
                  {running
                    ? `Memproses batch ${currentBatch} dari ${totalBatches}...`
                    : cancelled
                      ? 'Import dihentikan'
                      : 'Import selesai'}
                </span>
                <span className="text-ink-secondary">
                  {progressProcessed} / {progressTotal} baris ({progressPercent}%)
                </span>
              </div>
              <div className="w-full h-2 bg-border rounded-[4px] overflow-hidden">
                <div
                  className={`h-full transition-[width,background-color] ${
                    cancelled ? 'bg-status-pending' : 'bg-primary'
                  }`}
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center gap-4 text-[13px] tabular-nums">
                <span className="text-status-done font-medium">
                  Masuk / diperbarui: {importedCount}
                </span>
                <span className="text-status-pending font-medium">
                  Dilewati (sudah ada): {skippedExistingCount}
                </span>
                <span className="text-status-cancel font-medium">Gagal: {failedRows.length}</span>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. Daftar Baris Gagal */}
      {failedRows.length > 0 && (completed || running) && (
        <section className="bg-white border border-border rounded-[6px] p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[14px] font-semibold text-ink">
                Daftar Baris Gagal ({failedRows.length})
              </h3>
              <p className="text-[12px] text-ink-muted mt-0.5">
                Mencakup baris yang gagal validasi sebelum dikirim maupun kegagalan batch dari RPC{' '}
                <span className="font-mono">import_wos</span>.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadFailedCsv}
              className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="w-4 h-4" strokeWidth={1.75} />
              <span>Unduh CSV Gagal</span>
            </button>
          </div>

          <div className={`${TABLE_MOBILE_BLOCK} neu-panel-light neu-list-light max-h-[340px] overflow-y-auto`}>
            {failedRows.map((row, idx) => (
              <article key={`${row.rowNumber}-${row.woNumber}-${idx}`} className="p-3 space-y-1">
                <div className="flex items-start justify-between gap-2 min-w-0">
                  <div className="font-mono text-[12px] font-semibold text-ink truncate">
                    {row.woNumber || '—'}
                  </div>
                  <span className="shrink-0 text-[11px] text-ink-muted tabular-nums">Baris {row.rowNumber}</span>
                </div>
                <div className="text-[12px] text-ink-secondary truncate">{row.customerName || '—'}</div>
                <div className="text-[12px] text-status-cancel break-words">{row.reason}</div>
              </article>
            ))}
          </div>
          <div className={`${TABLE_DESKTOP_BLOCK} neu-table-panel neu-table-raised overflow-x-auto max-h-[340px]`}>
            <table className="w-full text-left text-[12px] border-collapse">
              <thead className="text-ink-secondary sticky top-0 z-sticky-header">
                <tr>
                  <th className="py-2 px-3 font-medium">Baris</th>
                  <th className="py-2 px-3 font-medium">WO Number</th>
                  <th className="py-2 px-3 font-medium">Customer Name</th>
                  <th className="py-2 px-3 font-medium">Alasan Gagal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {failedRows.map((row, idx) => (
                  <tr key={`${row.rowNumber}-${row.woNumber}-${idx}`}>
                    <td className="py-2 px-3 text-ink-muted tabular-nums">{row.rowNumber}</td>
                    <td className="py-2 px-3 font-mono whitespace-nowrap">
                      {row.woNumber || '—'}
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">{row.customerName || '—'}</td>
                    <td className="py-2 px-3 text-status-cancel">{row.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
