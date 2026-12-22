import * as XLSX from 'xlsx';
import type { RescheduleExcelPreviewRow, RescheduleResultRow, WorkOrderRow } from '../types/app';
import { cleanTextId, normalizeDateIso } from './importWo';
import {
  formatDateWIB,
  getFilenameStampWIB,
  isOverdueStatusFinal,
} from './date';

export interface RescheduleExcelMapping {
  woNumber: number | null;
  newDate: number | null;
  slotTime: number | null;
  reason: number | null;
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
  slotTime: ['slot time', 'slot_time', 'slot baru', 'new slot', 'slot', 'jam'],
  reason: ['alasan', 'reason', 'keterangan', 'catatan', 'notes', 'note'],
};

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

export function autoMapRescheduleColumns(headers: string[]): RescheduleExcelMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: RescheduleExcelMapping = {
    woNumber: null,
    newDate: null,
    slotTime: null,
    reason: null,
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
  slotTime: string;
  reason: string;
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
    const slotTime = read(mapping.slotTime).trim();
    const reason = read(mapping.reason).trim();

    const key = woNumber.toLowerCase();
    const isDuplicate = Boolean(key && seen.has(key));
    if (key) seen.add(key);

    return {
      rowNumber: idx + 2,
      woNumber,
      rawDate,
      newDate,
      slotTime,
      reason,
      isDuplicate,
    };
  });
}

export function buildReschedulePreviewRows(
  drafts: ParsedRescheduleDraft[],
  matchedByNumber: Map<string, WorkOrderRow>,
): RescheduleExcelPreviewRow[] {
  return drafts.map((draft) => {
    if (!draft.woNumber) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: '',
        newDate: draft.newDate,
        rawDate: draft.rawDate,
        slotTime: draft.slotTime,
        reason: draft.reason,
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
        slotTime: draft.slotTime,
        reason: draft.reason,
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
        slotTime: draft.slotTime,
        reason: draft.reason,
        previewStatus: 'invalid_date',
        message: draft.rawDate
          ? `Format tanggal tidak valid: "${draft.rawDate}"`
          : 'Tanggal baru kosong.',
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
        slotTime: draft.slotTime,
        reason: draft.reason,
        previewStatus: 'not_found',
        message: 'WO Number tidak ditemukan di database.',
        matchedOrder: null,
      };
    }

    if (isOverdueStatusFinal(matched.status)) {
      return {
        rowNumber: draft.rowNumber,
        woNumber: draft.woNumber,
        newDate: draft.newDate,
        rawDate: draft.rawDate,
        slotTime: draft.slotTime,
        reason: draft.reason,
        previewStatus: 'final_status',
        message: `Status "${matched.status}" sudah final dan tidak dapat di-reschedule.`,
        matchedOrder: matched,
      };
    }

    return {
      rowNumber: draft.rowNumber,
      woNumber: draft.woNumber,
      newDate: draft.newDate,
      rawDate: draft.rawDate,
      slotTime: draft.slotTime,
      reason: draft.reason,
      previewStatus: 'ready',
      message: 'Siap di-reschedule.',
      matchedOrder: matched,
    };
  });
}

export function downloadRescheduleTemplate(): void {
  const rows = [
    {
      'WO Number': 'WO-CONTOH-001',
      'Tanggal Baru': '2026-12-22',
      'Slot Time': '09:00-12:00',
      Alasan: 'Permintaan pelanggan',
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Reschedule WO');
  XLSX.writeFile(book, 'Template_Reschedule_WO.xlsx');
}

export function exportRescheduleResults(results: RescheduleResultRow[]): void {
  const rows = results.map((r) => ({
    'WO Number': r.woNumber,
    'Tanggal Lama': formatDateWIB(r.oldDate),
    'Tanggal Baru': r.newDate,
    'Slot Time': r.slotTime || '',
    Hasil: r.ok ? 'Berhasil' : 'Gagal',
    Keterangan: r.error || 'Reschedule tersimpan',
  }));
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(book, sheet, 'Hasil Reschedule');
  XLSX.writeFile(book, `MoraJaws_Reschedule_Hasil_${getFilenameStampWIB()}.xlsx`);
}
