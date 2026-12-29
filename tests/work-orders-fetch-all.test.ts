import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'esbuild';
import type { WorkOrderFilter, WorkOrderQueryResult } from '../src/types/app.js';

interface FakeQueryCall {
  from: number;
  to: number;
}

interface FakeBatchResponse {
  data: Array<Record<string, unknown>> | null;
  count: number | null;
  error: { message: string } | null;
}

function makeBaseFilter(overrides: Partial<WorkOrderFilter> = {}): WorkOrderFilter {
  return {
    search: '',
    status: 'SEMUA',
    dateFrom: '2026-12-28',
    dateTo: '2026-12-28',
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

function makeRawWo(index: number, idOverride?: string): Record<string, unknown> {
  const id = idOverride ?? `wo-${index}`;
  return {
    id,
    wo_number: `WO-${String(index).padStart(4, '0')}`,
    customer_id: `CUST-${index}`,
    customer_name: `Pelanggan ${index}`,
    phone1: '628123456789',
    street: 'Jl. Test',
    area: 'Jakarta',
    slot_time: '09:00-11:00',
    status: 'assigned',
    appointment_date: '2026-12-28',
    updated_at: '2026-12-28T02:00:00Z',
  };
}

function createSupabaseStubPlugin(): Plugin {
  const stubSource = `
export const isSupabaseConfigured = true;
export function getSupabaseClient() {
  const handler = globalThis.__fakeSupabaseHandler;
  const createChain = (table) => {
    let rangeCalled = false;
    let rangeFrom = 0;
    let rangeTo = 0;
    const chain = {
      select() { return chain; },
      order() { return chain; },
      gte() { return chain; },
      lte() { return chain; },
      lt() { return chain; },
      eq() { return chain; },
      neq() { return chain; },
      is() { return chain; },
      in() { return Promise.resolve({ data: [], error: null }); },
      or() { return chain; },
      range(from, to) {
        rangeCalled = true;
        rangeFrom = from;
        rangeTo = to;
        return chain;
      },
      then(resolve, reject) {
        const resPromise = rangeCalled
          ? handler(table, rangeFrom, rangeTo)
          : Promise.resolve({ data: [], error: null });
        return resPromise.then(resolve, reject);
      },
    };
    return chain;
  };
  return {
    from(table) {
      return createChain(table);
    },
    rpc() {
      return Promise.resolve({ data: [], error: null });
    },
  };
}
`;

  return {
    name: 'stub-supabase',
    setup(pluginBuild) {
      pluginBuild.onResolve({ filter: /^\.\/supabase$/ }, (args) => {
        if (args.importer.replace(/\\/g, '/').includes('/src/lib/')) {
          return { path: 'supabase-stub', namespace: 'supabase-stub' };
        }
        return null;
      });
      pluginBuild.onLoad({ filter: /.*/, namespace: 'supabase-stub' }, () => ({
        contents: stubSource,
        loader: 'ts',
      }));
    },
  };
}

async function runTests(): Promise<void> {
  const outFile = path.resolve('tests/.work-orders-fetch-all.tmp.mjs');
  await build({
    stdin: {
      contents: `export { fetchBatchedWorkOrders } from ${JSON.stringify(path.resolve('src/lib/workOrders.ts'))};`,
      resolveDir: path.resolve('.'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    plugins: [createSupabaseStubPlugin()],
    define: {
      'import.meta.env': '{}',
    },
  });

  try {
    const mod = (await import(pathToFileURL(outFile).href)) as {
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

    // Case 1: 0 baris
    {
      const calls: FakeQueryCall[] = [];
      const res = await mod.fetchBatchedWorkOrders<Record<string, unknown>>({
        batchSize: 500,
        fetchBatch: async (from, to) => {
          calls.push({ from, to });
          return { rows: [], total: 0, error: null };
        },
      });
      assert.equal(res.ok, true);
      assert.equal(res.error, null);
      assert.deepEqual(res.rows, []);
      assert.deepEqual(calls, [{ from: 0, to: 499 }]);
    }

    // Case 2: 1200 baris -> tidak memotong data diam-diam (3 batch penuh)
    {
      const calls: FakeQueryCall[] = [];
      const dataset = Array.from({ length: 1200 }, (_, i) => makeRawWo(i + 1));
      const res = await mod.fetchBatchedWorkOrders<Record<string, unknown>>({
        batchSize: 500,
        fetchBatch: async (from, to) => {
          calls.push({ from, to });
          return {
            rows: dataset.slice(from, to + 1),
            total: dataset.length,
            error: null,
          };
        },
      });
      assert.equal(res.ok, true);
      assert.equal(res.error, null);
      assert.equal(res.rows.length, 1200);
      assert.equal(res.rows[0]?.id, 'wo-1');
      assert.equal(res.rows[1199]?.id, 'wo-1200');
      assert.deepEqual(calls, [
        { from: 0, to: 499 },
        { from: 500, to: 999 },
        { from: 1000, to: 1499 },
      ]);
    }

    // Case 2b: deduplikasi berdasarkan id pada batch kedua
    {
      const calls: FakeQueryCall[] = [];
      const res = await mod.fetchBatchedWorkOrders<Record<string, unknown>>({
        batchSize: 500,
        fetchBatch: async (from, to) => {
          calls.push({ from, to });
          if (from === 0) {
            return {
              rows: Array.from({ length: 500 }, (_, i) => makeRawWo(i + 1)),
              total: 502,
              error: null,
            };
          }
          return {
            rows: [makeRawWo(500), makeRawWo(501)],
            total: 502,
            error: null,
          };
        },
      });
      assert.equal(res.ok, true);
      assert.equal(res.error, null);
      assert.equal(res.rows.length, 501);
      assert.equal(new Set(res.rows.map((r) => r.id)).size, 501);
      assert.deepEqual(calls, [
        { from: 0, to: 499 },
        { from: 500, to: 999 },
      ]);
    }

    // Case 3: error di batch kedua -> kembalikan error, tanpa data setengah
    {
      const calls: FakeQueryCall[] = [];
      const res = await mod.fetchBatchedWorkOrders<Record<string, unknown>>({
        batchSize: 500,
        fetchBatch: async (from, to) => {
          calls.push({ from, to });
          if (from === 0) {
            return {
              rows: Array.from({ length: 500 }, (_, i) => makeRawWo(i + 1)),
              total: 1200,
              error: null,
            };
          }
          return {
            rows: [],
            total: null,
            error: 'timeout batch 2',
          };
        },
      });
      assert.equal(res.ok, false);
      assert.deepEqual(res.rows, []);
      assert.match(res.error ?? '', /timeout batch 2/i);
      assert.deepEqual(calls, [
        { from: 0, to: 499 },
        { from: 500, to: 999 },
      ]);
    }
  } finally {
    await fs.rm(outFile, { force: true });
  }

  console.log('work-orders-fetch-all.test.ts: PASS');
}

await runTests();
