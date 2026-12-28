import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import {
  ACTIVE_REVISION_STATUSES,
  METRIC_COMPLETED_STATUSES,
  METRIC_IN_PROGRESS_STATUSES,
  METRIC_WAITING_STATUSES,
  NON_OVERDUE_STATUSES,
  UNASSIGNED_EXCLUDED_STATUSES,
  WAITING_VERIFICATION_STATUSES,
  WO_STATUS_VALUES,
  isWoStatus,
  normalizeWoStatusFilter,
} from '../src/lib/woStatus.ts';
import type { WorkOrderRow } from '../src/types/app.js';

const EXPECTED_ENUM = [
  'unassigned',
  'assigned',
  'on_progress',
  'waiting_verification',
  'revision',
  'done',
  'pending',
  'cancelled',
  'reschedule',
] as const;

const EXPECTED_ENUM_SET = new Set<string>(EXPECTED_ENUM);

function assertAllValidEnumValues(label: string, values: readonly string[]): void {
  assert.ok(values.length > 0, `${label} must not be empty`);
  for (const val of values) {
    assert.ok(
      EXPECTED_ENUM_SET.has(val),
      `${label} contains invalid wo_status enum value: ${JSON.stringify(val)}`,
    );
  }
}

async function listTsFiles(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listTsFiles(full)));
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      files.push(full);
    }
  }
  return files;
}

async function runTests(): Promise<void> {
  // 1. Exact enum list matches PostgreSQL wo_status
  assert.deepEqual([...WO_STATUS_VALUES], [...EXPECTED_ENUM]);

  // 2. Every shared status filter constant uses strictly valid enum values
  assertAllValidEnumValues('ACTIVE_REVISION_STATUSES', ACTIVE_REVISION_STATUSES);
  assertAllValidEnumValues('WAITING_VERIFICATION_STATUSES', WAITING_VERIFICATION_STATUSES);
  assertAllValidEnumValues('NON_OVERDUE_STATUSES', NON_OVERDUE_STATUSES);
  assertAllValidEnumValues('UNASSIGNED_EXCLUDED_STATUSES', UNASSIGNED_EXCLUDED_STATUSES);
  assertAllValidEnumValues('METRIC_WAITING_STATUSES', METRIC_WAITING_STATUSES);
  assertAllValidEnumValues('METRIC_IN_PROGRESS_STATUSES', METRIC_IN_PROGRESS_STATUSES);
  assertAllValidEnumValues('METRIC_COMPLETED_STATUSES', METRIC_COMPLETED_STATUSES);

  // Metric buckets should partition active/completed cleanly (no overlap)
  const metricSeen = new Set<string>();
  for (const s of [
    ...METRIC_WAITING_STATUSES,
    ...METRIC_IN_PROGRESS_STATUSES,
    ...METRIC_COMPLETED_STATUSES,
  ]) {
    assert.ok(!metricSeen.has(s), `Duplicate status across metric buckets: ${s}`);
    metricSeen.add(s);
  }

  // 3. Validator & normalizer accept exact enum values and reject non-enum strings
  for (const valid of EXPECTED_ENUM) {
    assert.equal(isWoStatus(valid), true, `Expected ${valid} to be valid`);
    assert.equal(normalizeWoStatusFilter(`  ${valid.toUpperCase()}  `), valid);
  }

  const invalidValues = [
    '',
    ' ',
    null,
    undefined,
    'Menunggu Verifikasi',
    'menunggu verifikasi',
    'Menunggu',
    'Proses',
    'proses',
    'Selesai',
    'selesai',
    'Overdue',
    'batal',
    'Batal',
    'canceled',
    'rejected',
    'need_revision',
    'returned',
    'revisi',
    'SEMUA',
    '__UNASSIGNED__',
  ];
  for (const bad of invalidValues) {
    assert.equal(isWoStatus(bad as string | null | undefined), false, `Should reject ${String(bad)}`);
    assert.equal(
      normalizeWoStatusFilter(bad as string | null | undefined),
      null,
      `Should normalize ${String(bad)} to null`,
    );
  }
  // Legacy DB value 'approved' is strictly rejected by isWoStatus, but normalized to 'done' for compatibility
  assert.equal(isWoStatus('approved'), false);
  assert.equal(normalizeWoStatusFilter('approved'), 'done');
  assert.equal(normalizeWoStatusFilter('  APPROVED  '), 'done');

  // 4. Static scan across src/ and api/: no ilike/like on status, no invalid literals in eq/neq/in on cols.status
  const filesToScan = [
    ...(await listTsFiles(path.resolve('src'))),
    ...(await listTsFiles(path.resolve('api'))),
  ];

  const forbiddenPatterns: Array<{ name: string; regex: RegExp }> = [
    { name: '.ilike(status, ...)', regex: /\.ilike\(\s*(?:cols\.status|['"]status['"])/ },
    { name: '.like(status, ...)', regex: /\.like\(\s*(?:cols\.status|['"]status['"])/ },
    {
      name: ".not(status, 'ilike'/'like', ...)",
      regex: /\.not\(\s*(?:cols\.status|['"]status['"])\s*,\s*['"](?:i?like)['"]/,
    },
    { name: 'status.ilike in .or()', regex: /(?:\$\{cols\.status\}|\bstatus)\.ilike\b/ },
    { name: 'status.like in .or()', regex: /(?:\$\{cols\.status\}|\bstatus)\.like\b/ },
  ];

  for (const filePath of filesToScan) {
    const rel = path.relative(process.cwd(), filePath);
    const content = await fs.readFile(filePath, 'utf8');
    for (const pat of forbiddenPatterns) {
      assert.equal(
        pat.regex.test(content),
        false,
        `Forbidden pattern "${pat.name}" found in ${rel}`,
      );
    }

    // Check literal .eq/.neq(cols.status, 'literal')
    const eqNeqMatches = content.matchAll(
      /\.(?:eq|neq)\(\s*cols\.status\s*,\s*['"]([^'"]+)['"]\s*\)/g,
    );
    for (const match of eqNeqMatches) {
      const literal = match[1];
      assert.ok(
        EXPECTED_ENUM_SET.has(literal),
        `Invalid wo_status literal "${literal}" in ${rel}`,
      );
    }
  }

  // 5. Verify ReportsPage woStatusOptions values are strictly enum values or __UNASSIGNED__
  const reportsContent = await fs.readFile(path.resolve('src/pages/ReportsPage.tsx'), 'utf8');
  const optionsBlock = reportsContent.match(/const woStatusOptions = useMemo\(\s*\(\) => \[([\s\S]*?)\]/);
  assert.ok(optionsBlock, 'Could not locate woStatusOptions in ReportsPage.tsx');
  const optionValues = [...optionsBlock[1].matchAll(/value:\s*'([^']+)'/g)].map((m) => m[1]);
  assert.ok(optionValues.length > 0, 'woStatusOptions should have values');
  for (const val of optionValues) {
    assert.ok(
      val === '__UNASSIGNED__' || EXPECTED_ENUM_SET.has(val),
      `ReportsPage woStatusOptions contains invalid wo_status value: ${val}`,
    );
  }

  // 6. Verify isRevisionWorkOrder preserves pre-Stage 1 definition
  const outFile = path.resolve('tests/.wo-status-enum.tmp.mjs');
  await build({
    stdin: {
      contents: `export { isRevisionWorkOrder } from ${JSON.stringify(path.resolve('src/lib/installerOps.ts'))};`,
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
      isRevisionWorkOrder: (order: WorkOrderRow) => boolean;
    };
    const makeWo = (status: string, raw: Record<string, unknown> = {}): WorkOrderRow => ({
      id: 'wo-1',
      ticketCode: 'WO-1',
      customerId: 'C-1',
      customerName: 'Test',
      phone1: '',
      phone2: '',
      phone3: '',
      address: '',
      streetAlt: '',
      clusterName: '',
      area: '',
      fdtCode: '',
      fatCode: '',
      slotTime: '',
      source: '',
      serviceType: '',
      contractor: '',
      installer: '',
      installerId: null,
      status,
      scheduledAt: null,
      updatedAt: null,
      raw,
    });

    assert.equal(mod.isRevisionWorkOrder(makeWo('revision')), true);
    assert.equal(mod.isRevisionWorkOrder(makeWo('rejected')), true);
    assert.equal(mod.isRevisionWorkOrder(makeWo('need_revision')), true);
    assert.equal(mod.isRevisionWorkOrder(makeWo('returned')), true);
    assert.equal(mod.isRevisionWorkOrder(makeWo('pending', { is_revision: true })), true);
    assert.equal(mod.isRevisionWorkOrder(makeWo('pending', { revision: true })), true);
    assert.equal(mod.isRevisionWorkOrder(makeWo('pending', { revision_count: 1 })), true);
    assert.equal(mod.isRevisionWorkOrder(makeWo('assigned')), false);
    assert.equal(mod.isRevisionWorkOrder(makeWo('on_progress')), false);
    assert.equal(mod.isRevisionWorkOrder(makeWo('done')), false);
    assert.equal(mod.isRevisionWorkOrder(makeWo('reschedule')), false);
  } finally {
    await fs.rm(outFile, { force: true });
  }

  console.log('wo-status-enum.test.ts: PASS');
}

await runTests();
