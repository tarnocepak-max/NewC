import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import {
  formatTodayLabelWIB,
  getMsUntilNextMidnightWIB,
} from '../src/lib/date.ts';
import type { WorkOrderFilter } from '../src/types/app.js';

function makeBaseFilter(overrides: Partial<WorkOrderFilter> = {}): WorkOrderFilter {
  return {
    search: '',
    status: 'SEMUA',
    dateFrom: '2026-12-24',
    dateTo: '2026-12-24',
    contractor: '',
    area: '',
    slot: '',
    installer: '',
    sortBy: 'scheduledAt',
    sortDir: 'desc',
    page: 1,
    pageSize: 25,
    overdueOnly: false,
    ...overrides,
  };
}

async function runTests(): Promise<void> {
  // 1. formatTodayLabelWIB
  assert.equal(formatTodayLabelWIB('2026-12-24'), 'Hari ini, 24 Des 2026');
  assert.equal(formatTodayLabelWIB('2027-01-01'), 'Hari ini, 01 Jan 2027');

  // 2. getMsUntilNextMidnightWIB (00:00:00+07:00 rollover)
  // 2026-12-24T16:59:00Z === 2026-12-24 23:59:00 WIB -> 60s left
  assert.equal(
    getMsUntilNextMidnightWIB(new Date('2026-12-24T16:59:00.000Z')),
    60_000,
  );
  // 2026-12-24T17:00:00Z === 2026-12-25 00:00:00 WIB -> 24h until 2026-12-26 00:00 WIB
  assert.equal(
    getMsUntilNextMidnightWIB(new Date('2026-12-24T17:00:00.000Z')),
    86_400_000,
  );
  // 2026-12-24T05:00:00Z === 2026-12-24 12:00:00 WIB -> 12h left
  assert.equal(
    getMsUntilNextMidnightWIB(new Date('2026-12-24T05:00:00.000Z')),
    43_200_000,
  );

  // Bundle workOrders.ts with stubbed import.meta.env for Node execution
  const outFile = path.resolve('tests/.tiket-wo-today-filter.tmp.mjs');
  await build({
    stdin: {
      contents: `export { resolveServerWorkOrderFilter, fetchBatchedWorkOrders } from ${JSON.stringify(path.resolve('src/lib/workOrders.ts'))};`,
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
    const mod = (await import(pathToFileURL(outFile).href)) as {
      resolveServerWorkOrderFilter: (
        filter: WorkOrderFilter,
        todayActiveMode: boolean,
      ) => WorkOrderFilter;
      fetchBatchedWorkOrders: <T>(params: {
        batchSize?: number;
        fetchBatch: (
          from: number,
          to: number,
          batchIndex: number,
        ) => Promise<{ rows: T[]; total: number | null; error: string | null }>;
        onProgress?: (loaded: number, total: number) => void;
      }) => Promise<{ ok: boolean; rows: T[]; error: string | null }>;
    };

    // 3. resolveServerWorkOrderFilter: Overdue / non-todayActive callers stay untouched
    const overdueFilter = makeBaseFilter({
      dateFrom: '',
      dateTo: '',
      overdueOnly: true,
      search: 'WO-123',
    });
    assert.deepEqual(
      mod.resolveServerWorkOrderFilter(overdueFilter, false),
      overdueFilter,
    );

    // 4. Default today + activeOnly when status is SEMUA and no search
    const defaultToday = mod.resolveServerWorkOrderFilter(makeBaseFilter(), true);
    assert.equal(defaultToday.dateFrom, '2026-12-24');
    assert.equal(defaultToday.dateTo, '2026-12-24');
    assert.equal(defaultToday.activeOnly, true);

    // 5. Other date still hides approved & cancelled unless explicit status selected
    const otherDate = mod.resolveServerWorkOrderFilter(
      makeBaseFilter({ dateFrom: '2026-12-20', dateTo: '2026-12-20' }),
      true,
    );
    assert.equal(otherDate.dateFrom, '2026-12-20');
    assert.equal(otherDate.dateTo, '2026-12-20');
    assert.equal(otherDate.activeOnly, true);

    // 6. Explicit status 'approved' or 'cancelled' disables activeOnly exclusion
    const explicitApproved = mod.resolveServerWorkOrderFilter(
      makeBaseFilter({ status: 'approved' }),
      true,
    );
    assert.equal(explicitApproved.activeOnly, false);
    assert.equal(explicitApproved.status, 'approved');

    const explicitCancelled = mod.resolveServerWorkOrderFilter(
      makeBaseFilter({ status: 'cancelled', dateFrom: '2026-12-20', dateTo: '2026-12-20' }),
      true,
    );
    assert.equal(explicitCancelled.activeOnly, false);
    assert.equal(explicitCancelled.status, 'cancelled');
    assert.equal(explicitCancelled.dateFrom, '2026-12-20');

    // 7. Search relaxes date bounds and default activeOnly across all dates & statuses
    const searchAll = mod.resolveServerWorkOrderFilter(
      makeBaseFilter({ search: 'WO-999' }),
      true,
    );
    assert.equal(searchAll.dateFrom, '');
    assert.equal(searchAll.dateTo, '');
    assert.equal(searchAll.activeOnly, false);
    assert.equal(searchAll.search, 'WO-999');

    // Search + explicit status still respects explicit status
    const searchExplicit = mod.resolveServerWorkOrderFilter(
      makeBaseFilter({ search: 'WO-999', status: 'cancelled' }),
      true,
    );
    assert.equal(searchExplicit.dateFrom, '');
    assert.equal(searchExplicit.dateTo, '');
    assert.equal(searchExplicit.activeOnly, false);
    assert.equal(searchExplicit.status, 'cancelled');

    // 8. fetchBatchedWorkOrders multi-batch success (120 rows, batchSize 50)
    const allItems = Array.from({ length: 120 }, (_, i) => `WO-${i + 1}`);
    const progressCalls: Array<[number, number]> = [];
    const batchRanges: Array<[number, number, number]> = [];

    const successRes = await mod.fetchBatchedWorkOrders({
      batchSize: 50,
      onProgress: (loaded, total) => progressCalls.push([loaded, total]),
      fetchBatch: async (from, to, idx) => {
        batchRanges.push([from, to, idx]);
        return {
          rows: allItems.slice(from, to + 1),
          total: allItems.length,
          error: null,
        };
      },
    });
    assert.equal(successRes.ok, true);
    assert.equal(successRes.error, null);
    assert.equal(successRes.rows.length, 120);
    assert.deepEqual(batchRanges, [
      [0, 49, 1],
      [50, 99, 2],
      [100, 149, 3],
    ]);
    assert.deepEqual(progressCalls, [
      [50, 120],
      [100, 120],
      [120, 120],
    ]);

    // 9. fetchBatchedWorkOrders fail-fast when a middle batch fails
    const failRes = await mod.fetchBatchedWorkOrders({
      batchSize: 50,
      fetchBatch: async (from, to, idx) => {
        if (idx === 2) {
          return { rows: [], total: null, error: 'koneksi terputus' };
        }
        return {
          rows: allItems.slice(from, to + 1),
          total: allItems.length,
          error: null,
        };
      },
    });
    assert.equal(failRes.ok, false);
    assert.deepEqual(failRes.rows, []);
    assert.match(failRes.error ?? '', /tahap 2/i);
    assert.match(failRes.error ?? '', /koneksi terputus/i);

    // 10. fetchBatchedWorkOrders empty result
    const emptyRes = await mod.fetchBatchedWorkOrders({
      batchSize: 50,
      fetchBatch: async () => ({ rows: [], total: 0, error: null }),
    });
    assert.equal(emptyRes.ok, true);
    assert.deepEqual(emptyRes.rows, []);
    assert.equal(emptyRes.error, null);
  } finally {
    await fs.rm(outFile, { force: true });
  }

  console.log('tiket-wo-today-filter.test.ts: PASS');
}

await runTests();
