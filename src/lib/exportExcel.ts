import * as XLSX from 'xlsx';
import type { WorkOrderRow } from '../types/app';
import {
  formatDateTimeWIB,
  formatDateWIB,
  formatOverdueDuration,
  getFilenameStampWIB,
  getOverdueDaysWIB,
} from './date';

export interface ExportColumnDef {
  key:
    | keyof Pick<
        WorkOrderRow,
        | 'ticketCode'
        | 'customerName'
        | 'phone1'
        | 'address'
        | 'area'
        | 'slotTime'
        | 'source'
        | 'serviceType'
        | 'contractor'
        | 'installer'
        | 'status'
        | 'scheduledAt'
        | 'updatedAt'
      >
    | 'overdueDays';
  label: string;
}

export function exportWorkOrdersToExcel(
  rows: WorkOrderRow[],
  columns: ExportColumnDef[],
  filenamePrefix = 'MoraJaws_TiketWO',
): void {
  const data = rows.map((row) => {
    const record: Record<string, string> = {};
    for (const col of columns) {
      if (col.key === 'overdueDays') {
        const days = getOverdueDaysWIB(row.scheduledAt, row.status);
        record[col.label] = formatOverdueDuration(days);
      } else if (col.key === 'scheduledAt') {
        record[col.label] = formatDateWIB(row.scheduledAt);
      } else if (col.key === 'updatedAt') {
        record[col.label] = formatDateTimeWIB(row.updatedAt);
      } else {
        const value = row[col.key];
        record[col.label] = value ? String(value) : '';
      }
    }
    return record;
  });

  const headers = columns.map((c) => c.label);
  const worksheet =
    data.length > 0
      ? XLSX.utils.json_to_sheet(data, { header: headers })
      : XLSX.utils.aoa_to_sheet([headers]);

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Tiket WO');

  const safePrefix = filenamePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(workbook, `${safePrefix}_${getFilenameStampWIB()}.xlsx`);
}
