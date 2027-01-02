import * as XLSX from 'xlsx';
import type { ImportWoPayload } from '../types/app';

export interface ImportFieldDef {
  key: keyof ImportWoPayload;
  label: string;
  required?: boolean;
  aliases: string[];
  kind: 'text' | 'date' | 'phone' | 'id';
}

export const IMPORT_FIELD_DEFS: ImportFieldDef[] = [
  {
    key: 'appointment_date',
    label: 'Date → appointment_date',
    required: true,
    aliases: ['date', 'ikr date', 'appointment_date', 'appointment date', 'tanggal', 'tgl'],
    kind: 'date',
  },
  {
    key: 'customer_id',
    label: 'ID Customer → customer_id',
    aliases: ['id customer', 'customer no', 'customer_id', 'customer id', 'id_customer', 'id pelanggan'],
    kind: 'id',
  },
  {
    key: 'wo_number',
    label: 'WO Number → wo_number',
    required: true,
    aliases: ['wo number', 'wo no', 'wo_number', 'no wo', 'nomor wo', 'ticket_code', 'wonumber'],
    kind: 'id',
  },
  {
    key: 'customer_name',
    label: 'Customer Name → customer_name',
    required: true,
    aliases: ['customer name', 'customer_name', 'nama pelanggan', 'nama customer', 'name'],
    kind: 'text',
  },
  {
    key: 'phone1',
    label: 'Customer Phone → phone1',
    aliases: ['customer phone', 'customer phone 1', 'phone1', 'phone 1', 'phone', 'telepon', 'no hp'],
    kind: 'phone',
  },
  {
    key: 'phone2',
    label: 'Customer Phone 2 → phone2',
    aliases: ['customer phone 2', 'phone2', 'phone 2', 'telepon 2', 'no hp 2'],
    kind: 'phone',
  },
  {
    key: 'phone3',
    label: 'Customer Phone 3 → phone3',
    aliases: ['customer phone 3', 'phone3', 'phone 3', 'telepon 3', 'no hp 3'],
    kind: 'phone',
  },
  {
    key: 'contractor',
    label: 'Contactor Name → contractor',
    aliases: ['contactor name', 'contractor name', 'contractor', 'kontraktor', 'mitra'],
    kind: 'text',
  },
  {
    key: 'area',
    label: 'Area → area',
    aliases: ['area', 'wilayah', 'region'],
    kind: 'text',
  },
  {
    key: 'slot_time',
    label: 'Slot Time → slot_time',
    aliases: ['slot time', 'slot_time', 'slot', 'jam', 'waktu slot'],
    kind: 'text',
  },
  {
    key: 'street_alt',
    label: 'Alternatif Address / Patokan → street_alt',
    aliases: [
      'alternatif address / patokan',
      'alternatif address/patokan',
      'alternative address / patokan',
      'alamat alternatif / patokan',
      'alternatif address patokan',
      'alternatif address',
      'alternative address',
      'street alternatif',
      'street alternative',
      'street alt',
      'street_alt',
      'alamat alternatif',
      'alamat patokan',
      'patokan lokasi',
      'petunjuk lokasi',
      'patokan',
    ],
    kind: 'text',
  },
  {
    key: 'street',
    label: 'Street Name → street',
    aliases: ['street name', 'customer address', 'street', 'alamat', 'address', 'nama jalan'],
    kind: 'text',
  },
  {
    key: 'cluster_name',
    label: 'Cluster Name → cluster_name',
    aliases: ['cluster name', 'cluster_name', 'cluster', 'klaster'],
    kind: 'text',
  },
  {
    key: 'fdt_code',
    label: 'FDT Code → fdt_code',
    aliases: ['fdt code', 'cluster id', 'fdt_code', 'fdt'],
    kind: 'id',
  },
  {
    key: 'fat_code',
    label: 'FAT Code → fat_code',
    aliases: ['fat code', 'fat_code', 'fat'],
    kind: 'id',
  },
  {
    key: 'category',
    label: 'Ticket Category → category',
    aliases: ['ticket category', 'category', 'kategori', 'kategori tiket'],
    kind: 'text',
  },
];

export type ColumnMapping = Record<keyof ImportWoPayload, number | null>;

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

// Kolom riwayat sistem lama: tidak boleh tertebak sebagai field WO (mis. "Date Upload" sebagai jadwal).
const IGNORED_HEADER =
  /^(date (upload|assign|report)|file name|installer name|ticket number|agent|status |reason |rootcause |remarks |destination call|flag$)/;

export function autoMapColumns(headers: string[]): ColumnMapping {
  const normalizedHeaders = headers.map(normalizeHeader);
  const mapping = {} as ColumnMapping;
  const usedIndices = new Set<number>();

  // Semua kecocokan persis dulu, baru kecocokan sebagian.
  for (const exact of [true, false]) {
    for (const field of IMPORT_FIELD_DEFS) {
      if (mapping[field.key] != null) continue;
      mapping[field.key] = null;
      for (const alias of field.aliases) {
        const normalizedAlias = normalizeHeader(alias);
        if (!exact && normalizedAlias.length < 4) continue;
        const idx = normalizedHeaders.findIndex(
          (h, i) =>
            !usedIndices.has(i) &&
            (exact ? h === normalizedAlias : !IGNORED_HEADER.test(h) && h.includes(normalizedAlias)),
        );
        if (idx !== -1) {
          mapping[field.key] = idx;
          usedIndices.add(idx);
          break;
        }
      }
    }
  }

  return mapping;
}

export function cleanTextId(value: string): string {
  return value.trim().replace(/^'+/, '').replace(/\s+/g, ' ');
}

const FIRST_POSTAL_CODE = /\bkode\s+pos\s+\d{5}\b/i;

function normalizeStreetForCompare(value: string): string {
  return value
    .replace(/\bunit(?:\s*[:.]\s*|\s+)[^\s,.;:()]+/gi, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

export function cleanStreetAddress(raw: string): string {
  const trimmed = raw.trim();
  const match = trimmed.match(FIRST_POSTAL_CODE);
  if (!match || match.index === undefined) return trimmed;

  const splitAt = match.index + match[0].length;
  const firstPart = trimmed.slice(0, splitAt);
  const rest = trimmed.slice(splitAt);
  if (!FIRST_POSTAL_CODE.test(rest)) return trimmed;

  const normalizedRest = normalizeStreetForCompare(rest);
  if (!normalizedRest) return trimmed;

  return normalizeStreetForCompare(firstPart).endsWith(normalizedRest) ? firstPart : trimmed;
}

export function normalizePhone62(raw: string): string {
  const trimmed = raw.trim().replace(/^'+/, '');
  if (!trimmed) return '';

  // Tangani kasus notasi ilmiah angka dari Excel jika tetap muncul
  let source = trimmed;
  if (/^\d+(\.\d+)?e\+\d+$/i.test(source)) {
    const asNum = Number(source);
    if (Number.isFinite(asNum)) {
      source = Math.round(asNum).toFixed(0);
    }
  }

  const digits = source.replace(/\D/g, '');
  if (!digits) return '';

  if (digits.startsWith('0062')) return `62${digits.slice(4)}`;
  if (digits.startsWith('62')) return digits;
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return `62${digits}`;
}

export function normalizeDateIso(raw: string): string {
  const text = raw.trim().replace(/^'+/, '');
  if (!text) return '';

  // Sudah YYYY-MM-DD (atau timestamp ISO)
  const isoMatch = text.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const y = isoMatch[1];
    const m = isoMatch[2].padStart(2, '0');
    const d = isoMatch[3].padStart(2, '0');
    return isValidYmd(Number(y), Number(m), Number(d)) ? `${y}-${m}-${d}` : '';
  }

  // Serial angka tanggal Excel (mis. 45658)
  if (/^\d{5}(\.\d+)?$/.test(text)) {
    const serial = Number(text);
    const parsed = XLSX.SSF.parse_date_code(serial);
    if (parsed && parsed.y && parsed.m && parsed.d) {
      const y = String(parsed.y).padStart(4, '0');
      const m = String(parsed.m).padStart(2, '0');
      const d = String(parsed.d).padStart(2, '0');
      return isValidYmd(parsed.y, parsed.m, parsed.d) ? `${y}-${m}-${d}` : '';
    }
  }

  // DD/MM/YYYY atau DD-MM-YYYY atau DD.MM.YYYY
  const dmyMatch = text.match(/^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{2,4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    let y = Number(dmyMatch[3]);
    if (y < 100) y += 2000;
    if (isValidYmd(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
    // Jika bulan > 12, kemungkinan MM/DD/YYYY
    if (isValidYmd(y, d, m)) {
      return `${String(y).padStart(4, '0')}-${String(d).padStart(2, '0')}-${String(m).padStart(2, '0')}`;
    }
    return '';
  }

  // YYYY/MM/DD
  const ymdSlash = text.match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (ymdSlash) {
    const y = Number(ymdSlash[1]);
    const m = Number(ymdSlash[2]);
    const d = Number(ymdSlash[3]);
    if (isValidYmd(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  // Fallback JS Date.parse untuk format teks Inggris seperti "21 Dec 2026"
  const ts = Date.parse(text);
  if (!Number.isNaN(ts)) {
    const dt = new Date(ts);
    const y = dt.getFullYear();
    const m = dt.getMonth() + 1;
    const d = dt.getDate();
    if (isValidYmd(y, m, d)) {
      return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    }
  }

  return '';
}

function isValidYmd(y: number, m: number, d: number): boolean {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

function cellToString(cell: XLSX.CellObject | undefined): string {
  if (!cell || cell.v === undefined || cell.v === null) return '';

  if (cell.t === 'd' && cell.v instanceof Date) {
    const y = cell.v.getFullYear();
    const m = String(cell.v.getMonth() + 1).padStart(2, '0');
    const d = String(cell.v.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  if (cell.t === 'n' && typeof cell.v === 'number') {
    // Jika cell diformat tanggal Excel, gunakan format teks w atau YYYY-MM-DD
    if (cell.z && typeof cell.z === 'string' && /[dmy]/i.test(cell.z) && cell.v > 30000 && cell.v < 80000) {
      const parsed = XLSX.SSF.parse_date_code(cell.v);
      if (parsed && parsed.y && parsed.m && parsed.d) {
        return `${String(parsed.y).padStart(4, '0')}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`;
      }
    }
    // ID / nomor telepon panjang: jangan ubah menjadi notasi ilmiah
    if (Number.isInteger(cell.v) || Math.abs(cell.v) >= 1e7) {
      return Math.round(cell.v).toFixed(0);
    }
    return cell.w ? String(cell.w).trim() : String(cell.v);
  }

  return String(cell.v).trim();
}

export function extractSheetRows(
  workbook: XLSX.WorkBook,
  sheetName: string,
): { headers: string[]; rows: string[][] } {
  const sheet = workbook.Sheets[sheetName];
  if (!sheet || !sheet['!ref']) {
    return { headers: [], rows: [] };
  }

  const range = XLSX.utils.decode_range(sheet['!ref']);
  const matrix: string[][] = [];

  for (let r = range.s.r; r <= range.e.r; r += 1) {
    const rowArr: string[] = [];
    let hasValue = false;
    for (let c = range.s.c; c <= range.e.c; c += 1) {
      const addr = XLSX.utils.encode_cell({ r, c });
      const val = cellToString(sheet[addr] as XLSX.CellObject | undefined);
      if (val !== '') hasValue = true;
      rowArr.push(val);
    }
    if (hasValue) {
      matrix.push(rowArr);
    }
  }

  if (matrix.length === 0) return { headers: [], rows: [] };
  const headers = matrix[0];
  const rows = matrix.slice(1);
  return { headers, rows };
}

function splitDelimitedLine(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(field.trim());
      rows.push(row);
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field.trim());
    rows.push(row);
  }

  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

export function parsePastedTable(rawText: string): { headers: string[]; rows: string[][] } {
  const trimmed = rawText.trim();
  if (!trimmed) return { headers: [], rows: [] };

  const firstLine = trimmed.split(/\r?\n/)[0] || '';
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const commaCount = (firstLine.match(/,/g) || []).length;

  let delimiter = '\t';
  if (tabCount === 0) {
    if (semiCount > commaCount) delimiter = ';';
    else if (commaCount > 0) delimiter = ',';
  }

  const matrix = splitDelimitedLine(trimmed, delimiter);
  if (matrix.length === 0) return { headers: [], rows: [] };

  const headers = matrix[0];
  const colLen = headers.length;
  const rows = matrix.slice(1).map((r) => {
    const padded = [...r];
    while (padded.length < colLen) padded.push('');
    return padded;
  });

  return { headers, rows };
}

export interface ValidatedImportRow {
  rowNumber: number;
  payload: ImportWoPayload;
  errors: string[];
  isDuplicateInFile: boolean;
}

export function validateAndTransformRows(
  rawRows: string[][],
  mapping: ColumnMapping,
): ValidatedImportRow[] {
  const seenWo = new Map<string, number>();

  return rawRows.map((cells, idx) => {
    const rowNumber = idx + 2; // +1 header, +1 1-indexed
    const readCol = (key: keyof ImportWoPayload): string => {
      const colIdx = mapping[key];
      if (colIdx === null || colIdx < 0 || colIdx >= cells.length) return '';
      return cells[colIdx] ?? '';
    };

    const errors: string[] = [];
    const rawDate = readCol('appointment_date');
    const appointmentDate = normalizeDateIso(rawDate);
    if (!rawDate.trim()) {
      errors.push('Date (appointment_date) kosong');
    } else if (!appointmentDate) {
      errors.push(`Format tanggal tidak valid: "${rawDate}"`);
    }

    const woNumber = cleanTextId(readCol('wo_number'));
    if (!woNumber) {
      errors.push('WO Number wajib diisi');
    }

    const customerName = readCol('customer_name').trim();
    if (!customerName) {
      errors.push('Customer Name wajib diisi');
    }

    const customerId = cleanTextId(readCol('customer_id'));
    const phone1 = normalizePhone62(readCol('phone1'));
    const phone2 = normalizePhone62(readCol('phone2'));
    const phone3 = normalizePhone62(readCol('phone3'));

    for (const [label, ph] of [
      ['phone1', phone1],
      ['phone2', phone2],
      ['phone3', phone3],
    ] as const) {
      if (ph && (ph.length < 9 || ph.length > 16)) {
        errors.push(`Format ${label} tidak valid (${ph})`);
      }
    }

    let isDuplicateInFile = false;
    if (woNumber) {
      const woKey = woNumber.toLowerCase();
      if (seenWo.has(woKey)) {
        isDuplicateInFile = true;
        errors.push(`WO Number duplikat di file (baris ${seenWo.get(woKey)})`);
      } else {
        seenWo.set(woKey, rowNumber);
      }
    }

    const payload: ImportWoPayload = {
      wo_number: woNumber,
      appointment_date: appointmentDate,
      slot_time: readCol('slot_time').trim(),
      customer_id: customerId,
      customer_name: customerName,
      phone1,
      phone2,
      phone3,
      contractor: readCol('contractor').trim(),
      area: readCol('area').trim(),
      street: cleanStreetAddress(readCol('street')),
      street_alt: readCol('street_alt').trim(),
      cluster_name: readCol('cluster_name').trim(),
      fdt_code: cleanTextId(readCol('fdt_code')),
      fat_code: cleanTextId(readCol('fat_code')),
      category: readCol('category').trim(),
    };

    return {
      rowNumber,
      payload,
      errors,
      isDuplicateInFile,
    };
  });
}
