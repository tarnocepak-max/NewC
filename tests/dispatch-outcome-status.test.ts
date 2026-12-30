import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import {
  ASSIGN_EXCLUDED_STATUSES,
  DISPATCH_OUTCOME_LABELS,
  DISPATCH_OUTCOME_VALUES,
  INSTALLER_FINISHED_STATUSES,
  INSTALLER_TODAY_EXCLUDED_STATUSES,
  NON_OVERDUE_STATUSES,
  WO_STATUS_LABELS,
  WO_STATUS_VALUES,
  isDispatchOutcome,
  isWoStatus,
  normalizeDispatchOutcome,
  normalizeWoStatusFilter,
} from '../src/lib/woStatus.ts';
import { isOverdueStatusFinal } from '../src/lib/date.ts';
import type { WorkOrderFilter } from '../src/types/app.js';

function makeBaseFilter(overrides: Partial<WorkOrderFilter> = {}): WorkOrderFilter {
  return {
    search: '',
    status: 'SEMUA',
    dateFrom: '2026-12-29',
    dateTo: '2026-12-29',
    contractor: '',
    area: '',
    slot: '',
    installer: '',
    sortBy: 'scheduledAt',
    sortDir: 'desc',
    page: 1,
    pageSize: 25,
    overdueOnly: false,
    dispatchOutcome: '',
    decisionDateFrom: '',
    decisionDateTo: '',
    reportResult: '',
    reportDateFrom: '',
    reportDateTo: '',
    ...overrides,
  };
}

async function runTests(): Promise<void> {
  const outFile = path.resolve('tests/.dispatch-outcome-status.tmp.mjs');
  await build({
    stdin: {
      contents: `
        export * from ${JSON.stringify(path.resolve('src/lib/reportResultKpi.ts'))};
        export { resolveServerWorkOrderFilter } from ${JSON.stringify(path.resolve('src/lib/workOrders.ts'))};
        export { resolveStatusBadge } from ${JSON.stringify(path.resolve('src/components/ui/Badge.tsx'))};
        export {
          canInteractWithDispatchOutcome,
          isDispatchOutcomeDropdownEnabled,
          getDispatchOutcomeOptionId,
          getDispatchOutcomeActiveDescendantId,
          resolveDispatchOutcomeKeyAction,
        } from ${JSON.stringify(path.resolve('src/components/verification/DispatchOutcomeDropdown.tsx'))};
        export { isWoAssignableStatus, isWoCompleted, isWoReschedule } from ${JSON.stringify(path.resolve('src/lib/leaderOps.ts'))};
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

    // 1. Exact 9 canonical WO statuses and UI labels
    assert.deepEqual(
      [...WO_STATUS_VALUES],
      [
        'unassigned',
        'assigned',
        'on_progress',
        'waiting_verification',
        'revision',
        'done',
        'pending',
        'cancelled',
        'reschedule',
      ],
    );
    assert.deepEqual(
      WO_STATUS_VALUES.map((v) => WO_STATUS_LABELS[v]),
      [
        'Unassigned',
        'Assigned',
        'Proses',
        'Verifikasi',
        'Revisi',
        'Done',
        'Pending',
        'Cancelled',
        'Reschedule',
      ],
    );
    assert.equal(Object.values(WO_STATUS_LABELS).includes('Approved' as never), false);

    // 2. Legacy 'approved' normalizes to 'done' and never renders 'Approved' label
    assert.equal(isWoStatus('approved'), false);
    assert.equal(normalizeWoStatusFilter('approved'), 'done');
    assert.equal(mod.resolveStatusBadge('approved').label, 'Done');
    assert.equal(mod.resolveStatusBadge('done').label, 'Done');
    assert.equal(mod.resolveStatusBadge('reschedule').label, 'Reschedule');
    // VerificationDecision 'approve' label must stay untouched
    assert.equal(mod.resolveStatusBadge('approve').label, 'Approve');
    assert.equal(mod.isWoCompleted('done'), true);
    assert.equal(mod.isWoCompleted('approved'), true);

    // 3. 'reschedule' operational semantics
    assert.equal(isWoStatus('reschedule'), true);
    assert.equal(normalizeWoStatusFilter('reschedule'), 'reschedule');
    assert.equal(mod.isWoReschedule('reschedule'), true);
    // Assignable, NOT permanently overdue-excluded, NOT installer-finished
    assert.equal(ASSIGN_EXCLUDED_STATUSES.includes('reschedule'), false);
    assert.equal(mod.isWoAssignableStatus('reschedule'), true);
    assert.equal(NON_OVERDUE_STATUSES.includes('reschedule'), false);
    assert.equal(isOverdueStatusFinal('reschedule'), false);
    assert.equal(INSTALLER_FINISHED_STATUSES.includes('reschedule'), false);
    assert.equal(INSTALLER_TODAY_EXCLUDED_STATUSES.includes('reschedule'), false);
    // waiting_verification, done, cancelled are excluded from overdue/assign and are installer-finished
    for (const s of ['done', 'cancelled', 'waiting_verification'] as const) {
      assert.equal(NON_OVERDUE_STATUSES.includes(s), true);
      assert.equal(isOverdueStatusFinal(s), true);
      assert.equal(ASSIGN_EXCLUDED_STATUSES.includes(s), true);
      assert.equal(mod.isWoAssignableStatus(s), false);
      assert.equal(INSTALLER_FINISHED_STATUSES.includes(s), true);
    }

    // 4. Role restriction helper: ONLY dispatch and superadmin may interact
    assert.equal(mod.canInteractWithDispatchOutcome('dispatch'), true);
    assert.equal(mod.canInteractWithDispatchOutcome('superadmin'), true);
    assert.equal(mod.canInteractWithDispatchOutcome('leader'), false);
    assert.equal(mod.canInteractWithDispatchOutcome('installer'), false);
    assert.equal(mod.canInteractWithDispatchOutcome(null), false);
    assert.equal(mod.canInteractWithDispatchOutcome(undefined), false);

    // 5. Dropdown activation rules
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'dispatch',
        decision: 'approve',
        qcChecklistComplete: true,
        loading: false,
        saving: false,
        unavailable: false,
      }),
      true,
    );
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'superadmin',
        decision: 'approve',
        qcChecklistComplete: true,
      }),
      true,
    );
    // Disabled if checklist incomplete
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'dispatch',
        decision: 'approve',
        qcChecklistComplete: false,
      }),
      false,
    );
    // Disabled if decision is revision
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'dispatch',
        decision: 'revision',
        qcChecklistComplete: true,
      }),
      false,
    );
    // Disabled during loading / saving / unavailable
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'dispatch',
        decision: 'approve',
        qcChecklistComplete: true,
        loading: true,
      }),
      false,
    );
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'dispatch',
        decision: 'approve',
        qcChecklistComplete: true,
        saving: true,
      }),
      false,
    );
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'dispatch',
        decision: 'approve',
        qcChecklistComplete: true,
        unavailable: true,
      }),
      false,
    );
    // Disabled for leader/installer even with checklist complete & approve
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'leader',
        decision: 'approve',
        qcChecklistComplete: true,
      }),
      false,
    );
    assert.equal(
      mod.isDispatchOutcomeDropdownEnabled({
        role: 'installer',
        decision: 'approve',
        qcChecklistComplete: true,
      }),
      false,
    );

    // 6. All 4 Dispatch outcomes are valid and map 1:1 to work_orders.status
    assert.deepEqual([...DISPATCH_OUTCOME_VALUES], ['done', 'pending', 'cancelled', 'reschedule']);
    for (const outcome of DISPATCH_OUTCOME_VALUES) {
      assert.equal(isDispatchOutcome(outcome), true);
      assert.equal(normalizeDispatchOutcome(outcome), outcome);
      assert.equal(isWoStatus(outcome), true);
      assert.equal(WO_STATUS_LABELS[outcome], DISPATCH_OUTCOME_LABELS[outcome]);
    }
    assert.equal(isDispatchOutcome('approved'), false);
    assert.equal(normalizeDispatchOutcome('approved'), null);
    assert.equal(isDispatchOutcome('cancel'), false);
    assert.equal(normalizeDispatchOutcome('cancel'), null);

    // 7. Dispatch outcome KPI counting: one WO once, latest decided_at in WIB range, soft-deleted excluded
    const sampleWos = [
      { id: 'wo-1', deleted_at: null },
      { id: 'wo-2', deleted_at: null },
      { id: 'wo-3', deleted_at: null },
      { id: 'wo-4', deleted_at: '2026-12-29T02:00:00Z' }, // soft-deleted
      { id: 'wo-5', deleted_at: null },
    ];
    const sampleOutcomes = [
      // wo-1: pending then changed to done inside 2026-12-29 WIB -> counts ONCE as done
      { id: 'o-1a', wo_id: 'wo-1', outcome: 'pending', decided_at: '2026-12-28T17:00:00.000Z' }, // 2026-12-29 00:00:00 WIB
      { id: 'o-1b', wo_id: 'wo-1', outcome: 'done', decided_at: '2026-12-29T05:00:00.000Z' }, // 2026-12-29 12:00:00 WIB
      // wo-2: exact end of 2026-12-29 WIB
      { id: 'o-2', wo_id: 'wo-2', outcome: 'cancelled', decided_at: '2026-12-29T16:59:59.999Z' }, // 2026-12-29 23:59:59.999 WIB
      // wo-3: 1ms before 2026-12-29 WIB (should NOT be counted in 2026-12-29, SHOULD be in 7d)
      { id: 'o-3', wo_id: 'wo-3', outcome: 'reschedule', decided_at: '2026-12-28T16:59:59.999Z' }, // 2026-12-28 23:59:59.999 WIB
      // wo-4: deleted WO -> excluded everywhere
      { id: 'o-4', wo_id: 'wo-4', outcome: 'done', decided_at: '2026-12-29T03:00:00.000Z' },
      // wo-5: tie timestamp -> higher id wins ('o-5b' > 'o-5a')
      { id: 'o-5a', wo_id: 'wo-5', outcome: 'pending', decided_at: '2026-12-29T06:00:00.000Z' },
      { id: 'o-5b', wo_id: 'wo-5', outcome: 'reschedule', decided_at: '2026-12-29T06:00:00.000Z' },
    ];
    const todayCounts = mod.countDispatchOutcomesInRangeWIB(sampleOutcomes, sampleWos, '2026-12-29', '2026-12-29');
    assert.deepEqual(todayCounts, { done: 1, pending: 0, cancelled: 1, reschedule: 1 });
    assert.equal(
      mod.filterDispatchOutcomesInRangeWIB(sampleOutcomes, sampleWos, 'done', '2026-12-29', '2026-12-29').length,
      todayCounts.done,
    );
    const weekCounts = mod.countDispatchOutcomesInRangeWIB(sampleOutcomes, sampleWos, '2026-12-23', '2026-12-29');
    assert.deepEqual(weekCounts, { done: 1, pending: 0, cancelled: 1, reschedule: 2 });

    // 8. Click-through URL parser/builder parity + legacy report params still work
    const builtDispatchUrl = mod.buildTiketWoDispatchOutcomePath('cancelled', '2026-12-29', '2026-12-29');
    assert.equal(
      builtDispatchUrl,
      '/tiket-wo?dispatch_outcome=cancelled&decision_from=2026-12-29&decision_to=2026-12-29',
    );
    assert.deepEqual(mod.parseDispatchOutcomeFilterParams(builtDispatchUrl.split('?')[1]), {
      outcome: 'cancelled',
      from: '2026-12-29',
      to: '2026-12-29',
    });
    assert.equal(
      mod.parseDispatchOutcomeFilterParams('dispatch_outcome=approved&decision_from=2026-12-29&decision_to=2026-12-29'),
      null,
    );
    assert.equal(
      mod.formatDispatchOutcomeChipValue('reschedule', '2026-12-29', '2026-12-29', '2026-12-29'),
      'Reschedule · Hari Ini',
    );

    const resolvedDispatch = mod.resolveServerWorkOrderFilter(
      makeBaseFilter({
        dispatchOutcome: 'done',
        decisionDateFrom: '2026-12-29',
        decisionDateTo: '2026-12-29',
      }),
      true,
    );
    assert.equal(resolvedDispatch.activeOnly, false);
    assert.equal(resolvedDispatch.overdueOnly, false);

    // 9. Static checks on SQL migrations (additive, FOR UPDATE, role check 42501, append-only, WIB, no backfill invention)
    const mig01 = await fs.readFile(
      path.resolve('supabase/migrations/20261229_01_wo_status_enum_add_values.sql'),
      'utf8',
    );
    assert.match(mig01, /ADD VALUE IF NOT EXISTS 'done'/i);
    assert.match(mig01, /ADD VALUE IF NOT EXISTS 'reschedule'/i);
    assert.doesNotMatch(mig01, /DROP TYPE public\.wo_status/i);

    const mig02 = await fs.readFile(
      path.resolve('supabase/migrations/20261229_02_dispatch_outcomes_and_kpi_rpcs.sql'),
      'utf8',
    );
    assert.match(mig02, /CREATE TABLE IF NOT EXISTS public\.wo_dispatch_outcomes/i);
    assert.match(mig02, /ENABLE ROW LEVEL SECURITY/i);
    assert.match(mig02, /FOR UPDATE/i);
    assert.match(mig02, /42501/);
    assert.match(mig02, /auth\.uid\(\)/i);
    assert.match(mig02, /now\(\)/i);
    assert.match(mig02, /Asia\/Jakarta/);
    assert.match(mig02, /REVOKE INSERT, UPDATE, DELETE(?:, TRUNCATE)? ON (?:TABLE )?public\.wo_dispatch_outcomes/i);
    assert.match(mig02, /get_dispatch_outcome_kpi_counts/i);
    assert.match(mig02, /get_wos_by_dispatch_outcome/i);
    // Ensure KPI RPC does NOT pull from reports.result or work_orders.updated_at
    const kpiFnMatch = mig02.match(/CREATE OR REPLACE FUNCTION public\.get_dispatch_outcome_kpi_counts[\s\S]*?\$\$;/i);
    assert.ok(kpiFnMatch, 'get_dispatch_outcome_kpi_counts SQL body must exist');
    assert.doesNotMatch(kpiFnMatch[0], /reports\.result/i);
    assert.doesNotMatch(kpiFnMatch[0], /updated_at/i);

    // Ensure verify_report uses actual public.verifications.dispatch_id (not verified_by)
    const mig03 = await fs.readFile(
      path.resolve('supabase/migrations/20261229_03_fix_verify_report_dispatch_id.sql'),
      'utf8',
    );
    const verifyInsert02 = mig02.match(/INSERT INTO public\.verifications\s*\([\s\S]*?\)\s*VALUES\s*\([\s\S]*?\)/i);
    assert.ok(verifyInsert02, 'verify_report INSERT into public.verifications must exist in mig02');
    assert.match(verifyInsert02[0], /\bdispatch_id\b/);
    assert.doesNotMatch(verifyInsert02[0], /\bverified_by\b/);

    const verifyInsert03 = mig03.match(/INSERT INTO public\.verifications\s*\([\s\S]*?\)\s*VALUES\s*\([\s\S]*?\)/i);
    assert.ok(verifyInsert03, 'verify_report INSERT into public.verifications must exist in mig03');
    assert.match(verifyInsert03[0], /\bdispatch_id\b/);
    assert.doesNotMatch(verifyInsert03[0], /\bverified_by\b/);
    assert.match(mig03, /FOR UPDATE/i);
    assert.match(mig03, /42501/);
    assert.match(mig03, /auth\.uid\(\)/i);

    const adminUsersSrc = await fs.readFile(path.resolve('api/admin-users.ts'), 'utf8');
    assert.match(
      adminUsersSrc,
      /table:\s*'verifications',\s*column:\s*'dispatch_id'/,
      'admin-users.ts must check verifications.dispatch_id',
    );
    assert.doesNotMatch(
      adminUsersSrc,
      /table:\s*'verifications',\s*column:\s*'verified_by'/,
      'admin-users.ts must not reference non-existent verifications.verified_by',
    );

    // 10. Glassmorphism dropdown must NOT use cyan or teal classes
    const dropdownSrc = await fs.readFile(
      path.resolve('src/components/verification/DispatchOutcomeDropdown.tsx'),
      'utf8',
    );
    assert.doesNotMatch(dropdownSrc, /\b(?:cyan|teal)-/i);
    assert.match(dropdownSrc, /emerald-/i);
    assert.match(dropdownSrc, /amber-/i);
    assert.match(dropdownSrc, /red-/i);
    assert.match(dropdownSrc, /violet-/i);
    assert.match(dropdownSrc, /backdrop-blur/i);
    assert.match(dropdownSrc, /Select Approval/);
    assert.match(dropdownSrc, /#7135B5/);
    assert.doesNotMatch(dropdownSrc, /opacity-60/);

    // 11. Dashboard KPI section heading check
    const kpiSectionSrc = await fs.readFile(
      path.resolve('src/components/kpi/ReportResultKpiSection.tsx'),
      'utf8',
    );
    assert.match(kpiSectionSrc, /Hasil Approval Dispatch/);
    assert.match(kpiSectionSrc, /Keputusan Dispatch per WO/);

    // 12. Phase 2.2 ARIA & keyboard accessibility checks for DispatchOutcomeDropdown
    const listboxId = 'mj-lb-test';
    const optionIds = DISPATCH_OUTCOME_VALUES.map((opt) =>
      mod.getDispatchOutcomeOptionId(listboxId, opt),
    );
    assert.equal(new Set(optionIds).size, DISPATCH_OUTCOME_VALUES.length);
    assert.equal(
      mod.getDispatchOutcomeOptionId(listboxId, 'done'),
      'mj-lb-test-option-done',
    );

    assert.equal(
      mod.getDispatchOutcomeActiveDescendantId({
        listboxId,
        open: false,
        enabled: true,
        focusedIndex: 0,
      }),
      undefined,
    );
    assert.equal(
      mod.getDispatchOutcomeActiveDescendantId({
        listboxId,
        open: true,
        enabled: false,
        focusedIndex: 0,
      }),
      undefined,
    );
    assert.equal(
      mod.getDispatchOutcomeActiveDescendantId({
        listboxId,
        open: true,
        enabled: true,
        focusedIndex: -1,
      }),
      undefined,
    );
    assert.equal(
      mod.getDispatchOutcomeActiveDescendantId({
        listboxId,
        open: true,
        enabled: true,
        focusedIndex: 99,
      }),
      undefined,
    );
    assert.equal(
      mod.getDispatchOutcomeActiveDescendantId({
        listboxId,
        open: true,
        enabled: true,
        focusedIndex: 1,
      }),
      'mj-lb-test-option-pending',
    );

    // Keyboard navigation: Home, End, ArrowDown, ArrowUp, Enter, Space, Escape, disabled no-op
    assert.deepEqual(
      mod.resolveDispatchOutcomeKeyAction({
        key: 'Home',
        open: true,
        enabled: true,
        focusedIndex: 2,
        selectedValue: '',
      }),
      { handled: true, nextOpen: true, nextFocusedIndex: 0, selectIndex: null, restoreFocus: false },
    );
    assert.deepEqual(
      mod.resolveDispatchOutcomeKeyAction({
        key: 'End',
        open: false,
        enabled: true,
        focusedIndex: -1,
        selectedValue: '',
      }),
      {
        handled: true,
        nextOpen: true,
        nextFocusedIndex: DISPATCH_OUTCOME_VALUES.length - 1,
        selectIndex: null,
        restoreFocus: false,
      },
    );
    assert.deepEqual(
      mod.resolveDispatchOutcomeKeyAction({
        key: 'ArrowDown',
        open: true,
        enabled: true,
        focusedIndex: DISPATCH_OUTCOME_VALUES.length - 1,
        selectedValue: '',
      }),
      { handled: true, nextOpen: true, nextFocusedIndex: 0, selectIndex: null, restoreFocus: false },
    );
    assert.deepEqual(
      mod.resolveDispatchOutcomeKeyAction({
        key: 'ArrowUp',
        open: true,
        enabled: true,
        focusedIndex: 0,
        selectedValue: '',
      }),
      {
        handled: true,
        nextOpen: true,
        nextFocusedIndex: DISPATCH_OUTCOME_VALUES.length - 1,
        selectIndex: null,
        restoreFocus: false,
      },
    );
    assert.deepEqual(
      mod.resolveDispatchOutcomeKeyAction({
        key: 'Enter',
        open: true,
        enabled: true,
        focusedIndex: 2,
        selectedValue: '',
      }),
      { handled: true, nextOpen: false, nextFocusedIndex: -1, selectIndex: 2, restoreFocus: true },
    );
    assert.deepEqual(
      mod.resolveDispatchOutcomeKeyAction({
        key: ' ',
        open: true,
        enabled: true,
        focusedIndex: 0,
        selectedValue: '',
      }),
      { handled: true, nextOpen: false, nextFocusedIndex: -1, selectIndex: 0, restoreFocus: true },
    );
    assert.deepEqual(
      mod.resolveDispatchOutcomeKeyAction({
        key: 'Escape',
        open: true,
        enabled: true,
        focusedIndex: 1,
        selectedValue: '',
      }),
      { handled: true, nextOpen: false, nextFocusedIndex: -1, selectIndex: null, restoreFocus: true },
    );
    assert.equal(
      mod.resolveDispatchOutcomeKeyAction({
        key: 'Enter',
        open: true,
        enabled: false,
        focusedIndex: 0,
        selectedValue: '',
      }).handled,
      false,
    );

    assert.match(dropdownSrc, /role="combobox"/);
    assert.match(dropdownSrc, /aria-activedescendant=\{activeDescendantId\}/);
    assert.match(dropdownSrc, /aria-disabled=\{!enabled \|\| undefined\}/);
    assert.match(dropdownSrc, /id=\{getDispatchOutcomeOptionId\(listboxId, opt\)\}/);
    assert.match(dropdownSrc, /event\.stopPropagation\(\)/);

    console.log('dispatch-outcome-status.test.ts: PASS');
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

await runTests();
