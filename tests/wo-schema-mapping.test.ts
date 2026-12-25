import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

async function loadModules() {
  const outDir = path.resolve('.tmp-test-wo-schema');
  await fs.mkdir(outDir, { recursive: true });
  const entry = path.join(outDir, 'entry.ts');
  const outFile = path.join(outDir, 'bundle.mjs');

  await fs.writeFile(
    entry,
    `
    export { SCHEMA_MAPPING } from ${JSON.stringify(path.resolve('src/lib/schema.ts'))};
    export { mapWorkOrderRow } from ${JSON.stringify(path.resolve('src/lib/workOrders.ts'))};
    export { applyWoRelationNames, isUuidLike } from ${JSON.stringify(path.resolve('src/lib/woRelations.ts'))};
    export { isOrderWithinLeaderScope, isWoUnassigned } from ${JSON.stringify(path.resolve('src/lib/leaderOps.ts'))};
    export { isWorkOrderInChatScope } from ${JSON.stringify(path.resolve('src/lib/chatScope.ts'))};
    `,
    'utf8',
  );

  await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    define: {
      'import.meta.env': '{}',
      'import.meta.env.VITE_SUPABASE_URL': '""',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '""',
      'import.meta.env.VITE_SUPABASE_QUOTA_COLUMN': '""',
    },
    logLevel: 'silent',
  });

  const mod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
  await fs.rm(outDir, { recursive: true, force: true });
  return mod as typeof import('../src/lib/schema') &
    typeof import('../src/lib/workOrders') &
    typeof import('../src/lib/woRelations') &
    typeof import('../src/lib/leaderOps') &
    typeof import('../src/lib/chatScope');
}

async function main() {
  const {
    SCHEMA_MAPPING,
    mapWorkOrderRow,
    applyWoRelationNames,
    isUuidLike,
    isOrderWithinLeaderScope,
    isWoUnassigned,
    isWorkOrderInChatScope,
  } = await loadModules();

  const CT_ID = '11111111-1111-4111-8111-111111111111';
  const CT_OTHER_ID = '22222222-2222-4222-8222-222222222222';
  const INST_ID = '33333333-3333-4333-8333-333333333333';

  // 1. SCHEMA_MAPPING contract
  const woColKeys = Object.keys(SCHEMA_MAPPING.woColumns);
  assert.equal(SCHEMA_MAPPING.woColumns.contractorId, 'contractor_id');
  assert.equal(SCHEMA_MAPPING.woColumns.installerId, 'installer_id');
  assert.equal(woColKeys.includes('contractor'), false, 'Legacy contractor column must be removed');
  assert.equal(woColKeys.includes('installer'), false, 'Legacy installer column must be removed');
  assert.equal(SCHEMA_MAPPING.basecampsTable, 'basecamps', 'basecamps table reference must be preserved');

  // 2. mapWorkOrderRow ignores legacy text fields and uses FK IDs + lookup maps
  const rawRow: Record<string, unknown> = {
    id: 'wo-1',
    wo_number: 'WO-001',
    customer_name: 'Pelanggan A',
    area: 'Jakarta Selatan',
    contractor_id: CT_ID,
    installer_id: INST_ID,
    // Legacy text fields must NOT be trusted/read by mapper
    contractor: 'LEGACY_CONTRACTOR_SHOULD_BE_IGNORED',
    installer: 'LEGACY_INSTALLER_SHOULD_BE_IGNORED',
    status: 'assigned',
    appointment_date: '2026-12-24',
  };

  const mappedWithoutLookup = mapWorkOrderRow(rawRow);
  assert.equal(mappedWithoutLookup.contractorId, CT_ID);
  assert.equal(mappedWithoutLookup.installerId, INST_ID);
  assert.equal(mappedWithoutLookup.contractor, '');
  assert.equal(mappedWithoutLookup.installer, '');

  const lookups = {
    contractorNames: new Map([[CT_ID, 'PT Mora Mitra']]),
    profileNames: new Map([[INST_ID, 'Budi Teknisi']]),
  };
  const mappedWithLookup = mapWorkOrderRow(rawRow, lookups);
  assert.equal(mappedWithLookup.contractorId, CT_ID);
  assert.equal(mappedWithLookup.contractor, 'PT Mora Mitra');
  assert.equal(mappedWithLookup.installerId, INST_ID);
  assert.equal(mappedWithLookup.installer, 'Budi Teknisi');

  // 3. Embedded relation fallback support
  const embeddedRow = mapWorkOrderRow({
    id: 'wo-2',
    wo_number: 'WO-002',
    contractor_id: CT_ID,
    installer_id: INST_ID,
    contractors: { name: 'PT Embedded' },
    profiles: { full_name: 'Siti Embedded', email: 'siti@test.local' },
    status: 'on_progress',
  });
  assert.equal(embeddedRow.contractor, 'PT Embedded');
  assert.equal(embeddedRow.installer, 'Siti Embedded');

  // 4. applyWoRelationNames preserves row count and raw IDs when relation missing
  const missingRelRow = mapWorkOrderRow({
    id: 'wo-3',
    wo_number: 'WO-003',
    contractor_id: CT_OTHER_ID,
    installer_id: null,
    status: 'unassigned',
  });
  const hydratedList = applyWoRelationNames([mappedWithoutLookup, missingRelRow], lookups);
  assert.equal(hydratedList.length, 2);
  assert.equal(hydratedList[0].contractor, 'PT Mora Mitra');
  assert.equal(hydratedList[0].installer, 'Budi Teknisi');
  assert.equal(hydratedList[1].contractorId, CT_OTHER_ID);
  assert.equal(hydratedList[1].contractor, '');
  assert.equal(hydratedList[1].installerId, null);
  assert.equal(hydratedList[1].installer, '');

  // 5. isWoUnassigned checks strictly installerId
  assert.equal(isWoUnassigned(missingRelRow), true);
  assert.equal(
    isWoUnassigned({ ...missingRelRow, installerId: null, installer: '—' }),
    true,
    'Display fallback dash must not mark WO as assigned',
  );
  assert.equal(isWoUnassigned(mappedWithLookup), false);

  // 6. Leader scope checks match by contractorId even when resolved name is empty
  const leaderUser = {
    id: 'leader-1',
    email: 'leader@test.local',
    fullName: 'Leader Test',
    role: 'leader' as const,
    active: true,
    mustChangePassword: false,
    contractorId: CT_ID,
    contractorName: 'PT Mora Mitra',
    quota: null,
    leaderScopes: [
      {
        leaderId: 'leader-1',
        contractorId: CT_ID,
        contractorName: 'PT Mora Mitra',
        area: 'Jakarta Selatan',
      },
    ],
  };
  assert.equal(isOrderWithinLeaderScope(mappedWithoutLookup, leaderUser), true);
  assert.equal(
    isOrderWithinLeaderScope({ ...mappedWithoutLookup, contractorId: CT_OTHER_ID, contractor: '' }, leaderUser),
    false,
  );
  assert.equal(isWorkOrderInChatScope(mappedWithoutLookup, leaderUser), true);
  assert.equal(
    isWorkOrderInChatScope({ ...mappedWithoutLookup, contractorId: CT_OTHER_ID, contractor: '' }, leaderUser),
    false,
  );

  // 6b. Strict installer ownership in isWorkOrderInChatScope (no text fallback)
  const installerUser = {
    id: INST_ID,
    email: 'budi@test.local',
    fullName: 'Budi Teknisi',
    role: 'installer' as const,
    active: true,
    mustChangePassword: false,
    contractorId: CT_ID,
    contractorName: 'PT Mora Mitra',
    quota: null,
  };
  assert.equal(isWorkOrderInChatScope(mappedWithLookup, installerUser), true);
  assert.equal(
    isWorkOrderInChatScope(
      { ...mappedWithLookup, installerId: INST_ID.toUpperCase() },
      installerUser,
    ),
    true,
    'UUID comparison for installerId should be case-insensitive',
  );
  assert.equal(
    isWorkOrderInChatScope(
      { ...mappedWithLookup, installerId: null, installer: 'Budi Teknisi' },
      installerUser,
    ),
    false,
    'Installer chat scope must NOT fall back to display name when installerId is null',
  );
  assert.equal(
    isWorkOrderInChatScope(
      { ...mappedWithLookup, installerId: null, installer: 'budi@test.local' },
      installerUser,
    ),
    false,
    'Installer chat scope must NOT fall back to email when installerId is null',
  );

  // 7. isUuidLike
  assert.equal(isUuidLike(CT_ID), true);
  assert.equal(isUuidLike('PT Mora Mitra'), false);
  assert.equal(isUuidLike(''), false);

  // 8. Recursive static safeguard across src/ and api/
  async function walkCodeFiles(dir: string): Promise<string[]> {
    const entries = await fs.readdir(dir, { withFileTypes: true });
    const out: string[] = [];
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        out.push(...(await walkCodeFiles(full)));
      } else if (/\.(ts|tsx)$/.test(entry.name)) {
        out.push(full);
      }
    }
    return out;
  }

  const allCodeFiles = [
    ...(await walkCodeFiles(path.resolve('src'))),
    ...(await walkCodeFiles(path.resolve('api'))),
  ];
  for (const abs of allCodeFiles) {
    const content = await fs.readFile(abs, 'utf8');
    const rel = path.relative(path.resolve('.'), abs);
    assert.equal(
      /\b(cols|woColumns)\.(contractor|installer)\b/.test(content),
      false,
      `Found legacy column reference in ${rel}`,
    );
  }

  // 9. Post-audit regression safeguards
  const [
    woRelationsSrc,
    workOrdersSrc,
    opsPrompt6Src,
    chatConvSrc,
    verifOpsSrc,
    reportsSlaSrc,
    dashboardSrc,
    reportsPageSrc,
    assignWsSrc,
  ] = await Promise.all([
    fs.readFile(path.resolve('src/lib/woRelations.ts'), 'utf8'),
    fs.readFile(path.resolve('src/lib/workOrders.ts'), 'utf8'),
    fs.readFile(path.resolve('src/lib/opsPrompt6.ts'), 'utf8'),
    fs.readFile(path.resolve('src/lib/chatConversationsApi.ts'), 'utf8'),
    fs.readFile(path.resolve('src/lib/verificationOps.ts'), 'utf8'),
    fs.readFile(path.resolve('src/lib/reportsAndSla.ts'), 'utf8'),
    fs.readFile(path.resolve('src/pages/DashboardPage.tsx'), 'utf8'),
    fs.readFile(path.resolve('src/pages/ReportsPage.tsx'), 'utf8'),
    fs.readFile(path.resolve('src/components/AssignmentWorkspace.tsx'), 'utf8'),
  ]);

  assert.equal(woRelationsSrc.includes('.limit(50)'), false, 'findRelationIdsForSearch must not cap results at 50');
  assert.equal(woRelationsSrc.includes('export async function fetchWorkOrderRawRowsByIdsChunked'), true);
  assert.equal(
    /runOverdueCount\(true\)/.test(workOrdersSrc),
    true,
    'fetchDashboardMetrics must retry overdue query with plain DATE format',
  );
  assert.equal(opsPrompt6Src.includes('woIds.slice(0, 200)'), false, 'Map evidence WO lookup must not truncate at 200');
  assert.equal(opsPrompt6Src.includes('fetchWorkOrderRawRowsByIdsChunked'), true);
  assert.equal(chatConvSrc.includes('fetchWorkOrderRawRowsByIdsChunked'), true);
  assert.equal(verifOpsSrc.includes('fetchWorkOrderRawRowsByIdsChunked'), true);
  assert.equal(reportsSlaSrc.includes('fetchWorkOrderRawRowsByIdsChunked'), true);
  assert.equal(dashboardSrc.includes('status=proses'), false, 'Dashboard KPI link must not use invalid status=proses');
  assert.equal(dashboardSrc.includes('status=on_progress'), true);
  assert.equal(
    reportsPageSrc.includes('!isWoUnassigned(r) || isWoCancelled(r.status)'),
    true,
    'Reports export __UNASSIGNED__ filter must match server rule',
  );
  assert.equal(
    assignWsSrc.includes('${wo.contractor}'),
    true,
    'AssignmentWorkspace search must include wo.contractor',
  );

  console.log('wo-schema-mapping.test.ts: PASS');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
