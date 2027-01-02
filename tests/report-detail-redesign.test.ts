import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { WO_STATUS_LABELS, WO_STATUS_VALUES, type WoStatus } from '../src/lib/woStatus.ts';
import type { VerificationRecord, WoReportRecord } from '../src/types/app.js';

function makeReport(overrides: Partial<WoReportRecord> = {}): WoReportRecord {
  return {
    id: 'RPT-TEST-001',
    title: 'Laporan done',
    summary: 'Pemasangan selesai dengan redaman -18.5 dBm.',
    status: 'pending',
    author: 'Teknisi Andi',
    createdAt: '2026-12-28T04:30:00Z',
    raw: {},
    ...overrides,
  };
}

function makeVerification(overrides: Partial<VerificationRecord> = {}): VerificationRecord {
  return {
    id: 'VER-TEST-001',
    woId: 'wo-test-1',
    reportId: 'RPT-TEST-001',
    decision: 'approve',
    resultStatus: 'APPROVE',
    note: 'Foto FAT dan OPM sesuai standar MoraJaws.',
    checklist: null,
    verifiedBy: 'disp-1',
    verifiedByName: 'Dispatch Rina',
    createdAt: '2026-12-28T06:00:00Z',
    raw: {},
    ...overrides,
  };
}

async function runTests(): Promise<void> {
  const outFile = path.resolve('tests/.report-detail-redesign.tmp.mjs');
  await build({
    stdin: {
      contents: `
        export {
          WO_STATUS_GLASS_STYLES,
          WoStatusGlassBadge,
          resolveAuthoritativeWoStatus,
          TicketReportsSection,
        } from ${JSON.stringify(path.resolve('src/components/ticket/TicketDetailParts.tsx'))};
      `,
      resolveDir: path.resolve('.'),
      loader: 'tsx',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    define: {
      'import.meta.env': '{}',
    },
  });

  try {
    const mod = (await import(pathToFileURL(outFile).href)) as {
      WO_STATUS_GLASS_STYLES: Record<WoStatus, string>;
      WoStatusGlassBadge: React.ComponentType<{ status: WoStatus | null }>;
      resolveAuthoritativeWoStatus: (raw: string | null | undefined) => WoStatus | null;
      TicketReportsSection: React.ComponentType<{
        orderId: string;
        scrollRoot: HTMLElement | null;
        woStatus?: string | null;
        prefetchedReports?: WoReportRecord[];
        prefetchedVerifications?: VerificationRecord[];
        prefetchedLoading?: boolean;
        defaultInstallerName?: string;
      }>;
    };

    // 1. Exact 9 canonical WO statuses render with official labels & required colors (light aligned with Badge.tsx; dark preserved)
    const expectedPairs: Array<[WoStatus, string, RegExp]> = [
      ['unassigned', 'Unassigned', /slate-/i],
      ['assigned', 'Assigned', /^border-blue-.*bg-blue-.*text-blue-.*dark:border-indigo-/i],
      ['on_progress', 'Proses', /^border-teal-.*bg-teal-.*text-teal-.*dark:border-blue-/i],
      ['waiting_verification', 'Verifikasi', /^border-amber-.*bg-amber-.*text-amber-.*dark:border-\[#B588F0\]/i],
      ['revision', 'Revisi', /orange-/i],
      ['done', 'Done', /emerald-/i],
      ['pending', 'Pending', /amber-/i],
      ['cancelled', 'Cancelled', /red-/i],
      ['reschedule', 'Reschedule', /violet-/i],
    ];

    assert.equal(Object.keys(mod.WO_STATUS_GLASS_STYLES).length, 9);
    for (const [status, expectedLabel, colorPattern] of expectedPairs) {
      assert.equal(WO_STATUS_VALUES.includes(status), true);
      assert.equal(WO_STATUS_LABELS[status], expectedLabel);
      assert.equal(mod.resolveAuthoritativeWoStatus(status), status);
      const style = mod.WO_STATUS_GLASS_STYLES[status];
      assert.match(style, colorPattern, `Badge style for "${status}" must match expected palette`);
      if (status !== 'on_progress') {
        assert.doesNotMatch(style, /\b(?:cyan|teal)-/i, `Badge style for "${status}" must avoid cyan/teal`);
      }

      const html = renderToStaticMarkup(React.createElement(mod.WoStatusGlassBadge, { status }));
      assert.ok(html.includes(`data-wo-status="${status}"`), `Missing data-wo-status for ${status}`);
      assert.ok(html.includes(`>${expectedLabel}</span>`), `Missing label "${expectedLabel}" for ${status}`);
    }

    // 2. Legacy 'approved' normalizes to 'done'; invalid / APPROVE / verification_result rejected
    assert.equal(mod.resolveAuthoritativeWoStatus('approved'), 'done');
    assert.equal(mod.resolveAuthoritativeWoStatus('approve'), null);
    assert.equal(mod.resolveAuthoritativeWoStatus('APPROVE'), null);
    assert.equal(mod.resolveAuthoritativeWoStatus('verification_result'), null);
    assert.equal(mod.resolveAuthoritativeWoStatus('report_result'), null);
    assert.equal(mod.resolveAuthoritativeWoStatus('cancel'), null);
    assert.equal(mod.resolveAuthoritativeWoStatus(''), null);
    assert.equal(mod.resolveAuthoritativeWoStatus(null), null);

    // 3. Rendered Dispatch Results reflects ALL 9 authoritative WO statuses & stays separate from Installer report status
    for (const [status, expectedLabel] of expectedPairs) {
      const html = renderToStaticMarkup(
        React.createElement(mod.TicketReportsSection, {
          orderId: `wo-${status}`,
          scrollRoot: null,
          woStatus: status,
          prefetchedReports: [makeReport({ status: 'pending' })],
          prefetchedVerifications: [
            makeVerification({ decision: 'approve', resultStatus: 'APPROVE' }),
          ],
          prefetchedLoading: false,
        }),
      );

      // Left column Installer Results before right column Dispatch Results
      const installerIdx = html.indexOf('aria-label="Installer Results"');
      const dispatchIdx = html.indexOf('aria-label="Dispatch Results"');
      assert.ok(installerIdx > -1 && dispatchIdx > -1, 'Both panels must render');
      assert.ok(installerIdx < dispatchIdx, 'Installer Results must be left of Dispatch Results');

      // Installer report keeps its own status ('pending' -> 'Menunggu')
      const installerSlice = html.slice(installerIdx, dispatchIdx);
      assert.ok(installerSlice.includes('Hasil / Status'), 'Installer Results must show Hasil / Status');
      assert.ok(installerSlice.includes('Teknisi Andi'), 'Installer Results must show Nama Installer');
      assert.ok(installerSlice.includes('Pemasangan selesai'), 'Installer Results must show Summary / Remarks');
      assert.ok(installerSlice.includes('Waktu Kirim'), 'Installer Results must show Waktu Kirim');
      assert.ok(installerSlice.includes('Pending'), 'Installer status must remain separate from WO status');

      // Dispatch Results displays authoritative Status WO, NEVER "Hasil Verifikasi" or raw "APPROVE"
      const dispatchSlice = html.slice(dispatchIdx);
      assert.ok(dispatchSlice.includes('>Status WO<'), 'Dispatch Results must show Status WO label');
      assert.ok(
        dispatchSlice.includes(`data-wo-status="${status}"`),
        `Dispatch Results must render authoritative status "${status}"`,
      );
      assert.ok(
        dispatchSlice.includes(`>${expectedLabel}</span>`),
        `Dispatch Results must render label "${expectedLabel}"`,
      );
      assert.equal(dispatchSlice.includes('Hasil Verifikasi'), false, 'Old Hasil Verifikasi label must be removed');
      assert.equal(dispatchSlice.includes('APPROVE'), false, 'Raw APPROVE must not appear in Dispatch Results');
      assert.equal(dispatchSlice.includes('Result Status'), false, 'Result Status must not replace Status WO');
      assert.ok(dispatchSlice.includes('Dispatch Rina'), 'Dispatch Results must show Nama Dispatch');
      assert.ok(dispatchSlice.includes('Foto FAT dan OPM sesuai standar MoraJaws.'));
      assert.ok(dispatchSlice.includes('Waktu Keputusan'));
    }

    // 4. Empty Dispatch state (Installer reported, Dispatch not yet decided) — honest empty state, no fake name/note
    {
      const html = renderToStaticMarkup(
        React.createElement(mod.TicketReportsSection, {
          orderId: 'wo-waiting',
          scrollRoot: null,
          woStatus: 'waiting_verification',
          prefetchedReports: [makeReport({ status: 'done' })],
          prefetchedVerifications: [],
          prefetchedLoading: false,
        }),
      );
      const dispatchSlice = html.slice(html.indexOf('aria-label="Dispatch Results"'));
      assert.ok(dispatchSlice.includes('data-wo-status="waiting_verification"'));
      assert.ok(dispatchSlice.includes('>Verifikasi</span>'));
      assert.ok(dispatchSlice.includes('Belum ada keputusan Dispatch untuk sesi ini.'));
      assert.equal(dispatchSlice.includes('Dispatch Rina'), false);
    }

    // 5. Missing WO status renders 'Belum tersedia' instead of falling back to APPROVE/decision/report_result
    {
      const html = renderToStaticMarkup(
        React.createElement(mod.TicketReportsSection, {
          orderId: 'wo-unknown',
          scrollRoot: null,
          woStatus: null,
          prefetchedReports: [makeReport({ status: 'done' })],
          prefetchedVerifications: [makeVerification({ decision: 'approve', resultStatus: 'done' })],
          prefetchedLoading: false,
        }),
      );
      const dispatchSlice = html.slice(html.indexOf('aria-label="Dispatch Results"'));
      assert.ok(dispatchSlice.includes('Belum tersedia'));
      assert.equal(dispatchSlice.includes('data-wo-status='), false);
    }

    // 6. Multiple Dispatch records preserve audit history without duplicating current Status WO badge
    {
      const html = renderToStaticMarkup(
        React.createElement(mod.TicketReportsSection, {
          orderId: 'wo-multi',
          scrollRoot: null,
          woStatus: 'done',
          prefetchedReports: [makeReport({ id: 'RPT-M', status: 'done' })],
          prefetchedVerifications: [
            makeVerification({
              id: 'VER-OLD',
              reportId: 'RPT-M',
              decision: 'revision',
              note: 'Revisi awal foto buram.',
              verifiedByName: 'Dispatch Budi',
              createdAt: '2026-12-28T05:00:00Z',
            }),
            makeVerification({
              id: 'VER-NEW',
              reportId: 'RPT-M',
              decision: 'approve',
              note: 'Perbaikan sudah lengkap.',
              verifiedByName: 'Dispatch Sari',
              createdAt: '2026-12-28T07:00:00Z',
            }),
          ],
          prefetchedLoading: false,
        }),
      );
      const dispatchSlice = html.slice(html.indexOf('aria-label="Dispatch Results"'));
      assert.equal(
        (dispatchSlice.match(/data-wo-status="done"/g) ?? []).length,
        1,
        'Current Status WO badge must render once per session, not duplicated on historical rows',
      );
      assert.ok(dispatchSlice.includes('2 catatan'));
      assert.ok(dispatchSlice.includes('Riwayat Keputusan Sebelumnya'));
      assert.ok(dispatchSlice.includes('Dispatch Sari'));
      assert.ok(dispatchSlice.includes('Perbaikan sudah lengkap.'));
      assert.ok(dispatchSlice.includes('Dispatch Budi'));
      assert.ok(dispatchSlice.includes('Revisi awal foto buram.'));
    }

    // 7. Static wiring audit across all 4 callers & data source
    const [detailPartsSrc, detailsLibSrc, panelSrc, verPageSrc, installerSrc, reportsPageSrc] =
      await Promise.all([
        fs.readFile(path.resolve('src/components/ticket/TicketDetailParts.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/lib/workOrderDetails.ts'), 'utf8'),
        fs.readFile(path.resolve('src/components/WorkOrderSidePanel.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/pages/VerificationPage.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/components/installer/InstallerWoFlow.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/pages/ReportsPage.tsx'), 'utf8'),
      ]);

    assert.ok(detailPartsSrc.includes('@container'), 'Must use container query for responsive 2-col layout');
    assert.ok(detailPartsSrc.includes('@[420px]:grid-cols-2'), 'Must switch cleanly to 2 columns when readable');
    assert.ok(detailPartsSrc.includes('items-stretch'), 'Panels must stretch to equal visual height');
    assert.ok(detailPartsSrc.includes('#7135B5'), 'Must use MoraJaws purple palette');
    assert.ok(detailPartsSrc.includes('backdrop-blur-xl'), 'Must apply realistic glass backdrop blur');
    assert.equal(detailPartsSrc.includes('getDispatchDecisionLabel'), false, 'Dispatch Results must not call getDispatchDecisionLabel');
    const detailPartsCodeOnly = detailPartsSrc
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    assert.equal(detailPartsCodeOnly.includes('verification_result'), false);
    assert.equal(detailPartsCodeOnly.includes('report_result'), false);

    assert.ok(detailsLibSrc.includes('fetchWoAuthoritativeStatus'));
    assert.ok(detailsLibSrc.includes('SCHEMA_MAPPING.woColumns.status'));
    assert.ok(detailsLibSrc.includes('SCHEMA_MAPPING.workOrdersTable'));

    assert.ok(panelSrc.includes('woStatus={displayOrder.status}'));
    assert.ok(verPageSrc.includes('woStatus={selectedItem.order.status}'));
    assert.ok(installerSrc.includes('woStatus={order.status}'));
    assert.ok(reportsPageSrc.includes('woStatus={selectedWo.status}'));
    assert.equal(reportsPageSrc.includes('layout="stacked"'), false, 'ReportsPage drawer should use responsive horizontal layout');

    console.log('report-detail-redesign.test.ts: PASS');
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

await runTests();
