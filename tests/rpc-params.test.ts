import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build, type Plugin } from 'esbuild';
import {
  autoMapRescheduleColumns,
  buildReschedulePreviewRows,
  buildRescheduleResultExportRows,
  buildRescheduleTemplateRows,
  detectIgnoredRescheduleColumns,
  parseRescheduleDrafts,
} from '../src/lib/rescheduleExcel.ts';
import { addDaysIsoWIB, getTodayIsoWIB } from '../src/lib/date.ts';
import { RESCHEDULE_REASSIGN_WARNING } from '../src/lib/woStatus.ts';
import type { WorkOrderRow } from '../src/types/app.ts';

interface RpcCall {
  name: string;
  args: Record<string, unknown>;
}

interface FakeRpcState {
  calls: RpcCall[];
  auditCalls: Array<{ action: string; payload: Record<string, unknown> }>;
  nextError: { code?: string; message: string } | null;
}

const SUPABASE_STUB_NS = 'supabase-rpc-test-stub';
const SETTINGS_STUB_NS = 'settings-rpc-test-stub';

function createStubPlugin(): Plugin {
  return {
    name: 'rpc-params-stubs',
    setup(buildCtx) {
      buildCtx.onResolve({ filter: /^\.\/supabase$/ }, () => ({
        path: 'supabase-stub',
        namespace: SUPABASE_STUB_NS,
      }));
      buildCtx.onLoad({ filter: /.*/, namespace: SUPABASE_STUB_NS }, () => ({
        contents: `
          export const isSupabaseConfigured = true;
          export function getSupabaseClient() {
            const state = globalThis.__RPC_TEST_STATE__;
            return {
              async rpc(name, args) {
                state.calls.push({ name, args });
                if (state.nextError) {
                  const err = state.nextError;
                  state.nextError = null;
                  return { data: null, error: err };
                }
                return { data: { ok: true }, error: null };
              },
            };
          }
        `,
        loader: 'js',
      }));

      buildCtx.onResolve({ filter: /^\.\/settingsOps$/ }, () => ({
        path: 'settings-stub',
        namespace: SETTINGS_STUB_NS,
      }));
      buildCtx.onLoad({ filter: /.*/, namespace: SETTINGS_STUB_NS }, () => ({
        contents: `
          export function isMissingTableErr() { return false; }
          export async function recordClientAuditLog(_actor, action, payload) {
            globalThis.__RPC_TEST_STATE__.auditCalls.push({ action, payload });
          }
        `,
        loader: 'js',
      }));
    },
  };
}

async function bundleRpcModules() {
  const outFile = path.resolve('tests/.rpc-params.tmp.mjs');
  await build({
    stdin: {
      contents: `
        export { rescheduleWorkOrder } from ${JSON.stringify(path.resolve('src/lib/workOrders.ts'))};
        export { submitVerificationRpc } from ${JSON.stringify(path.resolve('src/lib/verificationOps.ts'))};
        export { setWoDeletedRpc } from ${JSON.stringify(path.resolve('src/lib/databaseOps.ts'))};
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
    plugins: [createStubPlugin()],
    define: {
      'import.meta.env': '{}',
    },
  });
  return outFile;
}

function resetState(): FakeRpcState {
  const state: FakeRpcState = { calls: [], auditCalls: [], nextError: null };
  (globalThis as Record<string, unknown>).__RPC_TEST_STATE__ = state;
  return state;
}

async function runTests(): Promise<void> {
  const outFile = await bundleRpcModules();
  try {
    const mod = (await import(pathToFileURL(outFile).href)) as {
      rescheduleWorkOrder: (params: {
        woId: string;
        newDate: string;
      }) => Promise<{ ok: boolean; error: string | null }>;
      submitVerificationRpc: (params: {
        reportId: string | null | undefined;
        decision: 'approve' | 'revision';
        note: string;
        dispatchOutcome?: 'done' | 'pending' | 'cancelled' | 'reschedule' | '';
        qcChecklistComplete?: boolean;
      }) => Promise<{ ok: boolean; error: string | null }>;
      setWoDeletedRpc: (
        woId: string,
        deleted: boolean,
        woNumber: string,
        actorUserId?: string | null,
      ) => Promise<{ ok: boolean; error: string | null }>;
    };

    // 1. reschedule_wo(p_wo, p_date)
    const todayIso = getTodayIsoWIB();
    const tomorrowIso = addDaysIsoWIB(todayIso, 1);
    const yesterdayIso = addDaysIsoWIB(todayIso, -1);
    {
      const state = resetState();
      const res = await mod.rescheduleWorkOrder({
        woId: '11111111-1111-1111-1111-111111111111',
        newDate: ` ${tomorrowIso} `,
      });
      assert.deepEqual(res, { ok: true, error: null });
      assert.equal(state.calls.length, 1);
      assert.equal(state.calls[0].name, 'reschedule_wo');
      assert.deepEqual(Object.keys(state.calls[0].args).sort(), ['p_date', 'p_wo']);
      assert.deepEqual(state.calls[0].args, {
        p_wo: '11111111-1111-1111-1111-111111111111',
        p_date: tomorrowIso,
      });
    }

    // reschedule_wo rejects dates before today (WIB) without calling RPC
    {
      const state = resetState();
      const res = await mod.rescheduleWorkOrder({
        woId: '11111111-1111-1111-1111-111111111111',
        newDate: yesterdayIso,
      });
      assert.equal(res.ok, false);
      assert.ok(res.error && res.error.includes('sebelum hari ini'));
      assert.equal(state.calls.length, 0, 'Must not call reschedule_wo for past WIB dates');
    }

    // reschedule_wo does not retry with fallback params on PGRST202
    {
      const state = resetState();
      state.nextError = {
        code: 'PGRST202',
        message: 'Could not find the function public.reschedule_wo',
      };
      const res = await mod.rescheduleWorkOrder({
        woId: '11111111-1111-1111-1111-111111111111',
        newDate: tomorrowIso,
      });
      assert.equal(res.ok, false);
      assert.equal(state.calls.length, 1);
    }

    // 2. verify_report(p_report, p_decision, p_note, p_dispatch_outcome, p_qc_checklist_complete)
    for (const emptyId of ['', '   ', null, undefined] as const) {
      const state = resetState();
      const res = await mod.submitVerificationRpc({
        reportId: emptyId,
        decision: 'approve',
        note: 'ok',
        dispatchOutcome: 'done',
        qcChecklistComplete: true,
      });
      assert.equal(res.ok, false, `Expected error for empty reportId: ${String(emptyId)}`);
      assert.ok(res.error && res.error.length > 0);
      assert.equal(state.calls.length, 0, 'Must not call verify_report when reportId is empty');
    }

    // Revision still requires non-empty note
    {
      const state = resetState();
      const res = await mod.submitVerificationRpc({
        reportId: '22222222-2222-2222-2222-222222222222',
        decision: 'revision',
        note: '   ',
      });
      assert.equal(res.ok, false);
      assert.equal(state.calls.length, 0);
    }

    // Approve requires non-empty remarks/note
    {
      const state = resetState();
      const res = await mod.submitVerificationRpc({
        reportId: '22222222-2222-2222-2222-222222222222',
        decision: 'approve',
        note: '   ',
        dispatchOutcome: 'done',
        qcChecklistComplete: true,
      });
      assert.deepEqual(res, { ok: false, error: 'Remarks wajib diisi.' });
      assert.equal(state.calls.length, 0, 'Must not call verify_report when approve note is empty');
    }

    // Approve requires complete QC checklist
    {
      const state = resetState();
      const res = await mod.submitVerificationRpc({
        reportId: '22222222-2222-2222-2222-222222222222',
        decision: 'approve',
        note: 'Foto lengkap',
        dispatchOutcome: 'done',
        qcChecklistComplete: false,
      });
      assert.equal(res.ok, false);
      assert.equal(state.calls.length, 0, 'Must not call verify_report when QC checklist is incomplete');
    }

    // Approve requires valid Status WO Baru outcome
    {
      const state = resetState();
      const res = await mod.submitVerificationRpc({
        reportId: '22222222-2222-2222-2222-222222222222',
        decision: 'approve',
        note: 'Foto lengkap',
        dispatchOutcome: '',
        qcChecklistComplete: true,
      });
      assert.equal(res.ok, false);
      assert.equal(state.calls.length, 0, 'Must not call verify_report when dispatchOutcome is missing');
    }

    // Approve with trimmed note sends exact atomic keys
    {
      const state = resetState();
      const res = await mod.submitVerificationRpc({
        reportId: '22222222-2222-2222-2222-222222222222',
        decision: 'approve',
        note: '  Foto lengkap dan sesuai  ',
        dispatchOutcome: 'done',
        qcChecklistComplete: true,
      });
      assert.deepEqual(res, { ok: true, error: null });
      assert.equal(state.calls.length, 1);
      assert.equal(state.calls[0].name, 'verify_report');
      assert.deepEqual(Object.keys(state.calls[0].args).sort(), [
        'p_decision',
        'p_dispatch_outcome',
        'p_note',
        'p_qc_checklist_complete',
        'p_report',
      ]);
      assert.deepEqual(state.calls[0].args, {
        p_report: '22222222-2222-2222-2222-222222222222',
        p_decision: 'approve',
        p_note: 'Foto lengkap dan sesuai',
        p_dispatch_outcome: 'done',
        p_qc_checklist_complete: true,
      });
    }

    // Revision with trimmed note keeps outcome null
    {
      const state = resetState();
      const res = await mod.submitVerificationRpc({
        reportId: ' 22222222-2222-2222-2222-222222222222 ',
        decision: 'revision',
        note: '  Foto rumah kurang jelas  ',
      });
      assert.deepEqual(res, { ok: true, error: null });
      assert.equal(state.calls.length, 1);
      assert.deepEqual(state.calls[0].args, {
        p_report: '22222222-2222-2222-2222-222222222222',
        p_decision: 'revision',
        p_note: 'Foto rumah kurang jelas',
        p_dispatch_outcome: null,
        p_qc_checklist_complete: false,
      });
    }

    // verify_report does NOT retry with fallback params on PGRST202
    {
      const state = resetState();
      state.nextError = {
        code: 'PGRST202',
        message: 'Could not find the function public.verify_report',
      };
      const res = await mod.submitVerificationRpc({
        reportId: '22222222-2222-2222-2222-222222222222',
        decision: 'approve',
        note: 'Sesuai',
        dispatchOutcome: 'done',
        qcChecklistComplete: true,
      });
      assert.equal(res.ok, false);
      assert.equal(state.calls.length, 1, 'verify_report fallback attempts must be removed');
    }

    // 3. set_wo_deleted(p_ids, p_deleted)
    {
      const state = resetState();
      const res = await mod.setWoDeletedRpc(
        '33333333-3333-3333-3333-333333333333',
        true,
        'WO-001',
        'actor-1',
      );
      assert.deepEqual(res, { ok: true, error: null });
      assert.equal(state.calls.length, 1);
      assert.equal(state.calls[0].name, 'set_wo_deleted');
      assert.deepEqual(Object.keys(state.calls[0].args).sort(), ['p_deleted', 'p_ids']);
      assert.deepEqual(state.calls[0].args, {
        p_ids: ['33333333-3333-3333-3333-333333333333'],
        p_deleted: true,
      });
      assert.equal(state.auditCalls.length, 0, 'set_wo_deleted already records audit_logs in SQL');
    }

    // set_wo_deleted restore
    {
      const state = resetState();
      const res = await mod.setWoDeletedRpc(
        '33333333-3333-3333-3333-333333333333',
        false,
        'WO-001',
        'actor-1',
      );
      assert.deepEqual(res, { ok: true, error: null });
      assert.equal(state.calls.length, 1);
      assert.deepEqual(state.calls[0].args, {
        p_ids: ['33333333-3333-3333-3333-333333333333'],
        p_deleted: false,
      });
      assert.equal(state.auditCalls.length, 0, 'set_wo_deleted restore must not record duplicate client audit log');
    }

    // set_wo_deleted does NOT retry with fallback params on PGRST202
    {
      const state = resetState();
      state.nextError = {
        code: 'PGRST202',
        message: 'Could not find the function public.set_wo_deleted',
      };
      const res = await mod.setWoDeletedRpc(
        '33333333-3333-3333-3333-333333333333',
        true,
        'WO-001',
        'actor-1',
      );
      assert.equal(res.ok, false);
      assert.equal(state.calls.length, 1, 'set_wo_deleted fallback attempts must be removed');
      assert.equal(state.auditCalls.length, 0);
    }

    // 4. Reschedule Excel helpers: hide Slot Time & Alasan, detect legacy columns
    {
      const cleanHeaders = ['WO Number', 'Tanggal Baru'];
      assert.deepEqual(autoMapRescheduleColumns(cleanHeaders), { woNumber: 0, newDate: 1 });
      assert.deepEqual(detectIgnoredRescheduleColumns(cleanHeaders), []);

      const legacyHeaders = ['WO Number', 'Tanggal Baru', 'Slot Time', 'Alasan'];
      const mapping = autoMapRescheduleColumns(legacyHeaders);
      assert.deepEqual(Object.keys(mapping).sort(), ['newDate', 'woNumber']);
      assert.deepEqual(mapping, { woNumber: 0, newDate: 1 });
      assert.deepEqual(detectIgnoredRescheduleColumns(legacyHeaders), ['Slot Time', 'Alasan']);

      const drafts = parseRescheduleDrafts(
        [['WO-001', '2026-12-22', '09:00-12:00', 'Permintaan pelanggan']],
        mapping,
      );
      assert.deepEqual(Object.keys(drafts[0]).sort(), [
        'isDuplicate',
        'newDate',
        'rawDate',
        'rowNumber',
        'woNumber',
      ]);

      const templateRows = buildRescheduleTemplateRows();
      assert.deepEqual(Object.keys(templateRows[0]).sort(), ['Tanggal Baru', 'WO Number']);

      const exportRows = buildRescheduleResultExportRows([
        {
          woId: '1',
          woNumber: 'WO-001',
          oldDate: '2026-12-20',
          newDate: '2026-12-22',
          ok: true,
          error: null,
        },
      ]);
      assert.deepEqual(Object.keys(exportRows[0]).sort(), [
        'Hasil',
        'Keterangan',
        'Tanggal Baru',
        'Tanggal Lama',
        'WO Number',
      ]);
    }

    // 4b. Reschedule Excel preview skips past dates and done/cancelled/waiting_verification, allows reschedule
    {
      const makeOrder = (id: string, ticketCode: string, status: string): WorkOrderRow =>
        ({
          id,
          ticketCode,
          status,
          customerName: 'Test',
          scheduledAt: todayIso,
        }) as unknown as WorkOrderRow;

      const matched = new Map<string, WorkOrderRow>([
        ['wo-ok', makeOrder('1', 'WO-OK', 'assigned')],
        ['wo-res', makeOrder('5', 'WO-RES', 'reschedule')],
        ['wo-done', makeOrder('2', 'WO-DONE', 'done')],
        ['wo-can', makeOrder('3', 'WO-CAN', 'cancelled')],
        ['wo-ver', makeOrder('4', 'WO-VER', 'waiting_verification')],
      ]);

      const preview = buildReschedulePreviewRows(
        [
          { rowNumber: 2, woNumber: 'WO-OK', rawDate: tomorrowIso, newDate: tomorrowIso, isDuplicate: false },
          { rowNumber: 3, woNumber: 'WO-OK-PAST', rawDate: yesterdayIso, newDate: yesterdayIso, isDuplicate: false },
          { rowNumber: 4, woNumber: 'WO-DONE', rawDate: tomorrowIso, newDate: tomorrowIso, isDuplicate: false },
          { rowNumber: 5, woNumber: 'WO-CAN', rawDate: tomorrowIso, newDate: tomorrowIso, isDuplicate: false },
          { rowNumber: 6, woNumber: 'WO-VER', rawDate: tomorrowIso, newDate: tomorrowIso, isDuplicate: false },
          { rowNumber: 7, woNumber: 'WO-RES', rawDate: tomorrowIso, newDate: tomorrowIso, isDuplicate: false },
        ],
        matched,
        todayIso,
      );

      assert.equal(preview[0].previewStatus, 'ready');
      assert.equal(preview[1].previewStatus, 'invalid_date');
      assert.ok(preview[1].message.includes('sebelum hari ini'));
      assert.equal(preview[2].previewStatus, 'final_status');
      assert.ok(preview[2].message.includes('done'));
      assert.equal(preview[3].previewStatus, 'final_status');
      assert.ok(preview[3].message.includes('cancelled'));
      assert.equal(preview[4].previewStatus, 'final_status');
      assert.ok(preview[4].message.includes('waiting_verification'));
      assert.equal(preview[5].previewStatus, 'ready');
    }

    // 5. Static verification of UI contracts
    {
      const modalSrc = await fs.readFile(path.resolve('src/components/RescheduleModal.tsx'), 'utf8');
      assert.equal(modalSrc.includes('resched-slot'), false);
      assert.equal(modalSrc.includes('resched-reason'), false);
      assert.equal(modalSrc.includes('RESCHEDULE_REASSIGN_WARNING'), true);
      assert.equal(modalSrc.includes('isDateBeforeTodayWIB'), true);
      assert.equal(modalSrc.includes('getRescheduleSkipReason'), true);
      assert.equal(modalSrc.includes('href="/assign"'), true);
      assert.equal(modalSrc.includes('min={todayIso}'), true);

      const excelSrc = await fs.readFile(path.resolve('src/components/RescheduleExcelPanel.tsx'), 'utf8');
      assert.equal(excelSrc.includes('map-slotTime'), false);
      assert.equal(excelSrc.includes('map-reason'), false);
      assert.equal(excelSrc.includes('Slot / Alasan'), false);
      assert.equal(excelSrc.includes('detectIgnoredRescheduleColumns'), true);
      assert.equal(excelSrc.includes('RESCHEDULE_REASSIGN_WARNING'), true);
      assert.equal(excelSrc.includes('isDateBeforeTodayWIB'), true);
      assert.equal(excelSrc.includes('getRescheduleSkipReason'), true);
      assert.equal(excelSrc.includes('href="/assign"'), true);

      assert.equal(
        RESCHEDULE_REASSIGN_WARNING,
        'Installer akan dilepas dan WO perlu di-assign ulang.',
      );

      const verSrc = await fs.readFile(path.resolve('src/pages/VerificationPage.tsx'), 'utf8');
      assert.equal(verSrc.includes('DispatchOutcomeDropdown'), true);
      assert.equal(verSrc.includes('rescheduleWorkOrder'), false, 'VerificationPage must not call reschedule_wo after verify_report');
      assert.equal(verSrc.includes('Verifikasi tersimpan, jadwal belum berubah'), false);
      assert.equal(verSrc.includes('Coba Ulang Reschedule'), false);
      assert.equal(verSrc.includes('type="date"'), false, 'Reschedule date on VerificationPage must be read-only');
      assert.equal(verSrc.includes('Hanya referensi'), true);
      assert.equal(verSrc.includes("user?.role === 'dispatch' || user?.role === 'superadmin'"), true);
    }

    console.log('rpc-params.test.ts: PASS');
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

await runTests();
