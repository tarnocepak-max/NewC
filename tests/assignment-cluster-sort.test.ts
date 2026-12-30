import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

type SortDirection = 'none' | 'asc' | 'desc';

interface SortableOrder {
  id: string;
  clusterName: string;
  slotTime: string;
}

async function runTests(): Promise<void> {
  const outFile = path.resolve('tests/.assignment-cluster-sort.tmp.mjs');
  await build({
    stdin: {
      contents: `
        export {
          getNextClusterSortDir,
          compareWorkOrdersForAssign,
        } from ${JSON.stringify(path.resolve('src/components/AssignmentWorkspace.tsx'))};
      `,
      resolveDir: path.resolve('.'),
      loader: 'tsx',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    treeShaking: true,
    define: {
      'import.meta.env': '{}',
    },
  });

  try {
    const mod = (await import(pathToFileURL(outFile).href)) as {
      getNextClusterSortDir: (current: SortDirection) => SortDirection;
      compareWorkOrdersForAssign: (
        a: Pick<SortableOrder, 'clusterName' | 'slotTime'>,
        b: Pick<SortableOrder, 'clusterName' | 'slotTime'>,
        clusterSortDir: SortDirection,
        slotSortDir: SortDirection,
      ) => number;
    };

    const sortList = (
      items: SortableOrder[],
      clusterSortDir: SortDirection,
      slotSortDir: SortDirection,
    ): SortableOrder[] => {
      if (clusterSortDir === 'none' && slotSortDir === 'none') return items;
      return [...items].sort((a, b) =>
        mod.compareWorkOrdersForAssign(a, b, clusterSortDir, slotSortDir),
      );
    };

    // 1. 3-click cycle: none -> asc -> desc -> none
    assert.equal(mod.getNextClusterSortDir('none'), 'asc');
    assert.equal(mod.getNextClusterSortDir('asc'), 'desc');
    assert.equal(mod.getNextClusterSortDir('desc'), 'none');

    // Sample dataset with mixed casing, whitespace, empty cluster names, and duplicate clusters with different slots
    const sourceOrders: SortableOrder[] = [
      { id: '1', clusterName: 'Melati Indah', slotTime: '13:00-15:00' },
      { id: '2', clusterName: '', slotTime: '08:00-10:00' },
      { id: '3', clusterName: 'anggrek permai', slotTime: '11:00-13:00' },
      { id: '4', clusterName: '   ', slotTime: '09:00-11:00' },
      { id: '5', clusterName: 'Melati Indah', slotTime: '09:00-11:00' },
      { id: '6', clusterName: 'Cempaka Raya', slotTime: '15:00-17:00' },
    ];
    const snapshotIds = sourceOrders.map((o) => o.id);

    // 2. Default order (none, none) preserves original order
    assert.deepEqual(
      sortList(sourceOrders, 'none', 'none').map((o) => o.id),
      snapshotIds,
    );

    // 3. Ascending A-Z (locale 'id'), empty values placed at bottom
    const ascResult = sortList(sourceOrders, 'asc', 'none');
    assert.deepEqual(
      ascResult.map((o) => o.id),
      ['3', '6', '1', '5', '2', '4'],
    );
    // Source array must not be mutated
    assert.deepEqual(
      sourceOrders.map((o) => o.id),
      snapshotIds,
    );

    // 4. Descending Z-A (locale 'id'), empty values STILL placed at bottom
    const descResult = sortList(sourceOrders, 'desc', 'none');
    assert.deepEqual(
      descResult.map((o) => o.id),
      ['1', '5', '6', '3', '2', '4'],
    );

    // 5. Combined Cluster Name (asc) + Slot (asc) — Cluster primary, Slot secondary (including empty tie-break)
    assert.deepEqual(
      sortList(sourceOrders, 'asc', 'asc').map((o) => o.id),
      ['3', '6', '5', '1', '2', '4'],
    );

    // 6. Combined Cluster Name (asc) + Slot (desc) — Cluster primary, Slot secondary reversed
    assert.deepEqual(
      sortList(sourceOrders, 'asc', 'desc').map((o) => o.id),
      ['3', '6', '1', '5', '4', '2'],
    );

    // 7. Combined Cluster Name (desc) + Slot (asc) — Cluster Z-A primary, empty bottom, Slot ascending secondary
    assert.deepEqual(
      sortList(sourceOrders, 'desc', 'asc').map((o) => o.id),
      ['5', '1', '6', '3', '2', '4'],
    );

    // 8. Combined Cluster Name (desc) + Slot (desc) — Cluster Z-A primary, empty bottom, Slot descending secondary
    assert.deepEqual(
      sortList(sourceOrders, 'desc', 'desc').map((o) => o.id),
      ['1', '5', '6', '3', '4', '2'],
    );

    // 9. Slot-only sorting works unchanged when Cluster sort is 'none'
    assert.deepEqual(
      sortList(sourceOrders, 'none', 'asc').map((o) => o.id),
      ['2', '4', '5', '3', '1', '6'],
    );
    assert.deepEqual(
      sortList(sourceOrders, 'none', 'desc').map((o) => o.id),
      ['6', '1', '3', '4', '5', '2'],
    );

    // 10. Verify Indonesian localeCompare('id') ordering specifically
    const idItems: SortableOrder[] = [
      { id: 'b', clusterName: 'Bintaro', slotTime: '09:00' },
      { id: 'a1', clusterName: 'alam sutera', slotTime: '09:00' },
      { id: 'a2', clusterName: 'Alam Hijau', slotTime: '09:00' },
      { id: 'empty', clusterName: '  ', slotTime: '08:00' },
    ];
    assert.deepEqual(
      sortList(idItems, 'asc', 'none').map((o) => o.id),
      ['a2', 'a1', 'b', 'empty'],
    );
    assert.deepEqual(
      sortList(idItems, 'desc', 'none').map((o) => o.id),
      ['b', 'a1', 'a2', 'empty'],
    );

    // 11. Static assertions on AssignmentWorkspace.tsx structure & constraints
    const src = await fs.readFile(path.resolve('src/components/AssignmentWorkspace.tsx'), 'utf8');

    // Column order in thead: Pelanggan -> Cluster Name -> Kontraktor
    const pelangganThIdx = src.indexOf('label="Pelanggan"');
    const clusterThIdx = src.indexOf('<span>Cluster Name</span>');
    const kontraktorThIdx = src.indexOf('label="Kontraktor"');
    assert.ok(pelangganThIdx > 0 && clusterThIdx > pelangganThIdx && kontraktorThIdx > clusterThIdx,
      'Cluster Name header must appear after Pelanggan and before Kontraktor');

    // Cell fallback display
    assert.ok(src.includes("wo.clusterName?.trim() || '—'"),
      "Cluster Name cell must display wo.clusterName?.trim() || '—'");

    // colSpan parity for Assign (10) and Reassign (11) after adding Alternatif Address / Patokan
    const colSpanMatches = src.match(/colSpan=\{mode === 'reassign' \? 11 : 10\}/g) ?? [];
    assert.equal(colSpanMatches.length, 2, 'Both loading and empty rows must keep colSpan 11 (reassign) / 10 (assign)');

    // Reset & mobileActiveFilterCount include clusterSortDir
    assert.ok(src.includes("setClusterSortDir('none');"), 'resetAllFilters must reset clusterSortDir');
    assert.ok(src.includes("(clusterSortDir !== 'none' ? 1 : 0)"), 'mobileActiveFilterCount must include clusterSortDir');

    // MobileFilterSheet must NOT contain Cluster Name sort control (desktop header only per confirmed decision)
    const mobileSheetIdx = src.indexOf('<MobileFilterSheet');
    assert.ok(mobileSheetIdx > 0);
    const mobileSheetSection = src.slice(mobileSheetIdx);
    assert.equal(mobileSheetSection.includes('clusterSortDir'), false,
      'Cluster Name sorting must remain desktop header only');

    // Accessibility: aria-sort on Cluster Name header
    assert.ok(src.includes('aria-sort={'), 'Cluster Name header must expose aria-sort');

    // No extra DB query introduced (avoid false positive on Array.from())
    assert.equal(/\bsupabase\s*\.from\(/.test(src), false, 'AssignmentWorkspace must not add direct Supabase queries');
    assert.equal(/\.select\(/.test(src), false, 'AssignmentWorkspace must not add direct Supabase select calls');

    console.log('assignment-cluster-sort.test.ts: PASS');
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

await runTests();
