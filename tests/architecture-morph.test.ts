import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  ARCH_FLOWS,
  ARCH_LAYERS,
  ARCH_NODES,
  ARCH_NODE_MAP,
} from '../src/data/architectureMorphData.ts';
import { ROLE_MENUS, canRoleAccessPath } from '../src/config/navigation.ts';

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

async function testCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({
      name,
      status: 'FAIL',
      detail: err instanceof Error ? err.message : String(err),
    });
  }
}

async function main() {
  await testCase('Setiap id node di flows ada di nodes', () => {
    const nodeIds = new Set(ARCH_NODES.map((n) => n.id));
    assert.ok(ARCH_NODES.length > 0, 'ARCH_NODES tidak boleh kosong');
    assert.ok(ARCH_FLOWS.length > 0, 'ARCH_FLOWS tidak boleh kosong');

    for (const flow of ARCH_FLOWS) {
      assert.ok(flow.steps.length > 0, `Flow "${flow.id}" tidak memiliki langkah`);
      for (const step of flow.steps) {
        assert.ok(
          nodeIds.has(step.nodeId),
          `Flow "${flow.id}" merujuk nodeId "${step.nodeId}" yang tidak ada di ARCH_NODES`,
        );
        assert.ok(ARCH_NODE_MAP[step.nodeId], `ARCH_NODE_MAP kehilangan "${step.nodeId}"`);
      }
    }
  });

  await testCase('Semua viewTransitionName unik, valid CSS ident, dan setiap layer terdaftar', () => {
    const layerIds = new Set(ARCH_LAYERS.map((l) => l.id));
    const nodeIds = new Set<string>();
    const vtNames = new Set<string>();

    for (const node of ARCH_NODES) {
      assert.equal(nodeIds.has(node.id), false, `Duplikat node id: ${node.id}`);
      nodeIds.add(node.id);

      assert.equal(
        vtNames.has(node.viewTransitionName),
        false,
        `Duplikat viewTransitionName: ${node.viewTransitionName}`,
      );
      assert.match(node.viewTransitionName, /^[a-z][a-z0-9-]*$/);
      vtNames.add(node.viewTransitionName);

      assert.ok(layerIds.has(node.layer), `Layer "${node.layer}" tidak ada di ARCH_LAYERS`);
    }
  });

  await testCase('Rute /arsitektur khusus superadmin & tiap refPath benar-benar ada di repo', async () => {
    assert.equal(canRoleAccessPath('superadmin', '/arsitektur'), true);
    assert.equal(canRoleAccessPath('dispatch', '/arsitektur'), false);
    assert.equal(canRoleAccessPath('leader', '/arsitektur'), false);
    assert.equal(canRoleAccessPath('installer', '/arsitektur'), false);
    assert.ok(ROLE_MENUS.superadmin.some((m) => m.id === 'arsitektur' && m.path === '/arsitektur'));

    for (const node of ARCH_NODES) {
      await fs.access(path.resolve(node.refPath));
    }
  });

  await testCase('Kontrak komponen: View Transitions API, flushSync, reduced-motion, 44px, tanpa library animasi', async () => {
    const [compSrc, appSrc, cssSrc] = await Promise.all([
      fs.readFile(path.resolve('src/components/ArchitectureMorph.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/App.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/index.css'), 'utf8'),
    ]);

    assert.ok(compSrc.includes('startViewTransition'));
    assert.ok(compSrc.includes('flushSync(() => setFlow(nextKey))'));
    assert.ok(compSrc.includes('viewTransitionName: node.viewTransitionName'));
    assert.ok(compSrc.includes('prefers-reduced-motion: reduce'));
    assert.ok(compSrc.includes('min-h-[44px]'));
    assert.equal(compSrc.includes('framer-motion'), false);
    assert.ok(appSrc.includes("activeMenu.id === 'arsitektur' && user.role === 'superadmin'"));
    assert.ok(cssSrc.includes('::view-transition-group(*)'));
    assert.ok(cssSrc.includes('prefers-reduced-motion: reduce'));
  });

  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
