import type { VerificationRecord, WoReportRecord } from '../types/app';

/**
 * Representasi satu sesi History Report WO yang menggabungkan:
 * - Satu Report Installer (bila tersedia)
 * - Nol, satu, atau beberapa Report Dispatch yang merujuk ke `report_id` yang sama
 *
 * Aturan pengelompokan ketat:
 * - Penggabungan HANYA berdasarkan kecocokan persis `verification.reportId === report.id`.
 * - Dilarang menggabungkan berdasarkan perkiraan waktu atau kesamaan status.
 * - Verifikasi tanpa `report_id` berdiri sendiri sebagai sesi Dispatch-only berdasarkan `verification.id`.
 */
export interface ReportSessionItem {
  /** Kunci stabil unik untuk React key dan state expand/collapse. */
  sessionKey: string;
  /** Identitas asli sesi dari database untuk ditampilkan sebagai `Report #[displayId]`. */
  displayId: string;
  /** True bila sesi berasal dari record Report Installer atau `report_id` eksplisit. */
  hasReportId: boolean;
  /** Status ringkas pada header: keputusan Dispatch terbaru bila sudah diverifikasi, selain itu status Installer. */
  headerStatus: string;
  /** Label sumber status header untuk keperluan aksesibilitas/pengujian. */
  headerStatusSource: 'dispatch' | 'installer' | 'none';
  /** Timestamp terbaru (ISO string) dalam sesi ini untuk header & pengurutan. */
  sessionTimestamp: string | null;
  /** Data Report Installer pada sesi ini (null bila hanya ada data Dispatch). */
  installerReport: WoReportRecord | null;
  /** Daftar Report Dispatch pada sesi ini, diurutkan terbaru lebih dulu. */
  dispatchReports: VerificationRecord[];
}

function parseTimestampMs(value: string | null | undefined): number {
  if (!value) return 0;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : 0;
}

function normalizeId(value: string | null | undefined): string {
  return typeof value === 'string' ? value.trim() : '';
}

export function getDispatchDecisionLabel(decision: VerificationRecord['decision']): 'Approve' | 'Revisi' {
  return decision === 'approve' ? 'Approve' : 'Revisi';
}

function pickLatestTimestamp(candidates: Array<string | null | undefined>): string | null {
  let bestIso: string | null = null;
  let bestMs = 0;

  for (const candidate of candidates) {
    if (!candidate) continue;
    const ms = parseTimestampMs(candidate);
    if (ms > 0 && ms >= bestMs) {
      bestMs = ms;
      bestIso = candidate;
    } else if (!bestIso && candidate.trim() !== '') {
      bestIso = candidate;
    }
  }

  return bestIso;
}

function sortVerificationsNewestFirst(items: VerificationRecord[]): VerificationRecord[] {
  return [...items].sort((a, b) => {
    const diff = parseTimestampMs(b.createdAt) - parseTimestampMs(a.createdAt);
    if (diff !== 0) return diff;
    return b.id.localeCompare(a.id);
  });
}

/**
 * Mengelompokkan `reports` (Installer) dan `verifications` (Dispatch)
 * menjadi daftar sesi report dengan penggabungan ketat berbasis `report_id`.
 */
export function buildReportSessions(
  reports: WoReportRecord[],
  verifications: VerificationRecord[],
): ReportSessionItem[] {
  const reportById = new Map<string, WoReportRecord>();
  const sessionOrderKeys: string[] = [];

  // 1. Daftarkan seluruh Report Installer sebagai anchor sesi utama (dedup by id)
  for (const rep of reports) {
    const id = normalizeId(rep.id);
    if (!id) continue;
    if (!reportById.has(id)) {
      reportById.set(id, rep);
      sessionOrderKeys.push(id);
    }
  }

  const verificationsByReportId = new Map<string, VerificationRecord[]>();
  const orphanVerificationsByReportId = new Map<string, VerificationRecord[]>();
  const standaloneVerifications: VerificationRecord[] = [];

  // 2. Pasangkan Verification STRICTLY berdasarkan `ver.reportId`
  for (const ver of verifications) {
    const refReportId = normalizeId(ver.reportId);
    if (!refReportId) {
      // Tidak punya report_id: JANGAN digabungkan dengan report atau verifikasi lain
      standaloneVerifications.push(ver);
      continue;
    }

    if (reportById.has(refReportId)) {
      const list = verificationsByReportId.get(refReportId) ?? [];
      list.push(ver);
      verificationsByReportId.set(refReportId, list);
    } else {
      // Punya report_id eksplisit namun report Installer belum/tidak tersedia (mis. RLS/terhapus)
      const list = orphanVerificationsByReportId.get(refReportId) ?? [];
      list.push(ver);
      orphanVerificationsByReportId.set(refReportId, list);
    }
  }

  const sessions: ReportSessionItem[] = [];

  // 3. Bangun sesi yang memiliki Report Installer (dengan atau tanpa Dispatch)
  for (const reportId of sessionOrderKeys) {
    const rep = reportById.get(reportId);
    if (!rep) continue;
    const matchedVers = sortVerificationsNewestFirst(verificationsByReportId.get(reportId) ?? []);
    const latestVer = matchedVers[0] ?? null;

    const headerStatus = latestVer
      ? getDispatchDecisionLabel(latestVer.decision)
      : (rep.status || '').trim();
    const headerStatusSource: ReportSessionItem['headerStatusSource'] = latestVer
      ? 'dispatch'
      : headerStatus
        ? 'installer'
        : 'none';

    const sessionTimestamp = pickLatestTimestamp([
      ...matchedVers.map((v) => v.createdAt),
      rep.createdAt,
    ]);

    sessions.push({
      sessionKey: `report:${reportId}`,
      displayId: reportId,
      hasReportId: true,
      headerStatus,
      headerStatusSource,
      sessionTimestamp,
      installerReport: rep,
      dispatchReports: matchedVers,
    });
  }

  // 4. Bangun sesi Dispatch-only yang memiliki `report_id` eksplisit namun tanpa row report
  for (const [orphanReportId, vers] of orphanVerificationsByReportId.entries()) {
    const sortedVers = sortVerificationsNewestFirst(vers);
    const latestVer = sortedVers[0] ?? null;
    sessions.push({
      sessionKey: `orphan-report:${orphanReportId}`,
      displayId: orphanReportId,
      hasReportId: true,
      headerStatus: latestVer ? getDispatchDecisionLabel(latestVer.decision) : '',
      headerStatusSource: latestVer ? 'dispatch' : 'none',
      sessionTimestamp: pickLatestTimestamp(sortedVers.map((v) => v.createdAt)),
      installerReport: null,
      dispatchReports: sortedVers,
    });
  }

  // 5. Bangun sesi standalone untuk setiap verifikasi tanpa `report_id`
  for (const ver of standaloneVerifications) {
    const verId = normalizeId(ver.id) || 'ver-unknown';
    sessions.push({
      sessionKey: `verification:${verId}`,
      displayId: verId,
      hasReportId: false,
      headerStatus: getDispatchDecisionLabel(ver.decision),
      headerStatusSource: 'dispatch',
      sessionTimestamp: ver.createdAt ?? null,
      installerReport: null,
      dispatchReports: [ver],
    });
  }

  // 6. Urutkan sesi berdasarkan waktu terbaru; tie-breaker deterministik berdasarkan sessionKey
  sessions.sort((a, b) => {
    const diff = parseTimestampMs(b.sessionTimestamp) - parseTimestampMs(a.sessionTimestamp);
    if (diff !== 0) return diff;
    return b.sessionKey.localeCompare(a.sessionKey);
  });

  return sessions;
}

/**
 * Mengembalikan kondisi awal accordion:
 * - 0 sesi -> kosong
 * - 1 atau lebih sesi -> hanya sesi paling baru (`sessions[0]`) yang terbuka.
 */
export function getDefaultExpandedSessionKeys(sessions: ReportSessionItem[]): Set<string> {
  if (sessions.length === 0) return new Set<string>();
  return new Set<string>([sessions[0].sessionKey]);
}
