import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import { ROLE_MENUS, findMenuByPath } from '../src/config/navigation.ts';
import type { ReportResultType, WorkOrderFilter } from '../src/types/app.js';

function makeBaseFilter(overrides: Partial<WorkOrderFilter> = {}): WorkOrderFilter {
  return {
    search: '',
    status: 'SEMUA',
    dateFrom: '2026-12-25',
    dateTo: '2026-12-25',
    contractor: '',
    area: '',
    slot: '',
    installer: '',
    sortBy: 'scheduledAt',
    sortDir: 'desc',
    page: 1,
    pageSize: 25,
    overdueOnly: false,
    reportResult: '',
    reportDateFrom: '',
    reportDateTo: '',
    ...overrides,
  };
}

async function runTests(): Promise<void> {
  // Bundle browser-oriented modules with stubbed import.meta.env for Node execution
  const outFile = path.resolve('tests/.report-result-kpi-parity.tmp.mjs');
  await build({
    stdin: {
      contents: `
        export * from ${JSON.stringify(path.resolve('src/lib/reportResultKpi.ts'))};
        export { resolveServerWorkOrderFilter, fetchBatchedWorkOrders } from ${JSON.stringify(path.resolve('src/lib/workOrders.ts'))};
        export { resolveStatusBadge } from ${JSON.stringify(path.resolve('src/components/ui/Badge.tsx'))};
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
    define: {
      'import.meta.env': '{}',
    },
  });

  try {
    const mod = await import(pathToFileURL(outFile).href);

    // 1. Badge token parity (zero hardcoded colors drift)
    for (const result of mod.REPORT_RESULT_VALUES as ReportResultType[]) {
      const badge = mod.resolveStatusBadge(result);
      assert.equal(
        mod.REPORT_RESULT_BADGE_VARIANT[result],
        badge.variant,
        `Varian Badge untuk "${result}" harus identik dengan resolveStatusBadge()`,
      );
    }
    assert.deepEqual(
      [...mod.REPORT_RESULT_VALUES],
      ['done', 'pending', 'cancel', 'reschedule'],
    );

    // 2. Leader tidak memiliki akses Tiket WO (installer unchanged)
    assert.equal(
      ROLE_MENUS.leader.some((m) => m.id === 'tiket_wo'),
      false,
      'Leader tidak boleh memiliki akses menu tiket_wo',
    );
    assert.equal(
      findMenuByPath('leader', '/tiket-wo?hasil=done&dari=2026-12-25&sampai=2026-12-25').id,
      'dashboard',
    );
    assert.equal(
      ROLE_MENUS.installer.some((m) => m.id === 'tiket_wo'),
      false,
      'Menu installer tidak boleh berubah',
    );
    const [dashboardPageSrc, kpiSectionSrc] = await Promise.all([
      fs.readFile(path.resolve('src/pages/DashboardPage.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/components/kpi/ReportResultKpiSection.tsx'), 'utf8'),
    ]);
    assert.match(dashboardPageSrc, /interactive=\{role !== 'leader'\}/);
    assert.match(kpiSectionSrc, /interactive\?:\s*boolean/);

    // 3. WIB period ranges (Hari Ini, 7 Hari = today + 6 prev, 30 Hari = today + 29 prev)
    const today = '2026-12-25';
    assert.deepEqual(mod.getReportPeriodRangeWIB('today', today), {
      from: '2026-12-25',
      to: '2026-12-25',
      label: 'Hari Ini',
    });
    assert.deepEqual(mod.getReportPeriodRangeWIB('7d', today), {
      from: '2026-12-19',
      to: '2026-12-25',
      label: '7 Hari',
    });
    assert.deepEqual(mod.getReportPeriodRangeWIB('30d', today), {
      from: '2026-11-26',
      to: '2026-12-25',
      label: '30 Hari',
    });

    // 4. URL parsing, round-trip, validation & chip labels
    const builtPath = mod.buildTiketWoReportPath('done', '2026-12-25', '2026-12-25');
    assert.equal(builtPath, '/tiket-wo?hasil=done&dari=2026-12-25&sampai=2026-12-25');
    assert.deepEqual(mod.parseReportFilterParams(builtPath.split('?')[1]), {
      result: 'done',
      from: '2026-12-25',
      to: '2026-12-25',
    });
    assert.equal(
      mod.formatReportResultChipValue('done', '2026-12-25', '2026-12-25', today),
      'Done · Hari Ini',
    );
    assert.equal(
      mod.formatReportResultChipValue('pending', '2026-12-19', '2026-12-25', today),
      'Pending · 7 Hari',
    );
    assert.equal(
      mod.formatReportResultChipValue('cancel', '2026-11-26', '2026-12-25', today),
      'Cancel · 30 Hari',
    );
    assert.equal(
      mod.formatReportResultChipValue('reschedule', '2026-12-10', '2026-12-15', today),
      'Reschedule · 10 Des 2026 s.d. 15 Des 2026',
    );

    // Invalid params must be rejected
    assert.equal(mod.parseReportFilterParams('hasil=approved&dari=2026-12-25&sampai=2026-12-25'), null);
    assert.equal(mod.parseReportFilterParams('hasil=done&dari=2026-02-30&sampai=2026-03-01'), null);
    assert.equal(mod.parseReportFilterParams('hasil=done&dari=2026-12-26&sampai=2026-12-25'), null);
    assert.equal(mod.parseReportFilterParams('hasil=done&dari=2026-12-25'), null);

    // 5. resolveServerWorkOrderFilter overrides default "aktif hari ini"
    const reportFilter = makeBaseFilter({
      dateFrom: '',
      dateTo: '',
      reportResult: 'done',
      reportDateFrom: '2026-12-25',
      reportDateTo: '2026-12-25',
    });
    const resolvedReport = mod.resolveServerWorkOrderFilter(reportFilter, true);
    assert.equal(resolvedReport.activeOnly, false);
    assert.equal(resolvedReport.overdueOnly, false);
    assert.equal(resolvedReport.reportResult, 'done');
    assert.equal(resolvedReport.reportDateFrom, '2026-12-25');
    assert.equal(resolvedReport.reportDateTo, '2026-12-25');

    // Removing report filter restores default aktif hari ini
    const restoredDefault = mod.resolveServerWorkOrderFilter(makeBaseFilter(), true);
    assert.equal(restoredDefault.activeOnly, true);
    assert.equal(restoredDefault.dateFrom, '2026-12-25');
    assert.equal(restoredDefault.dateTo, '2026-12-25');

    // 6. Latest report semantics + WIB boundary + soft-delete + tie-breaker
    const sampleWos = [
      { id: 'wo-1', deleted_at: null }, // pending yesterday -> done today (start of WIB day exact)
      { id: 'wo-2', deleted_at: null }, // done at 23:59:59.999 WIB today (included in today)
      { id: 'wo-3', deleted_at: null }, // cancel at 23:59:59.999 WIB yesterday (excluded from today, included in 7d)
      { id: 'wo-4', deleted_at: '2026-12-25T02:00:00Z' }, // soft-deleted (excluded everywhere)
      { id: 'wo-5', deleted_at: null }, // tie timestamp: id 'r-b' beats 'r-a' (reschedule beats pending)
      { id: 'wo-6', deleted_at: null }, // inside 30d only (2026-11-26 00:00:00 WIB)
      { id: 'wo-7', deleted_at: null }, // outside 30d (2026-11-25 23:59:59.999 WIB)
      { id: 'wo-8', deleted_at: null }, // done 2026-12-25 -> newer cancel 2026-12-26 00:00:00 WIB (latest is outside today)
    ];
    const sampleReports = [
      { id: 'r-1a', wo_id: 'wo-1', result: 'pending' as ReportResultType, created_at: '2026-12-24T05:00:00.000Z' },
      { id: 'r-1b', wo_id: 'wo-1', result: 'done' as ReportResultType, created_at: '2026-12-24T17:00:00.000Z' }, // 2026-12-25 00:00:00 WIB
      { id: 'r-2', wo_id: 'wo-2', result: 'done' as ReportResultType, created_at: '2026-12-25T16:59:59.999Z' }, // 2026-12-25 23:59:59.999 WIB
      { id: 'r-3', wo_id: 'wo-3', result: 'cancel' as ReportResultType, created_at: '2026-12-24T16:59:59.999Z' }, // 2026-12-24 23:59:59.999 WIB
      { id: 'r-4', wo_id: 'wo-4', result: 'done' as ReportResultType, created_at: '2026-12-25T01:00:00.000Z' }, // deleted WO
      { id: 'r-a', wo_id: 'wo-5', result: 'pending' as ReportResultType, created_at: '2026-12-25T03:00:00.000Z' },
      { id: 'r-b', wo_id: 'wo-5', result: 'reschedule' as ReportResultType, created_at: '2026-12-25T03:00:00.000Z' }, // tie -> id DESC wins
      { id: 'r-6', wo_id: 'wo-6', result: 'pending' as ReportResultType, created_at: '2026-11-25T17:00:00.000Z' }, // 2026-11-26 00:00:00 WIB
      { id: 'r-7', wo_id: 'wo-7', result: 'pending' as ReportResultType, created_at: '2026-11-25T16:59:59.999Z' }, // 2026-11-25 23:59:59.999 WIB
      { id: 'r-8a', wo_id: 'wo-8', result: 'done' as ReportResultType, created_at: '2026-12-25T04:00:00.000Z' },
      { id: 'r-8b', wo_id: 'wo-8', result: 'cancel' as ReportResultType, created_at: '2026-12-25T17:00:00.000Z' }, // 2026-12-26 00:00:00 WIB
    ];

    assert.deepEqual(
      mod.countLatestReportsInRangeWIB(sampleReports, sampleWos, '2026-12-25', '2026-12-25'),
      { done: 2, pending: 0, cancel: 0, reschedule: 1 },
    );
    assert.deepEqual(
      mod.countLatestReportsInRangeWIB(sampleReports, sampleWos, '2026-12-19', '2026-12-25'),
      { done: 2, pending: 0, cancel: 1, reschedule: 1 },
    );
    assert.deepEqual(
      mod.countLatestReportsInRangeWIB(sampleReports, sampleWos, '2026-11-26', '2026-12-25'),
      { done: 2, pending: 1, cancel: 1, reschedule: 1 },
    );

    // 7. Full parity: KPI Card count === Tiket WO pagination total === Batched Export count
    const largeWos = Array.from({ length: 100 }, (_, i) => ({
      id: `bulk-wo-${String(i + 1).padStart(3, '0')}`,
      deleted_at: i % 17 === 0 ? '2026-12-25T00:00:00Z' : null,
    }));
    const buckets: ReportResultType[] = ['done', 'pending', 'cancel', 'reschedule'];
    const largeReports = largeWos.flatMap((wo, idx) => {
      const olderResult = buckets[(idx + 1) % buckets.length];
      const latestResult = buckets[idx % buckets.length];
      return [
        {
          id: `rep-old-${idx}`,
          wo_id: wo.id,
          result: olderResult,
          created_at: '2026-12-24T08:00:00.000Z',
        },
        {
          id: `rep-new-${idx}`,
          wo_id: wo.id,
          result: latestResult,
          created_at: '2026-12-25T06:00:00.000Z',
        },
      ];
    });

    const periodRanges = [
      mod.getReportPeriodRangeWIB('today', today),
      mod.getReportPeriodRangeWIB('7d', today),
      mod.getReportPeriodRangeWIB('30d', today),
    ];

    for (const range of periodRanges) {
      const kpiCounts = mod.countLatestReportsInRangeWIB(
        largeReports,
        largeWos,
        range.from,
        range.to,
      );

      for (const bucket of buckets) {
        const matchingList = mod.filterLatestReportEntriesInRangeWIB(
          largeReports,
          largeWos,
          bucket,
          range.from,
          range.to,
        );

        // KPI count === list total
        assert.equal(
          kpiCounts[bucket],
          matchingList.length,
          `Jumlah KPI ${bucket} harus sama dengan total Tiket WO (${range.label})`,
        );

        // Unik per WO
        const uniqueWoIds = new Set(matchingList.map((item: { wo_id: string }) => item.wo_id));
        assert.equal(uniqueWoIds.size, matchingList.length);

        // Paginasi & batched export count === KPI count
        const exported = await mod.fetchBatchedWorkOrders({
          batchSize: 7,
          fetchBatch: async (from: number, to: number) => ({
            rows: matchingList.slice(from, to + 1),
            total: matchingList.length,
            error: null,
          }),
        });
        assert.equal(exported.ok, true);
        assert.equal(exported.rows.length, kpiCounts[bucket]);
      }
    }

    // 8. Static verification of SQL migration invariants
    const sqlText = await fs.readFile(
      path.resolve('supabase/migrations/20261225_latest_report_kpi_rpcs.sql'),
      'utf8',
    );
    assert.match(sqlText, /security_invoker\s*=\s*true/i);
    assert.match(sqlText, /SECURITY INVOKER/);
    assert.match(sqlText, /DISTINCT ON \(r\.wo_id\)/);
    assert.match(sqlText, /deleted_at IS NULL/);
    assert.match(sqlText, /Asia\/Jakarta/);
    assert.match(sqlText, /REVOKE ALL .* FROM PUBLIC, anon/i);
    assert.equal(/\bsubmitted_at\b/i.test(sqlText), false, 'SQL tidak boleh memakai kolom submitted_at');
  } finally {
    await fs.rm(outFile, { force: true });
  }

  console.log('report-result-kpi-parity.test.ts: PASS');
}

await runTests();
