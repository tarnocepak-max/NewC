import { useMemo, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  autoMapAssignColumns,
  buildAssignPreviewRows,
  canExecutePreviewRow,
  downloadAssignTemplate,
  exportAssignResults,
  parseAssignDrafts,
  type AssignExcelMapping,
} from '../lib/assignExcel';
import {
  assignWorkOrderRpc,
  computeInstallerLoadMap,
  fetchLeavesOverlapping,
  fetchWorkOrdersForRange,
} from '../lib/leaderOps';
import { fetchWorkOrdersByNumbers } from '../lib/workOrders';
import { extractIsoDateWIB, formatDateWIB } from '../lib/date';
import { sendWoEmailNotification } from '../lib/notifyClient';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import type {
  AssignExcelPreviewRow,
  AssignMode,
  AssignResultRow,
  InstallerDirectoryItem,
  UserProfile,
} from '../types/app';

interface AssignExcelPanelProps {
  mode: AssignMode;
  installers: InstallerDirectoryItem[];
  defaultQuota: number;
  user: UserProfile | null;
  onExecuted: () => void;
}

type PreviewFilter = 'all' | 'ready' | 'warning' | 'error';

export function AssignExcelPanel({
  mode,
  installers,
  defaultQuota,
  user,
  onExecuted,
}: AssignExcelPanelProps) {
  const { accessToken } = useAuth();
  const { settings } = useSettings();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [fileName, setFileName] = useState('');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<AssignExcelMapping>({
    woNumber: null,
    installerEmail: null,
  });
  const [validating, setValidating] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [previewRows, setPreviewRows] = useState<AssignExcelPreviewRow[] | null>(null);
  const [previewFilter, setPreviewFilter] = useState<PreviewFilter>('all');
  const [leaveConfirmed, setLeaveConfirmed] = useState(false);
  const [quotaOverrideConfirmed, setQuotaOverrideConfirmed] = useState(false);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [results, setResults] = useState<AssignResultRow[] | null>(null);

  const isSuperadmin = user?.role === 'superadmin';

  const handleFileChange = async (file: File | null) => {
    if (!file) return;
    setValidationError(null);
    setPreviewRows(null);
    setResults(null);
    setLeaveConfirmed(false);
    setQuotaOverrideConfirmed(false);
    setPreviewFilter('all');

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', raw: false });
      const firstSheet = workbook.SheetNames[0];
      if (!firstSheet) {
        setValidationError('File tidak memiliki sheet yang dapat dibaca.');
        return;
      }
      const sheet = workbook.Sheets[firstSheet];
      const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
        header: 1,
        defval: '',
        blankrows: false,
      });
      if (matrix.length < 2) {
        setValidationError('File harus memiliki baris header dan minimal 1 baris data.');
        return;
      }

      const hdr = matrix[0].map((cell) => String(cell ?? '').trim());
      const rows = matrix
        .slice(1)
        .map((row) => hdr.map((_, i) => String(row[i] ?? '').trim()))
        .filter((row) => row.some((cell) => cell !== ''));

      if (rows.length === 0) {
        setValidationError('Tidak ada baris data yang terisi di file.');
        return;
      }

      setFileName(file.name);
      setHeaders(hdr);
      setRawRows(rows);
      setMapping(autoMapAssignColumns(hdr));
    } catch (err) {
      setValidationError(
        `Gagal membaca file Excel: ${err instanceof Error ? err.message : 'format tidak didukung.'}`,
      );
    }
  };

  const handleValidatePreview = async () => {
    if (mapping.woNumber === null || mapping.installerEmail === null) {
      setValidationError('Pilih kolom WO Number dan email installer terlebih dahulu.');
      return;
    }

    setValidating(true);
    setValidationError(null);
    setResults(null);
    setLeaveConfirmed(false);
    setQuotaOverrideConfirmed(false);

    const drafts = parseAssignDrafts(rawRows, mapping);
    const woNumbers = drafts.map((d) => d.woNumber).filter(Boolean);
    const matchedRes = await fetchWorkOrdersByNumbers(woNumbers);
    if (matchedRes.error) {
      setValidationError(matchedRes.error);
      setValidating(false);
      return;
    }

    // Kumpulkan rentang tanggal appointment_date dari seluruh WO yang cocok
    const dates = Array.from(matchedRes.rowsByNumber.values())
      .map((wo) => extractIsoDateWIB(wo.scheduledAt))
      .filter(Boolean)
      .sort();

    let baseLoadMap = new Map<string, number>();
    let leaves = [] as Awaited<ReturnType<typeof fetchLeavesOverlapping>>['leaves'];

    if (dates.length > 0) {
      const minDate = dates[0];
      const maxDate = dates[dates.length - 1];
      const [rangeWosRes, leavesRes] = await Promise.all([
        fetchWorkOrdersForRange({ dateFrom: minDate, dateTo: maxDate, limit: 3000 }),
        fetchLeavesOverlapping(minDate, maxDate),
      ]);
      if (!rangeWosRes.error) {
        baseLoadMap = computeInstallerLoadMap(rangeWosRes.rows, installers);
      }
      if (!leavesRes.error) {
        leaves = leavesRes.leaves;
      }
    }

    const built = buildAssignPreviewRows({
      drafts,
      matchedByNumber: matchedRes.rowsByNumber,
      installers,
      baseLoadMap,
      leaves,
      defaultQuota,
      user,
      mode,
    });

    setPreviewRows(built);
    setValidating(false);
  };

  const summary = useMemo(() => {
    const rows = previewRows ?? [];
    let ready = 0;
    let leaveWarning = 0;
    let quotaOverride = 0;
    let invalid = 0;
    for (const r of rows) {
      if (r.previewStatus === 'ready') ready += 1;
      else if (r.previewStatus === 'leave_warning') leaveWarning += 1;
      else if (r.previewStatus === 'quota_override') quotaOverride += 1;
      else invalid += 1;
    }
    return {
      total: rows.length,
      ready,
      leaveWarning,
      quotaOverride,
      executable: ready + leaveWarning + quotaOverride,
      invalid,
    };
  }, [previewRows]);

  const filteredPreview = useMemo(() => {
    const rows = previewRows ?? [];
    if (previewFilter === 'ready') {
      return rows.filter((r) => r.previewStatus === 'ready');
    }
    if (previewFilter === 'warning') {
      return rows.filter(
        (r) => r.previewStatus === 'leave_warning' || r.previewStatus === 'quota_override',
      );
    }
    if (previewFilter === 'error') {
      return rows.filter((r) => !canExecutePreviewRow(r.previewStatus));
    }
    return rows;
  }, [previewFilter, previewRows]);

  const hasLeaveWarning = summary.leaveWarning > 0;
  const hasQuotaOverride = summary.quotaOverride > 0;

  const canExecute =
    Boolean(previewRows) &&
    summary.executable > 0 &&
    (!hasLeaveWarning || leaveConfirmed) &&
    (!hasQuotaOverride || quotaOverrideConfirmed) &&
    !running;

  const handleExecute = async () => {
    if (!previewRows || !canExecute) return;
    const toRun = previewRows.filter(
      (r) =>
        canExecutePreviewRow(r.previewStatus) &&
        r.matchedOrder &&
        r.matchedInstaller,
    );

    setRunning(true);
    setProgress({ done: 0, total: toRun.length });
    const out: AssignResultRow[] = [];

    for (let i = 0; i < toRun.length; i += 1) {
      const row = toRun[i];
      const order = row.matchedOrder!;
      const installer = row.matchedInstaller!;
      const res = await assignWorkOrderRpc(order.id, installer.id);
      if (res.ok && settings.emailNotify.enabled && settings.emailNotify.onAssign) {
        void sendWoEmailNotification(accessToken, {
          event: 'assign',
          woId: order.id,
          woNumber: order.ticketCode,
          recipientUserId: installer.id,
          recipientEmail: installer.email || row.installerEmail || undefined,
          recipientName: installer.fullName || undefined,
          customerName: order.customerName,
          contractor: order.contractor,
          area: order.area,
          appointmentDate: row.appointmentDate,
          note: mode === 'reassign' ? 'Work Order dipindahkan (reassign) via Excel.' : undefined,
        });
      }
      out.push({
        woId: order.id,
        woNumber: order.ticketCode,
        installerId: installer.id,
        installerName: installer.fullName || installer.email || installer.id,
        installerEmail: installer.email || row.installerEmail,
        previousInstaller: order.installer || '-',
        appointmentDate: row.appointmentDate,
        ok: res.ok,
        error: res.error,
      });
      setProgress({ done: i + 1, total: toRun.length });
    }

    setResults(out);
    setRunning(false);
    onExecuted();
  };

  const resetAll = () => {
    setFileName('');
    setHeaders([]);
    setRawRows([]);
    setMapping({ woNumber: null, installerEmail: null });
    setValidationError(null);
    setPreviewRows(null);
    setResults(null);
    setLeaveConfirmed(false);
    setQuotaOverrideConfirmed(false);
    setPreviewFilter('all');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-4">
      <div className="bg-white border border-border rounded-[6px] p-4 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              Upload Excel {mode === 'reassign' ? 'Reassign' : 'Assign'} Massal
            </h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Format minimal 2 kolom: <span className="font-medium text-ink-secondary">WO Number</span> dan{' '}
              <span className="font-medium text-ink-secondary">email installer</span>. Sistem menampilkan
              pratinjau beban kuota dan status cuti sebelum memanggil <span className="font-mono">assign_wo</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={() => downloadAssignTemplate(mode)}
            className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Unduh Template</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            ref={fileInputRef}
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-4 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-2 cursor-pointer"
          >
            <Upload className="w-4 h-4" strokeWidth={1.75} />
            <span>{fileName ? 'Ganti File' : 'Pilih File Excel / CSV'}</span>
          </button>

          {fileName && (
            <div className="flex items-center gap-2 text-[12px] text-ink-secondary">
              <FileSpreadsheet className="w-4 h-4 text-status-done" strokeWidth={1.75} />
              <span className="font-medium">{fileName}</span>
              <span className="text-ink-muted" aria-hidden="true">·</span>
              <span className="tabular-nums text-ink-muted">{rawRows.length} baris</span>
              <button
                type="button"
                onClick={resetAll}
                className="text-ink-muted hover:text-ink underline ml-1 cursor-pointer"
              >
                Reset
              </button>
            </div>
          )}
        </div>

        {headers.length > 0 && (
          <div className="pt-3 border-t border-border flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="map-wo-col"
                className="block text-[12px] font-medium text-ink-secondary mb-1"
              >
                Kolom WO Number
              </label>
              <select
                id="map-wo-col"
                value={mapping.woNumber ?? ''}
                onChange={(e) => {
                  const val = e.target.value === '' ? null : Number(e.target.value);
                  setMapping((prev) => ({ ...prev, woNumber: val }));
                  setPreviewRows(null);
                  setResults(null);
                }}
                className="h-9 min-w-[180px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
              >
                <option value="">-- Pilih kolom --</option>
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="map-email-col"
                className="block text-[12px] font-medium text-ink-secondary mb-1"
              >
                Kolom Email Installer
              </label>
              <select
                id="map-email-col"
                value={mapping.installerEmail ?? ''}
                onChange={(e) => {
                  const val = e.target.value === '' ? null : Number(e.target.value);
                  setMapping((prev) => ({ ...prev, installerEmail: val }));
                  setPreviewRows(null);
                  setResults(null);
                }}
                className="h-9 min-w-[200px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
              >
                <option value="">-- Pilih kolom --</option>
                {headers.map((h, i) => (
                  <option key={`${h}-${i}`} value={i}>
                    {h || `Kolom ${i + 1}`}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => void handleValidatePreview()}
              disabled={validating || mapping.woNumber === null || mapping.installerEmail === null}
              className="h-9 px-4 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {validating && <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />}
              <span>Muat Pratinjau</span>
            </button>
          </div>
        )}

        {validationError && (
          <div className="px-3.5 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[6px] text-[12px] text-status-cancel">
            {validationError}
          </div>
        )}
      </div>

      {previewRows && !results && (
        <div className="bg-white border border-border rounded-[6px] overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-hover rounded-[6px] text-[12px]">
              {(
                [
                  ['all', `Semua (${summary.total})`],
                  ['ready', `Siap (${summary.ready})`],
                  ['warning', `Peringatan (${summary.leaveWarning + summary.quotaOverride})`],
                  ['error', `Dilewati (${summary.invalid})`],
                ] as Array<[PreviewFilter, string]>
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setPreviewFilter(key)}
                  className={`px-2.5 py-1 rounded-[4px] font-medium tabular-nums cursor-pointer ${
                    previewFilter === key
                      ? 'bg-white text-ink border border-border'
                      : 'text-ink-secondary hover:text-ink border border-transparent'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="text-[12px] text-ink-secondary tabular-nums">
              {summary.executable} baris akan dieksekusi
            </div>
          </div>

          <div className="overflow-x-auto max-h-[420px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-secondary border-b border-border text-ink-secondary sticky top-0 z-sticky-header">
                <tr>
                  <th className="py-2 px-3 font-medium">Baris</th>
                  <th className="py-2 px-3 font-medium">WO Number</th>
                  <th className="py-2 px-3 font-medium">Jadwal</th>
                  <th className="py-2 px-3 font-medium">Email Installer</th>
                  <th className="py-2 px-3 font-medium">Kontraktor</th>
                  <th className="py-2 px-3 font-medium text-right">Beban → Kuota</th>
                  <th className="py-2 px-3 font-medium">Status Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredPreview.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-6 px-3 text-center text-ink-muted">
                      Tidak ada baris pada filter ini.
                    </td>
                  </tr>
                ) : (
                  filteredPreview.map((row) => {
                    const isOk = row.previewStatus === 'ready';
                    const isWarn =
                      row.previewStatus === 'leave_warning' ||
                      row.previewStatus === 'quota_override';
                    return (
                      <tr key={`${row.rowNumber}-${row.woNumber}`} className="table-row-hover">
                        <td className="py-2 px-3 tabular-nums text-ink-muted">{row.rowNumber}</td>
                        <td className="py-2 px-3 font-mono tabular-nums text-ink">
                          {row.woNumber || '—'}
                        </td>
                        <td className="py-2 px-3 tabular-nums text-ink-secondary whitespace-nowrap">
                          {row.appointmentDate ? formatDateWIB(row.appointmentDate) : '—'}
                        </td>
                        <td className="py-2 px-3 text-ink">
                          <div>{row.installerEmail || '—'}</div>
                          {row.matchedInstaller?.fullName && (
                            <div className="text-ink-muted">{row.matchedInstaller.fullName}</div>
                          )}
                        </td>
                        <td className="py-2 px-3 text-ink-secondary">
                          {row.matchedOrder?.contractor || '—'}
                        </td>
                        <td className="py-2 px-3 text-right tabular-nums whitespace-nowrap">
                          {row.matchedInstaller
                            ? `${row.currentLoad} → ${row.projectedLoad} / ${row.effectiveQuota}`
                            : '—'}
                        </td>
                        <td className="py-2 px-3">
                          <span
                            className={
                              isOk
                                ? 'text-status-done'
                                : isWarn
                                  ? 'text-status-pending font-medium'
                                  : 'text-status-cancel'
                            }
                          >
                            {row.message}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-4 py-3 border-t border-border bg-secondary space-y-3">
            {hasLeaveWarning && (
              <label className="flex items-start gap-2.5 p-2.5 bg-status-pending-bg border border-status-pending-border rounded-[6px] text-[12px] text-status-pending cursor-pointer">
                <input
                  type="checkbox"
                  checked={leaveConfirmed}
                  onChange={(e) => setLeaveConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-border"
                />
                <span>
                  <strong className="inline-flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" strokeWidth={1.75} />
                    Peringatan Cuti ({summary.leaveWarning} baris):
                  </strong>{' '}
                  Ada installer dengan cuti berstatus <strong>approved</strong> yang mencakup tanggal
                  jadwal WO. Centang untuk mengonfirmasi penugasan tetap dijalankan.
                </span>
              </label>
            )}

            {hasQuotaOverride && isSuperadmin && (
              <label className="flex items-start gap-2.5 p-2.5 bg-status-pending-bg border border-status-pending-border rounded-[6px] text-[12px] text-status-pending cursor-pointer">
                <input
                  type="checkbox"
                  checked={quotaOverrideConfirmed}
                  onChange={(e) => setQuotaOverrideConfirmed(e.target.checked)}
                  className="mt-0.5 rounded border-border"
                />
                <span>
                  Terdapat <strong>{summary.quotaOverride} baris</strong> yang melebihi kuota harian
                  installer. Centang untuk konfirmasi override sebagai Superadmin.
                </span>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-[12px] text-ink-secondary tabular-nums">
                {running && progress ? (
                  <span className="inline-flex items-center gap-1.5 text-primary font-medium">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                    Memproses {progress.done} / {progress.total} WO...
                  </span>
                ) : (
                  <span>
                    Baris berstatus bermasalah otomatis dilewati saat eksekusi.
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => void handleExecute()}
                disabled={!canExecute}
                className="h-9 px-4 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
              >
                {running
                  ? 'Mengeksekusi...'
                  : `Eksekusi ${mode === 'reassign' ? 'Reassign' : 'Assign'} (${summary.executable} WO)`}
              </button>
            </div>
          </div>
        </div>
      )}

      {results && (
        <div className="bg-white border border-border rounded-[6px] overflow-hidden">
          <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-3">
            <div className="text-[13px] tabular-nums">
              <span className="font-semibold text-status-done">
                {results.filter((r) => r.ok).length} berhasil
              </span>
              <span className="mx-2 text-border" aria-hidden="true">·</span>
              <span
                className={
                  results.some((r) => !r.ok)
                    ? 'font-semibold text-status-cancel'
                    : 'text-ink-muted'
                }
              >
                {results.filter((r) => !r.ok).length} gagal
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => exportAssignResults(results, mode)}
                className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Unduh Hasil Excel</span>
              </button>
              <button
                type="button"
                onClick={resetAll}
                className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
              >
                Upload File Lain
              </button>
            </div>
          </div>

          <div className="overflow-x-auto max-h-[400px] overflow-y-auto">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead className="bg-secondary border-b border-border text-ink-secondary sticky top-0 z-sticky-header">
                <tr>
                  <th className="py-2 px-3 font-medium">WO Number</th>
                  <th className="py-2 px-3 font-medium">Tanggal</th>
                  <th className="py-2 px-3 font-medium">Installer Tujuan</th>
                  <th className="py-2 px-3 font-medium">Hasil</th>
                  <th className="py-2 px-3 font-medium">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {results.map((r) => (
                  <tr key={r.woId}>
                    <td className="py-2 px-3 font-mono tabular-nums text-ink">
                      {r.woNumber}
                    </td>
                    <td className="py-2 px-3 tabular-nums text-ink-secondary whitespace-nowrap">
                      {r.appointmentDate ? formatDateWIB(r.appointmentDate) : '—'}
                    </td>
                    <td className="py-2 px-3 text-ink">
                      <div>{r.installerName}</div>
                      <div className="text-ink-muted">{r.installerEmail}</div>
                    </td>
                    <td className="py-2 px-3 whitespace-nowrap">
                      {r.ok ? (
                        <span className="inline-flex items-center gap-1 text-status-done font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Berhasil
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-status-cancel font-medium">
                          <XCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                          Gagal
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-3 text-ink-secondary">
                      {r.error || (mode === 'reassign' ? 'Reassign tersimpan' : 'Assign tersimpan')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
