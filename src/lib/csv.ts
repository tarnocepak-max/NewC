import { getFilenameStampWIB } from './date';

/**
 * Mensterilkan sel teks terhadap formula injection spreadsheet (=, +, -, @, tab, CR)
 * dan membungkus dalam tanda kutip CSV RFC 4180.
 */
export function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsvFile(
  headers: string[],
  rows: Array<Array<unknown>>,
  filenamePrefix: string,
): void {
  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((row) => row.map(escapeCsvCell).join(',')),
  ];
  // UTF-8 BOM agar Excel di Windows langsung mengenali encoding UTF-8
  const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  const safePrefix = filenamePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  link.href = url;
  link.download = `${safePrefix}_${getFilenameStampWIB()}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
