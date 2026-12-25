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

type MockTableResult = { data: unknown; error: { message: string } | null };

async function loadFetchBasecampsWithMock() {
  const outDir = path.resolve('.tmp-test-basecamp-mock');
  await fs.mkdir(outDir, { recursive: true });
  const entry = path.join(outDir, 'entry.ts');
  const outFile = path.join(outDir, 'bundle.mjs');
  const supabaseTarget = path.resolve('src/lib/supabase.ts');

  await fs.writeFile(
    entry,
    `
    export { fetchBasecamps } from ${JSON.stringify(path.resolve('src/lib/opsPrompt6.ts'))};
    export { __setMockTables } from 'virtual:mock-supabase';
    `,
    'utf8',
  );

  await build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    plugins: [
      {
        name: 'mock-supabase',
        setup(b) {
          b.onResolve({ filter: /^(virtual:mock-supabase|\.?\.\/supabase(\.ts)?)$/ }, (args) => {
            if (args.path === 'virtual:mock-supabase') {
              return { path: 'mock-supabase', namespace: 'mock' };
            }
            const resolved = path.resolve(args.resolveDir, args.path);
            if (resolved === supabaseTarget || `${resolved}.ts` === supabaseTarget) {
              return { path: 'mock-supabase', namespace: 'mock' };
            }
            return null;
          });
          b.onLoad({ filter: /^mock-supabase$/, namespace: 'mock' }, () => ({
            contents: `
              let tableResults = {};
              export const isSupabaseConfigured = true;
              export function __setMockTables(next) {
                tableResults = next;
              }
              export function getSupabaseClient() {
                return {
                  from(table) {
                    const result = tableResults[table] ?? { data: [], error: null };
                    const chain = {
                      select() { return chain; },
                      order() { return Promise.resolve(result); },
                    };
                    return chain;
                  },
                };
              }
            `,
            loader: 'js',
          }));
        },
      },
    ],
    define: {
      'import.meta.env': '{}',
      'import.meta.env.VITE_SUPABASE_URL': '"https://mock.supabase.local"',
      'import.meta.env.VITE_SUPABASE_ANON_KEY': '"mock-anon-key"',
      'import.meta.env.VITE_SUPABASE_QUOTA_COLUMN': '""',
    },
    logLevel: 'silent',
  });

  const mod = await import(`${pathToFileURL(outFile).href}?t=${Date.now()}`);
  await fs.rm(outDir, { recursive: true, force: true });
  return mod as {
    fetchBasecamps: typeof import('../src/lib/opsPrompt6').fetchBasecamps;
    __setMockTables: (next: Record<string, MockTableResult>) => void;
  };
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

  // 6a. Fail-closed Leader RBAC & null-user hardening
  const superadminUser = {
    ...leaderUser,
    id: 'sa-1',
    role: 'superadmin' as const,
    leaderScopes: [],
  };
  const dispatchUser = {
    ...leaderUser,
    id: 'dp-1',
    role: 'dispatch' as const,
    leaderScopes: [],
  };
  const leaderEmptyScope = { ...leaderUser, leaderScopes: [] };
  const leaderNoScopeProp = { ...leaderUser, leaderScopes: undefined };
  const leaderWildcardArea = {
    ...leaderUser,
    leaderScopes: [
      {
        leaderId: 'leader-1',
        contractorId: CT_ID,
        contractorName: 'PT Mora Mitra',
        area: '*',
      },
    ],
  };
  const leaderEmptyScopeArea = {
    ...leaderUser,
    leaderScopes: [
      {
        leaderId: 'leader-1',
        contractorId: CT_ID,
        contractorName: 'PT Mora Mitra',
        area: '',
      },
    ],
  };
  const leaderEmptyScopeContractor = {
    ...leaderUser,
    leaderScopes: [
      {
        leaderId: 'leader-1',
        contractorId: '',
        contractorName: 'PT Mora Mitra',
        area: 'Jakarta Selatan',
      },
    ],
  };

  // Unauthenticated / null user always denied (fail-closed)
  assert.equal(isOrderWithinLeaderScope(mappedWithLookup, null), false);
  assert.equal(isWorkOrderInChatScope(mappedWithLookup, null), false);

  // Empty / missing leaderScopes denied
  assert.equal(isOrderWithinLeaderScope(mappedWithLookup, leaderEmptyScope), false);
  assert.equal(isWorkOrderInChatScope(mappedWithLookup, leaderEmptyScope), false);
  assert.equal(isOrderWithinLeaderScope(mappedWithLookup, leaderNoScopeProp), false);
  assert.equal(isWorkOrderInChatScope(mappedWithLookup, leaderNoScopeProp), false);

  // Different contractor rejected even if display name matches scope
  assert.equal(
    isOrderWithinLeaderScope(
      { ...mappedWithLookup, contractorId: CT_OTHER_ID, contractor: 'PT Mora Mitra' },
      leaderUser,
    ),
    false,
  );
  assert.equal(
    isWorkOrderInChatScope(
      { ...mappedWithLookup, contractorId: CT_OTHER_ID, contractor: 'PT Mora Mitra' },
      leaderUser,
    ),
    false,
  );

  // Different area rejected
  assert.equal(
    isOrderWithinLeaderScope({ ...mappedWithLookup, area: 'Jakarta Utara' }, leaderUser),
    false,
  );
  assert.equal(
    isWorkOrderInChatScope({ ...mappedWithLookup, area: 'Jakarta Utara' }, leaderUser),
    false,
  );

  // Missing / blank contractorId rejected even when contractor text matches
  for (const badContractorId of [null, '', '   '] as const) {
    assert.equal(
      isOrderWithinLeaderScope(
        { ...mappedWithLookup, contractorId: badContractorId, contractor: 'PT Mora Mitra' },
        leaderUser,
      ),
      false,
    );
    assert.equal(
      isWorkOrderInChatScope(
        { ...mappedWithLookup, contractorId: badContractorId, contractor: 'PT Mora Mitra' },
        leaderUser,
      ),
      false,
    );
  }

  // Empty order area rejected on specific scope area and empty scope area
  for (const badArea of ['', '   ']) {
    assert.equal(
      isOrderWithinLeaderScope({ ...mappedWithLookup, area: badArea }, leaderUser),
      false,
    );
    assert.equal(
      isWorkOrderInChatScope({ ...mappedWithLookup, area: badArea }, leaderUser),
      false,
    );
    assert.equal(
      isOrderWithinLeaderScope({ ...mappedWithLookup, area: badArea }, leaderEmptyScopeArea),
      false,
    );
    assert.equal(
      isWorkOrderInChatScope({ ...mappedWithLookup, area: badArea }, leaderEmptyScopeArea),
      false,
    );
  }

  // Empty scope contractorId rejected
  assert.equal(isOrderWithinLeaderScope(mappedWithLookup, leaderEmptyScopeContractor), false);
  assert.equal(isWorkOrderInChatScope(mappedWithLookup, leaderEmptyScopeContractor), false);

  // Wildcard area '*' allows empty order area ONLY when contractorId is valid and matches
  assert.equal(
    isOrderWithinLeaderScope({ ...mappedWithLookup, area: '' }, leaderWildcardArea),
    true,
  );
  assert.equal(
    isWorkOrderInChatScope({ ...mappedWithLookup, area: '' }, leaderWildcardArea),
    true,
  );
  assert.equal(
    isOrderWithinLeaderScope(
      { ...mappedWithLookup, contractorId: null, area: '' },
      leaderWildcardArea,
    ),
    false,
  );
  assert.equal(
    isWorkOrderInChatScope(
      { ...mappedWithLookup, contractorId: CT_OTHER_ID, area: '' },
      leaderWildcardArea,
    ),
    false,
  );

  // Case-insensitive & trimmed valid match passes
  assert.equal(
    isOrderWithinLeaderScope(
      {
        ...mappedWithLookup,
        contractorId: `  ${CT_ID.toUpperCase()}  `,
        area: '  jakarta selatan ',
      },
      leaderUser,
    ),
    true,
  );
  assert.equal(
    isWorkOrderInChatScope(
      {
        ...mappedWithLookup,
        contractorId: `  ${CT_ID.toUpperCase()}  `,
        area: '  jakarta selatan ',
      },
      leaderUser,
    ),
    true,
  );

  // Superadmin & Dispatch preserve their respective feature policies
  assert.equal(
    isOrderWithinLeaderScope({ ...mappedWithLookup, contractorId: null, area: '' }, superadminUser),
    true,
  );
  assert.equal(
    isWorkOrderInChatScope({ ...mappedWithLookup, contractorId: null, area: '' }, superadminUser),
    true,
  );
  assert.equal(
    isOrderWithinLeaderScope(mappedWithLookup, dispatchUser),
    false,
    'Dispatch remains disallowed by leader-only scope guard',
  );
  assert.equal(
    isWorkOrderInChatScope({ ...mappedWithLookup, contractorId: null, area: '' }, dispatchUser),
    true,
    'Dispatch keeps full LiveChat access',
  );

  // 6c. Basecamp fetchBasecamps() relation error handling & Leader filtering
  const { fetchBasecamps, __setMockTables } = await loadFetchBasecampsWithMock();
  const sampleContractors = [
    { id: CT_ID, name: 'PT Mora Mitra' },
    { id: CT_OTHER_ID, name: 'PT Mitra Lain' },
  ];
  const sampleBasecamps = [
    {
      id: 'bc-1',
      name: 'Basecamp Selatan',
      contractor_id: CT_ID,
      area: 'Jakarta Selatan',
      active: true,
    },
    {
      id: 'bc-2',
      name: 'Basecamp Utara',
      contractor_id: CT_OTHER_ID,
      area: 'Jakarta Utara',
      active: true,
    },
  ];

  // Both queries succeed: relation mapped & Leader filter preserved
  __setMockTables({
    [SCHEMA_MAPPING.basecampsTable]: { data: sampleBasecamps, error: null },
    [SCHEMA_MAPPING.contractorsTable]: { data: sampleContractors, error: null },
  });
  const bcSuccessAdmin = await fetchBasecamps(superadminUser);
  assert.equal(bcSuccessAdmin.error, null);
  assert.equal(bcSuccessAdmin.basecamps.length, 2);
  assert.equal(bcSuccessAdmin.basecamps[0].contractorName, 'PT Mora Mitra');
  assert.equal(bcSuccessAdmin.basecamps[1].contractorName, 'PT Mitra Lain');

  const bcSuccessLeader = await fetchBasecamps(leaderUser);
  assert.equal(bcSuccessLeader.error, null);
  assert.equal(bcSuccessLeader.basecamps.length, 1);
  assert.equal(bcSuccessLeader.basecamps[0].id, 'bc-1');

  // Basecamp query fails -> explicit error, empty basecamps
  __setMockTables({
    [SCHEMA_MAPPING.basecampsTable]: { data: null, error: { message: 'basecamps query failed' } },
    [SCHEMA_MAPPING.contractorsTable]: { data: sampleContractors, error: null },
  });
  const bcFailRes = await fetchBasecamps(superadminUser);
  assert.equal(bcFailRes.error, 'basecamps query failed');
  assert.deepEqual(bcFailRes.basecamps, []);
  assert.equal(bcFailRes.contractors.length, 2);

  // Contractors query fails while basecamps has rows -> fail closed, empty arrays & explicit error
  __setMockTables({
    [SCHEMA_MAPPING.basecampsTable]: { data: sampleBasecamps, error: null },
    [SCHEMA_MAPPING.contractorsTable]: { data: null, error: { message: 'contractors query failed' } },
  });
  const ctFailRes = await fetchBasecamps(superadminUser);
  assert.equal(ctFailRes.error, 'contractors query failed');
  assert.deepEqual(ctFailRes.basecamps, []);
  assert.deepEqual(ctFailRes.contractors, []);

  // Both queries fail -> empty basecamps & contractors, explicit error
  __setMockTables({
    [SCHEMA_MAPPING.basecampsTable]: { data: null, error: { message: 'bc failed' } },
    [SCHEMA_MAPPING.contractorsTable]: { data: null, error: { message: 'ct failed' } },
  });
  const bothFailRes = await fetchBasecamps(superadminUser);
  assert.equal(bothFailRes.error, 'bc failed');
  assert.deepEqual(bothFailRes.basecamps, []);
  assert.deepEqual(bothFailRes.contractors, []);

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
