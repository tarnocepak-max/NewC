import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import type { WorkOrderRow } from '../src/types/app.js';

function makeWo(overrides: Partial<WorkOrderRow> = {}): WorkOrderRow {
  return {
    id: 'wo-1',
    ticketCode: 'WO-2026-0001',
    customerId: 'CUST-1',
    customerName: 'Budi Santoso',
    phone1: '628123456789',
    phone2: '',
    phone3: '',
    address: 'Jl. Merdeka No. 1',
    streetAlt: '',
    clusterName: 'Cluster A',
    area: 'Area 1',
    fdtCode: 'FDT-01',
    fatCode: 'FAT-01',
    slotTime: '09:00-11:00',
    source: 'import',
    serviceType: 'PSB',
    contractor: 'PT Mitra A',
    installer: 'Teknisi A',
    installerId: 'inst-1',
    status: 'assigned',
    scheduledAt: '2026-12-24',
    updatedAt: '2026-12-24T01:00:00Z',
    raw: {},
    ...overrides,
  };
}

async function runTests(): Promise<void> {
  const outFile = path.resolve('tests/.work-order-progress.tmp.mjs');
  await build({
    stdin: {
      contents: `
        export {
          hasProgressFieldsOnOrder,
          shouldProbeEvidenceForProgress,
          hasWorkOrderProgress,
        } from ${JSON.stringify(path.resolve('src/lib/workOrderProgress.ts'))};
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
    const mod = (await import(pathToFileURL(outFile).href)) as {
      hasProgressFieldsOnOrder: (order: WorkOrderRow | null | undefined) => boolean;
      shouldProbeEvidenceForProgress: (order: WorkOrderRow | null | undefined) => boolean;
      hasWorkOrderProgress: (params: {
        order: WorkOrderRow | null | undefined;
        reportsCount?: number;
        hasEvidence?: boolean;
      }) => boolean;
    };

    // 1. Null / empty
    assert.equal(mod.hasWorkOrderProgress({ order: null }), false);
    assert.equal(mod.shouldProbeEvidenceForProgress(null), false);

    // 2. Assignment & schedule alone MUST NOT count as technician progress
    const assignedWo = makeWo({
      status: 'assigned',
      installer: 'Teknisi A',
      installerId: 'inst-1',
      scheduledAt: '2026-12-24',
      slotTime: '09:00-11:00',
      contractor: 'PT Mitra A',
      raw: {
        installer: 'Teknisi A',
        installer_id: 'inst-1',
        appointment_date: '2026-12-24',
        slot_time: '09:00-11:00',
        contractor: 'PT Mitra A',
      },
    });
    assert.equal(mod.hasProgressFieldsOnOrder(assignedWo), false);
    assert.equal(mod.shouldProbeEvidenceForProgress(assignedWo), false);
    assert.equal(mod.hasWorkOrderProgress({ order: assignedWo, reportsCount: 0, hasEvidence: false }), false);

    // 3. Unassigned / pending / cancelled without progress
    for (const status of ['unassigned', 'pending', 'cancelled', '']) {
      const wo = makeWo({ status, raw: {} });
      assert.equal(mod.hasWorkOrderProgress({ order: wo, reportsCount: 0 }), false, `Status ${status} should not have progress`);
      assert.equal(mod.shouldProbeEvidenceForProgress(wo), false, `Status ${status} should not probe evidence`);
    }

    // 4. Status alone does NOT guarantee progress, but enables conditional lightweight evidence probe
    for (const status of ['on_progress', 'waiting_verification', 'revision', 'approved']) {
      const wo = makeWo({ status, raw: {} });
      assert.equal(mod.hasWorkOrderProgress({ order: wo }), false, `Status ${status} alone should not force hasProgress`);
      assert.equal(mod.hasWorkOrderProgress({ order: wo, reportsCount: 0, hasEvidence: false }), false);
      assert.equal(mod.shouldProbeEvidenceForProgress(wo), true, `Status ${status} should allow lightweight evidence probe`);
    }

    // 5. Empty/placeholder fields and zero counts MUST NOT count as progress
    const emptyRawWo = makeWo({
      status: 'assigned',
      raw: {
        checkin_at: '',
        sn_ont: '—',
        action_taken: '-',
        progress_note: '   ',
        opm_dbm: null,
        report_count: 0,
        evidence_count: 0,
        has_progress: false,
      },
    });
    assert.equal(mod.hasProgressFieldsOnOrder(emptyRawWo), false);

    // 6. Actual progress indicators on order.raw
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { checkin_at: '2026-12-24T02:00:00Z' } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { submitted_at: '2026-12-24T03:00:00Z' } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { completed_at: '2026-12-24T04:00:00Z' } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { sn_ont: 'ZTEGC12345678' } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { opm_dbm: -19.4 } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { opm_dbm: 0 } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { action_taken: 'Tarik kabel drop core' } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { materials: 'Kabel 50m' } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { signature_path: 'sig/wo-1.png' } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { report_count: 1 } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { evidence_count: 3 } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { has_progress: true } })), true);
    assert.equal(mod.hasProgressFieldsOnOrder(makeWo({ raw: { is_revision: true } })), true);

    // 7. Reports count & evidence boolean confirm progress
    assert.equal(mod.hasWorkOrderProgress({ order: assignedWo, reportsCount: 1 }), true);
    assert.equal(mod.hasWorkOrderProgress({ order: assignedWo, reportsCount: 0, hasEvidence: true }), true);
    assert.equal(mod.hasWorkOrderProgress({ order: makeWo({ status: 'on_progress' }), hasEvidence: true }), true);

    // 8. Static wiring assertions
    const progressSrc = await fs.readFile(path.resolve('src/lib/workOrderProgress.ts'), 'utf8');
    assert.equal(/detailTables\.photos/.test(progressSrc), false, 'Progress helper must not query wo_photos');
    assert.equal(/from\(\s*['"]wo_photos['"]\s*\)/.test(progressSrc), false, 'Progress helper must not query wo_photos');

    const panelSrc = await fs.readFile(path.resolve('src/components/WorkOrderSidePanel.tsx'), 'utf8');
    assert.ok(panelSrc.includes('hasWorkOrderProgress'), 'WorkOrderSidePanel must use centralized hasWorkOrderProgress');
    assert.ok(
      /\{hasProgress\s*&&\s*\(\s*<div[^>]*>[\s\S]*?<TicketTechnicalSection[\s\S]*?<TicketPhotosSection/.test(panelSrc),
      'TicketTechnicalSection and TicketPhotosSection must be gated behind hasProgress',
    );
    assert.ok(
      /\{hasProgress\s*&&\s*\(\s*<TicketEventsSection/.test(panelSrc),
      'TicketEventsSection must be gated behind hasProgress',
    );
    assert.ok(panelSrc.includes('<TicketReportsSection'), 'TicketReportsSection must remain rendered');
    assert.ok(panelSrc.includes('<LiveChatThread'), 'LiveChatThread must remain rendered');

    console.log('work-order-progress.test.ts: PASS');
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

await runTests();
