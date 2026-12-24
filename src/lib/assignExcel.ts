import * as XLSX from 'xlsx';
import type {
  AssignExcelPreviewRow,
  AssignMode,
  AssignResultRow,
  InstallerDirectoryItem,
  LeaveRecord,
  UserProfile,
  WorkOrderRow,
} from '../types/app';
import { cleanTextId } from './importWo';
import { extractIsoDateWIB, getFilenameStampWIB } from './date';
import {
  buildInstallerLoadKey,
  findApprovedLeaveForDate,
  getEffectiveQuota,
  isInstallerMatchingContractor,
  isOrderMatchingInstaller,
  isOrderWithinLeaderScope,
  isWoAssignableStatus,
} from './leaderOps';

export interface AssignExcelMapping {
  woNumber: number | null;
  installerEmail: number | null;
}

const FIELD_ALIASES: Record<keyof AssignExcelMapping, string[]> = {
  woNumber: [
    'wo number',
    'wo_number',
    'no wo',
    'nomor wo',
    'ticket_code',
    'kode tiket',
    'wonumber',
    'wo',
  ],
  installerEmail: [
    'email installer',
    'installer email',
    'installer_email',
    'email teknisi',
    'email',
    'installer',
  ],
};

function normalizeHeader(value: string): string {
  return value.trim().toLowerCase().replace(/[\s_-]+/g, ' ');
}

export function autoMapAssignColumns(headers: string[]): AssignExcelMapping {
  const normalized = headers.map(normalizeHeader);
  const used = new Set<number>();
  const mapping: AssignExcelMapping = {
    woNumber: null,
    installerEmail: null,
  };

  (Object.keys(FIELD_ALIASES) as Array<keyof AssignExcelMapping>).forEach((key) => {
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

export interface ParsedAssignDraft {
  rowNumber: number;
  woNumber: string;
  installerEmail: string;
  isDuplicate: boolean;
}

export function parseAssignDrafts(
  rawRows: string[][],
  mapping: AssignExcelMapping,
): ParsedAssignDraft[] {
  const seen = new Set<string>();

  return rawRows.map((cells, idx) => {
    const read = (colIdx: number | null) => {
      if (colIdx === null || colIdx < 0 || colIdx >= cells.length) return '';
      return cells[colIdx] ?? '';
    };

    const woNumber = cleanTextId(read(mapping.woNumber));
    const installerEmail = read(mapping.installerEmail).trim().toLowerCase();
    const key = woNumber.toLowerCase();
    const isDuplicate = Boolean(key && seen.has(key));
    if (key) seen.add(key);

    return {
      rowNumber: idx + 2,
      woNumber,
      installerEmail,
      isDuplicate,
    };
  });
}

export function canExecutePreviewRow(
  status: AssignExcelPreviewRow['previewStatus'],
): boolean {
  return status === 'ready' || status === 'leave_warning' || status === 'quota_override';
}

export function buildAssignPreviewRows(params: {
  drafts: ParsedAssignDraft[];
  matchedByNumber: Map<string, WorkOrderRow>;
  installers: InstallerDirectoryItem[];
  baseLoadMap: Map<string, number>;
  leaves: LeaveRecord[];
  defaultQuota: number;
  user: UserProfile | null;
  mode: AssignMode;
}): AssignExcelPreviewRow[] {
  const isSuperadmin = params.user?.role === 'superadmin';
  const installerByEmail = new Map<string, InstallerDirectoryItem>();
  for (const inst of params.installers) {
    if (inst.email) {
      installerByEmail.set(inst.email.trim().toLowerCase(), inst);
    }
  }

  // Hitung penambahan kumulatif beban selama pratinjau batch ini
  const pendingDelta = new Map<string, number>();

  return params.drafts.map((draft) => {
    const baseEmpty = {
      rowNumber: draft.rowNumber,
      woNumber: draft.woNumber,
      installerEmail: draft.installerEmail,
      matchedOrder: null as WorkOrderRow | null,
      matchedInstaller: null as InstallerDirectoryItem | null,
      appointmentDate: '',
      currentLoad: 0,
      projectedLoad: 0,
      effectiveQuota: params.defaultQuota,
      leaveRecord: null as LeaveRecord | null,
    };

    if (!draft.woNumber) {
      return {
        ...baseEmpty,
        previewStatus: 'missing_wo',
        message: 'WO Number kosong.',
      };
    }

    if (draft.isDuplicate) {
      return {
        ...baseEmpty,
        matchedOrder: params.matchedByNumber.get(draft.woNumber.toLowerCase()) ?? null,
        previewStatus: 'duplicate',
        message: 'WO Number duplikat di dalam file.',
      };
    }

    if (!draft.installerEmail) {
      return {
        ...baseEmpty,
        matchedOrder: params.matchedByNumber.get(draft.woNumber.toLowerCase()) ?? null,
        previewStatus: 'missing_email',
        message: 'Email installer kosong.',
      };
    }

    const order = params.matchedByNumber.get(draft.woNumber.toLowerCase()) ?? null;
    if (!order) {
      return {
        ...baseEmpty,
        previewStatus: 'not_found',
        message: 'WO Number tidak ditemukan di database.',
      };
    }

    const appointmentDate = extractIsoDateWIB(order.scheduledAt);
    if (!isWoAssignableStatus(order.status)) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        appointmentDate,
        previewStatus: 'locked_status',
        message: `Status "${order.status}" tidak boleh di-assign/reassign.`,
      };
    }

    if (!isOrderWithinLeaderScope(order, params.user)) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        appointmentDate,
        previewStatus: 'out_of_scope',
        message: `WO (${order.contractor || '-'} · ${order.area || '-'}) di luar scope leader Anda.`,
      };
    }

    const installer = installerByEmail.get(draft.installerEmail) ?? null;
    if (!installer) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        appointmentDate,
        previewStatus: 'installer_not_found',
        message: `Email installer "${draft.installerEmail}" tidak ditemukan dalam daftar.`,
      };
    }

    const effectiveQuota = getEffectiveQuota(installer, params.defaultQuota);
    const loadKey = appointmentDate
      ? buildInstallerLoadKey(installer.id, appointmentDate)
      : '';
    const currentLoad = loadKey ? params.baseLoadMap.get(loadKey) ?? 0 : 0;
    const leaveRecord = appointmentDate
      ? findApprovedLeaveForDate(installer.id, appointmentDate, params.leaves)
      : null;

    if (!installer.active) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        matchedInstaller: installer,
        appointmentDate,
        currentLoad,
        projectedLoad: currentLoad,
        effectiveQuota,
        leaveRecord,
        previewStatus: 'installer_inactive',
        message: 'Akun installer sedang nonaktif.',
      };
    }

    const orderContractorKey = order.contractorId?.trim() || order.contractor.trim();
    if (orderContractorKey && !isInstallerMatchingContractor(installer, orderContractorKey)) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        matchedInstaller: installer,
        appointmentDate,
        currentLoad,
        projectedLoad: currentLoad,
        effectiveQuota,
        leaveRecord,
        previewStatus: 'contractor_mismatch',
        message: `Kontraktor installer (${installer.contractorName || '-'}) berbeda dengan WO (${order.contractor || order.contractorId || '—'}).`,
      };
    }

    if (isOrderMatchingInstaller(order, installer)) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        matchedInstaller: installer,
        appointmentDate,
        currentLoad,
        projectedLoad: currentLoad,
        effectiveQuota,
        leaveRecord,
        previewStatus: 'same_installer',
        message: 'WO sudah ditugaskan ke installer ini.',
      };
    }

    const delta = loadKey ? pendingDelta.get(loadKey) ?? 0 : 0;
    const projectedLoad = currentLoad + delta + 1;
    const exceedsQuota = projectedLoad > effectiveQuota;

    if (exceedsQuota && !isSuperadmin) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        matchedInstaller: installer,
        appointmentDate,
        currentLoad,
        projectedLoad,
        effectiveQuota,
        leaveRecord,
        previewStatus: 'quota_full',
        message: `Kuota harian installer penuh (${projectedLoad}/${effectiveQuota} pada ${appointmentDate}).`,
      };
    }

    if (loadKey) {
      pendingDelta.set(loadKey, delta + 1);
    }

    if (leaveRecord) {
      const extraQuotaNote =
        exceedsQuota && isSuperadmin
          ? ` Juga melebihi kuota (${projectedLoad}/${effectiveQuota}, override superadmin).`
          : '';
      return {
        ...baseEmpty,
        matchedOrder: order,
        matchedInstaller: installer,
        appointmentDate,
        currentLoad,
        projectedLoad,
        effectiveQuota,
        leaveRecord,
        previewStatus: 'leave_warning',
        message: `Peringatan: Installer sedang cuti (${leaveRecord.kind}, ${leaveRecord.dateFrom} s.d. ${leaveRecord.dateTo}).${extraQuotaNote}`,
      };
    }

    if (exceedsQuota && isSuperadmin) {
      return {
        ...baseEmpty,
        matchedOrder: order,
        matchedInstaller: installer,
        appointmentDate,
        currentLoad,
        projectedLoad,
        effectiveQuota,
        leaveRecord,
        previewStatus: 'quota_override',
        message: `Melebihi kuota harian (${projectedLoad}/${effectiveQuota}). Superadmin diizinkan melewati batas.`,
      };
    }

    return {
      ...baseEmpty,
      matchedOrder: order,
      matchedInstaller: installer,
      appointmentDate,
      currentLoad,
      projectedLoad,
      effectiveQuota,
      leaveRecord,
      previewStatus: 'ready',
      message: params.mode === 'reassign' ? 'Siap di-reassign.' : 'Siap di-assign.',
    };
  });
}

export function downloadAssignTemplate(mode: AssignMode): void {
  const rows = [
    {
      'WO Number': 'WO-CONTOH-001',
      'email installer': 'installer@contoh.com',
    },
  ];
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  const label = mode === 'reassign' ? 'Reassign WO' : 'Assign WO';
  XLSX.utils.book_append_sheet(book, sheet, label);
  XLSX.writeFile(
    book,
    mode === 'reassign' ? 'Template_Reassign_WO.xlsx' : 'Template_Assign_WO.xlsx',
  );
}

export function exportAssignResults(results: AssignResultRow[], mode: AssignMode): void {
  const rows = results.map((r) => ({
    'WO Number': r.woNumber,
    'Tanggal Jadwal': r.appointmentDate || '-',
    'Installer Sebelumnya': r.previousInstaller || '-',
    'Installer Tujuan': r.installerName,
    'Email Installer': r.installerEmail,
    Hasil: r.ok ? 'Berhasil' : 'Gagal',
    Keterangan: r.error || (mode === 'reassign' ? 'Reassign tersimpan' : 'Assign tersimpan'),
  }));
  const sheet = XLSX.utils.json_to_sheet(rows);
  const book = XLSX.utils.book_new();
  const label = mode === 'reassign' ? 'Hasil Reassign' : 'Hasil Assign';
  XLSX.utils.book_append_sheet(book, sheet, label);
  XLSX.writeFile(
    book,
    `MoraJaws_${mode === 'reassign' ? 'Reassign' : 'Assign'}_Hasil_${getFilenameStampWIB()}.xlsx`,
  );
}
