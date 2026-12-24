import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import type { VerificationRecord, WoReportRecord } from '../src/types/app.js';
import type { ReportSessionItem } from '../src/lib/reportSessions.js';

function makeReport(overrides: Partial<WoReportRecord> = {}): WoReportRecord {
  return {
    id: 'RPT-20261224-001',
    title: 'Laporan done',
    summary: 'Instalasi selesai dan redaman normal.',
    status: 'done',
    author: 'Teknisi Budi',
    createdAt: '2026-12-24T06:00:00Z',
    raw: {},
    ...overrides,
  };
}

function makeVerification(overrides: Partial<VerificationRecord> = {}): VerificationRecord {
  return {
    id: 'VER-001',
    woId: 'wo-1',
    reportId: 'RPT-20261224-001',
    decision: 'approve',
    resultStatus: 'Selesai',
    note: 'Foto dan OPM sesuai standar.',
    checklist: null,
    verifiedBy: 'disp-1',
    verifiedByName: 'Dispatch Sari',
    createdAt: '2026-12-24T08:00:00Z',
    raw: {},
    ...overrides,
  };
}

async function runTests(): Promise<void> {
  const outFile = path.resolve('tests/.history-report-sessions.tmp.mjs');
  await build({
    stdin: {
      contents: `
        export {
          buildReportSessions,
          getDefaultExpandedSessionKeys,
          getDispatchDecisionLabel,
        } from ${JSON.stringify(path.resolve('src/lib/reportSessions.ts'))};
      `,
      resolveDir: path.resolve('.'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
  });

  try {
    const mod = (await import(pathToFileURL(outFile).href)) as {
      buildReportSessions: (
        reports: WoReportRecord[],
        verifications: VerificationRecord[],
      ) => ReportSessionItem[];
      getDefaultExpandedSessionKeys: (sessions: ReportSessionItem[]) => Set<string>;
      getDispatchDecisionLabel: (decision: VerificationRecord['decision']) => 'Approve' | 'Revisi';
    };

    // 1. WO dengan Installer Report dan Dispatch Report pada satu sesi
    {
      const sessions = mod.buildReportSessions(
        [makeReport({ id: 'RPT-001', status: 'done', createdAt: '2026-12-24T06:00:00Z' })],
        [
          makeVerification({
            id: 'VER-1',
            reportId: 'RPT-001',
            decision: 'approve',
            createdAt: '2026-12-24T08:00:00Z',
          }),
        ],
      );
      assert.equal(sessions.length, 1, 'One report + matching verification must yield exactly 1 session');
      assert.equal(sessions[0].displayId, 'RPT-001');
      assert.equal(sessions[0].headerStatus, 'Approve');
      assert.equal(sessions[0].headerStatusSource, 'dispatch');
      assert.equal(sessions[0].installerReport?.id, 'RPT-001');
      assert.equal(sessions[0].dispatchReports.length, 1);
      assert.equal(sessions[0].sessionTimestamp, '2026-12-24T08:00:00Z');

      const expanded = mod.getDefaultExpandedSessionKeys(sessions);
      assert.deepEqual(Array.from(expanded), [sessions[0].sessionKey]);
    }

    // 2. WO dengan beberapa sesi report (diurutkan terbaru, default hanya sesi terbaru terbuka)
    {
      const sessions = mod.buildReportSessions(
        [
          makeReport({ id: 'RPT-OLD', status: 'pending', createdAt: '2026-12-20T05:00:00Z' }),
          makeReport({ id: 'RPT-NEW', status: 'done', createdAt: '2026-12-24T07:00:00Z' }),
        ],
        [
          makeVerification({
            id: 'VER-OLD',
            reportId: 'RPT-OLD',
            decision: 'revision',
            note: 'Perbaiki foto FAT.',
            createdAt: '2026-12-20T06:00:00Z',
          }),
          makeVerification({
            id: 'VER-NEW',
            reportId: 'RPT-NEW',
            decision: 'approve',
            note: 'Sudah sesuai.',
            createdAt: '2026-12-24T09:00:00Z',
          }),
        ],
      );
      assert.equal(sessions.length, 2, 'Distinct sessions must never merge');
      assert.equal(sessions[0].displayId, 'RPT-NEW');
      assert.equal(sessions[0].headerStatus, 'Approve');
      assert.equal(sessions[1].displayId, 'RPT-OLD');
      assert.equal(sessions[1].headerStatus, 'Revisi');

      const expanded = mod.getDefaultExpandedSessionKeys(sessions);
      assert.equal(expanded.size, 1, 'Only the newest session should be expanded by default');
      assert.ok(expanded.has('report:RPT-NEW'));
      assert.equal(expanded.has('report:RPT-OLD'), false);
    }

    // 3. WO yang hanya memiliki Installer Report
    {
      const sessions = mod.buildReportSessions(
        [makeReport({ id: 'RPT-INST-ONLY', status: 'pending', createdAt: '2026-12-23T10:00:00Z' })],
        [],
      );
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0].headerStatus, 'pending');
      assert.equal(sessions[0].headerStatusSource, 'installer');
      assert.equal(sessions[0].installerReport?.id, 'RPT-INST-ONLY');
      assert.equal(sessions[0].dispatchReports.length, 0);
    }

    // 4. WO yang hanya memiliki Dispatch Report (unmatched report_id & null report_id)
    {
      const sessions = mod.buildReportSessions(
        [],
        [
          makeVerification({
            id: 'VER-ORPHAN-A',
            reportId: 'RPT-MISSING-1',
            decision: 'revision',
            createdAt: '2026-12-22T10:00:00Z',
          }),
          makeVerification({
            id: 'VER-ORPHAN-B',
            reportId: 'RPT-MISSING-1',
            decision: 'approve',
            createdAt: '2026-12-22T11:00:00Z',
          }),
          // Dua verifikasi tanpa report_id dengan waktu & status identik TIDAK boleh digabung
          makeVerification({
            id: 'VER-NULL-1',
            reportId: null,
            decision: 'approve',
            createdAt: '2026-12-24T12:00:00Z',
          }),
          makeVerification({
            id: 'VER-NULL-2',
            reportId: '',
            decision: 'approve',
            createdAt: '2026-12-24T12:00:00Z',
          }),
        ],
      );
      assert.equal(sessions.length, 3, 'Same explicit report_id groups together; null/empty never merge');
      assert.equal(sessions[0].sessionKey, 'verification:VER-NULL-2');
      assert.equal(sessions[1].sessionKey, 'verification:VER-NULL-1');
      assert.equal(sessions[2].sessionKey, 'orphan-report:RPT-MISSING-1');
      assert.equal(sessions[2].displayId, 'RPT-MISSING-1');
      assert.equal(sessions[2].installerReport, null);
      assert.equal(sessions[2].dispatchReports.length, 2);
      assert.equal(sessions[2].headerStatus, 'Approve', 'Latest Dispatch decision must win');
    }

    // 5. Tidak boleh menggabungkan berdasarkan perkiraan waktu atau status yang sama
    {
      const sessions = mod.buildReportSessions(
        [makeReport({ id: 'RPT-TIME-1', status: 'done', createdAt: '2026-12-24T10:00:00Z' })],
        [
          makeVerification({
            id: 'VER-UNLINKED',
            reportId: null,
            decision: 'approve',
            resultStatus: 'done',
            createdAt: '2026-12-24T10:00:01Z',
          }),
        ],
      );
      assert.equal(sessions.length, 2, 'Null report_id must never merge by timestamp proximity');
    }

    // 6. WO tanpa History Report
    {
      const sessions = mod.buildReportSessions([], []);
      assert.equal(sessions.length, 0);
      assert.equal(mod.getDefaultExpandedSessionKeys(sessions).size, 0);
    }

    // 7. Beberapa verifikasi Dispatch untuk satu report_id tetap dalam satu accordion
    {
      const sessions = mod.buildReportSessions(
        [makeReport({ id: 'RPT-MULTI-VER', status: 'done', createdAt: '2026-12-21T08:00:00Z' })],
        [
          makeVerification({
            id: 'VER-FIRST',
            reportId: 'RPT-MULTI-VER',
            decision: 'revision',
            note: 'Revisi 1',
            createdAt: '2026-12-21T09:00:00Z',
          }),
          makeVerification({
            id: 'VER-SECOND',
            reportId: 'RPT-MULTI-VER',
            decision: 'approve',
            note: 'Approve final',
            createdAt: '2026-12-21T10:00:00Z',
          }),
        ],
      );
      assert.equal(sessions.length, 1);
      assert.equal(sessions[0].dispatchReports.length, 2);
      assert.equal(sessions[0].dispatchReports[0].id, 'VER-SECOND');
      assert.equal(sessions[0].dispatchReports[1].id, 'VER-FIRST');
      assert.equal(sessions[0].headerStatus, 'Approve');
    }

    // 8. Audit static wiring di seluruh halaman Detail WO & semua role
    const [panelSrc, verPageSrc, installerSrc, reportsPageSrc, detailPartsSrc] = await Promise.all([
      fs.readFile(path.resolve('src/components/WorkOrderSidePanel.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/pages/VerificationPage.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/components/installer/InstallerWoFlow.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/pages/ReportsPage.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/components/ticket/TicketDetailParts.tsx'), 'utf8'),
    ]);

    assert.ok(panelSrc.includes('<TicketReportsSection'), 'WorkOrderSidePanel must reuse TicketReportsSection');
    assert.ok(verPageSrc.includes('<TicketReportsSection'), 'VerificationPage must reuse TicketReportsSection');
    assert.ok(
      verPageSrc.includes('prefetchedReports={reports}') &&
        verPageSrc.includes('prefetchedVerifications={verifications}'),
      'VerificationPage must pass preloaded reports & verifications to avoid duplicate fetches',
    );
    assert.equal(
      verPageSrc.includes('Riwayat Verifikasi WO Ini'),
      false,
      'Old standalone Riwayat Verifikasi WO Ini section must be replaced',
    );
    assert.ok(installerSrc.includes('<TicketReportsSection'), 'InstallerWoFlow must reuse TicketReportsSection');
    assert.ok(reportsPageSrc.includes('<TicketReportsSection'), 'ReportsPage Detail WO drawer must reuse TicketReportsSection');

    assert.ok(detailPartsSrc.includes('buildReportSessions'), 'TicketReportsSection must use shared buildReportSessions');
    assert.ok(detailPartsSrc.includes('Installer Results'), 'Accordion must render Installer Results');
    assert.ok(detailPartsSrc.includes('Dispatch Results'), 'Accordion must render Dispatch Results');
    assert.equal(detailPartsSrc.includes('A. Report Installer'), false, 'Old A. Report Installer label must be removed');
    assert.equal(detailPartsSrc.includes('B. Report Dispatch'), false, 'Old B. Report Dispatch label must be removed');
    assert.equal(detailPartsSrc.includes('session.displayId'), false, 'Header must not expose UUID/displayId');
    assert.equal(detailPartsSrc.includes('Report #'), false, 'Header must not include Report # prefix or ID');

    console.log('history-report-sessions.test.ts: PASS');
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

await runTests();
