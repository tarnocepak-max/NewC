import * as XLSX from 'xlsx';
import type { RescheduleExcelPreviewRow, RescheduleResultRow, WorkOrderRow } from '../types/app';
import { cleanTextId, normalizeDateIso } from './importWo';
import {
  formatDateWIB,
  getFilenameStampWIB,
  getTodayIsoWIB,
  isDateBeforeTodayWIB,
} from './date';
import { getRescheduleSkipReason } from './woStatus';

export interface RescheduleExcelMapping {
  woNumber: number | null;
  newDate: number | null;
}

const FIELD_ALIASES: Record<keyof RescheduleExcelMapping, string[]> = {
  woNumber: ['wo number', 'wo_number', 'no wo', 'nomor wo', 'ticket_code', 'kode tiket', 'wonumber'],
  newDate: [
    'tanggal baru',
    'tgl baru',
    'new date',
    'new_date',
    'appointment_date',
    'appointment date',
    'reschedule date',
    'tanggal',
    'date',
  ],
};

const IGNORED_LEGACY_COLUMN_ALIASES: Array<{ label: string; aliases: string[] }> = [
  {
    label: 'Slot Time',
    aliases: ['slot time', 'slot_time', 'slot baru', 'new slot', 'slot', 'jam'],
  },
  {
    label: 'Alasan',
    aliases: ['alasan', 'reason', 'keterangan', 'catatan', 'notes', 'note'],
  },
];

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

function headerMatchesAliases(normalizedHeader: string, aliases: string[]): boolean {
  if (!normalizedHeader) return false;
  for (const alias of aliases) {
    const target = normalizeHeader(alias);
    if (normalizedHeader === target) return true;
  }
  for (const alias of aliases) {
    const target = normalizeHeader(alias);
    if (target.length < 4) continue;
    if (normalizedHeader.includes(target)) return true;
  }
  return false;
}

export function detectIgnoredRescheduleColumns(headers: string[]): string[] {
  const normalized = headers.map(normalizeHeader);
  const found: string[] = [];

  for (const spec of IGNORED_LEGACY_COLUMN_ALIASES) {
    const matched = normalized.some((h) => headerMatchesAliases(h, spec.aliases));
    if (matched) {
      found.push(spec.label);
    }
  }

  return found;
}

export function autoMapRescheduleColumns(headers: string[]): RescheduleExcelMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: RescheduleExcelMapping = {
    woNumber: null,
    newDate: null,
  };

  (Object.keys(FIELD_ALIASES) as Array<keyof RescheduleExcelMapping>).forEach((key) => {
    const aliases = FIELD_ALIASES[key];
    let found: number | null = null;
    for (const alias of aliases) {
      const target = normalizeHeader(alias);
      const idx = normalized.findIndex((h, i) => !used.has(i) && h === target);
      if (idx !== -1) {
        found = idx;
        break;
      }
    }
    if (found === null) {
      for (const alias of aliases) {
        const target = normalizeHeader(alias);
        if (target.length < 4) continue;
        const idx = normalized.findIndex((h, i) => !used.has(i) && h.includes(target));
        if (idx !== -1) {
          found = idx;
          break;
        }
      }
    }
    if (found !== null) {
      used.add(found);
      mapping[key] = found;
    }
  });

  return mapping;
}

export interface ParsedRescheduleDraft {
  rowNumber: number;
  woNumber: string;
  rawDate: string;
  newDate: string;
  isDuplicate: boolean;
}

export function parseRescheduleDrafts(
  rawRows: string[][],
  mapping: RescheduleExcelMapping,
): ParsedRescheduleDraft[] {
  const seen = new Set<string>();

  return rawRows.map((cells, idx) => {
    const read = (colIdx: number | null) => {
      if (colIdx === null || colIdx < 0 || colIdx >= cells.length) return '';
      return cells[colIdx] ?? '';
    };

    const woNumber = cleanTextId(read(mapping.woNumber));
    const rawDate = read(mapping.newDate).trim();
    const newDate = normalizeDateIso(rawDate);

    const key = woNumber.toLowerCase();
    const isDuplicate = Boolean(key && seen.has(key));
    if (key) seen.add(key);

    return {
      rowNumber: idx + 2,
      woNumber,
      rawDate,
      newDate,
      isDuplicate,
    };
  });
}

export function buildReschedulePreviewRows(
  drafts: ParsedRescheduleDraft[],
  matchedByNumber: Map<string, WorkOrderRow>,
  todayIso: string = getTodayIsoWIB(),
): RescheduleExcelPreviewRow[] {
  return drafts.map((draft) => {
    if (!draft.woNumber) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: '',
        newDate: draft.newDate,
        rawDate: draft.rawDate,
        previewStatus: 'missing_wo',
        message: 'WO Number kosong.',
        matchedOrder: null,
      };
    }

    if (draft.isDuplicate) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: draft.woNumber,
        newDate: draft.newDate,
        rawDate: draft.rawDate,
        previewStatus: 'duplicate',
        message: 'WO Number duplikat di file.',
        matchedOrder: matchedByNumber.get(draft.woNumber.toLowerCase()) ?? null,
      };
    }

    if (!draft.newDate) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: draft.woNumber,
        newDate: '',
        rawDate: draft.rawDate,
        previewStatus: 'invalid_date',
        message: draft.rawDate
          ? `Format tanggal tidak valid: "${draft.rawDate}"`
          : 'Tanggal baru kosong.',
        matchedOrder: matchedByNumber.get(draft.woNumber.toLowerCase()) ?? null,
      };
    }

    if (isDateBeforeTodayWIB(draft.newDate, todayIso)) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: draft.woNumber,
        newDate: draft.newDate,
        rawDate: draft.rawDate,
        previewStatus: 'invalid_date',
        message: `Ditolak: tanggal ${formatDateWIB(draft.newDate)} sebelum hari ini (${formatDateWIB(todayIso)} WIB).`,
        matchedOrder: matchedByNumber.get(draft.woNumber.toLowerCase()) ?? null,
      };
    }

    const matched = matchedByNumber.get(draft.woNumber.toLowerCase()) ?? null;
    if (!matched) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: draft.woNumber,
        newDate: draft.newDate,
        rawDate: draft.rawDate,
        previewStatus: 'not_found',
        message: 'WO Number tidak ditemukan di database.',
        matchedOrder: null,
      };
    }

    const skipReason = getRescheduleSkipReason(matched.status);
    if (skipReason) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: draft.woNumber,
        newDate: draft.newDate,
        rawDate: draft.rawDate,
        previewStatus: 'final_status',
        message: skipReason,
        matchedOrder: matched,
      };
    }

    return {
      rowNumber: draft.rowNumber,
      woNumber: draft.woNumber,
      newDate: draft.newDate,
      rawDate: draft.rawDate,
      previewStatus: 'ready',
      message: 'Siap di-reschedule.',
      matchedOrder: matched,
    };
  });
}

export function buildRescheduleTemplateRows(): Array<{ 'WO Number': string; 'Tanggal Baru': string }> {
  return [
    {
      'WO Number': 'WO-CONTOH-001',
      'Tanggal Baru': '2026-12-22',
    },
  ];
}

export function downloadRescheduleTemplate(): void {
  const sheet = XLSX.utils.json_to_sheet(buildRescheduleTemplateRows());
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Reschedule WO');
  XLSX.writeFile(book, 'Template_Reschedule_WO.xlsx');
}

export function buildRescheduleResultExportRows(results: RescheduleResultRow[]): Array<{
  'WO Number': string;
  'Tanggal Lama': string;
  'Tanggal Baru': string;
  Hasil: string;
  Keterangan: string;
}> {
  return results.map((r) => ({
    'WO Number': r.woNumber,
    'Tanggal Lama': formatDateWIB(r.oldDate),
    'Tanggal Baru': r.newDate,
    Hasil: r.ok ? 'Berhasil' : 'Gagal',
    Keterangan: r.error || 'Reschedule tersimpan',
  }));
}

export function exportRescheduleResults(results: RescheduleResultRow[]): void {
  const sheet = XLSX.utils.json_to_sheet(buildRescheduleResultExportRows(results));
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Hasil Reschedule');
  XLSX.writeFile(book, `MoraJaws_Reschedule_Hasil_${getFilenameStampWIB()}.xlsx`);
}
