import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { ThemePreferenceContextValue } from '../src/context/ThemePreferenceCore';

interface CameraThemeTestModule {
  WatermarkCameraModal: React.ComponentType<Record<string, unknown>>;
  ThemePreferenceContext: React.Context<ThemePreferenceContextValue | null>;
}

function makeThemeValue(theme: 'light' | 'dark'): ThemePreferenceContextValue {
  return {
    theme,
    isDark: theme === 'dark',
    loading: false,
    saving: false,
    error: null,
    setTheme: () => {},
    toggleTheme: () => {},
  };
}

async function withBundle<T>(fn: (mod: CameraThemeTestModule) => Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.own02-camera-theme.tmp.mjs');
  const entry = `
    export { WatermarkCameraModal } from ${JSON.stringify(path.resolve('src/components/installer/WatermarkCameraModal.tsx'))};
    export { ThemePreferenceContext } from ${JSON.stringify(path.resolve('src/context/ThemePreferenceCore.ts'))};
  `;
  await build({
    stdin: { contents: entry, resolveDir: path.resolve('.'), loader: 'ts' },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    define: { 'import.meta.env': '{}' },
  });
  try {
    const mod = (await import(pathToFileURL(outFile).href)) as CameraThemeTestModule;
    return await fn(mod);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

function renderCamera(
  mod: CameraThemeTestModule,
  theme: 'light' | 'dark' | null,
  extraProps: Record<string, unknown> = {},
): string {
  const camera = React.createElement(mod.WatermarkCameraModal, {
    open: true,
    title: 'Check-In Foto Rumah',
    woNumber: 'WO-2026-0200',
    customerId: 'CUST-200',
    installerName: 'Budi Teknisi',
    requireGps: true,
    onCapture: () => {},
    onClose: () => {},
    ...extraProps,
  });
  if (!theme) return renderToStaticMarkup(camera);
  return renderToStaticMarkup(
    React.createElement(mod.ThemePreferenceContext.Provider, { value: makeThemeValue(theme) }, camera),
  );
}

async function main() {
  await withBundle(async (mod) => {
    const lightHtml = renderCamera(mod, 'light');
    assert.equal(lightHtml.includes('cam-light-shell'), true);
    assert.equal(lightHtml.includes('cam-light-header'), true);
    assert.equal(lightHtml.includes('cam-light-viewfinder'), true);
    assert.equal(lightHtml.includes('cam-light-tray'), true);
    assert.equal(lightHtml.includes('cam-light-btn'), true);
    assert.equal(lightHtml.includes('cam-light-inset'), true);
    assert.equal(lightHtml.includes('cam-light-text-ink'), true);
    assert.equal(lightHtml.includes('cam-light-text-secondary'), true);
    assert.equal(lightHtml.includes('bg-status-pending-bg'), true);
    assert.equal(lightHtml.includes('text-status-pending'), true);
    assert.equal(lightHtml.includes('cam-dark-shell'), false);
    assert.equal(lightHtml.includes('cam-dark-header'), false);
    assert.equal(lightHtml.includes('cam-dark-tray'), false);
    assert.equal(lightHtml.includes('cam-dark-shutter'), false);
    assert.equal(lightHtml.includes('cam-dark-watermark'), true);
    assert.equal(lightHtml.includes('text-white'), true);
    assert.equal(lightHtml.includes('text-[#E8EEF9]'), true);
    assert.equal(lightHtml.includes('min-h-[44px] px-3.5 rounded-full cam-light-btn'), true);
    assert.equal(lightHtml.includes('min-h-[40px]'), false);

    // Without provider falls back safely to light theme
    const fallbackHtml = renderCamera(mod, null);
    assert.equal(fallbackHtml.includes('cam-light-shell'), true);
    assert.equal(fallbackHtml.includes('cam-dark-shell'), false);

    const darkHtml = renderCamera(mod, 'dark');
    assert.equal(darkHtml.includes('cam-dark-shell'), true);
    assert.equal(darkHtml.includes('cam-dark-header'), true);
    assert.equal(darkHtml.includes('cam-dark-viewport'), true);
    assert.equal(darkHtml.includes('cam-dark-tray'), true);
    assert.equal(darkHtml.includes('cam-dark-btn'), true);
    assert.equal(darkHtml.includes('cam-dark-shutter'), true);
    assert.equal(darkHtml.includes('cam-dark-inset'), true);
    assert.equal(darkHtml.includes('cam-light-shell'), false);
    assert.equal(darkHtml.includes('cam-light-header'), false);
    assert.equal(darkHtml.includes('cam-light-tray'), false);
    assert.equal(darkHtml.includes('cam-dark-watermark'), true);
    assert.equal(darkHtml.includes('text-white'), true);
    assert.equal(darkHtml.includes('text-[#E8EEF9]'), true);

    // Fullscreen, safe-area, and no gallery input in both themes
    for (const html of [lightHtml, darkHtml]) {
      assert.equal(html.includes('fixed inset-0 z-camera'), true);
      assert.equal(html.includes('env(safe-area-inset-top)'), true);
      assert.equal(html.includes('env(safe-area-inset-bottom)'), true);
      assert.equal(/<input\b[^>]*type="file"/i.test(html), false);
    }
  });

  // Watermark canvas renderer remains fixed dark band + white text, and theme never enters effect deps
  const src = await fs.readFile('src/components/installer/WatermarkCameraModal.tsx', 'utf8');
  const drawStart = src.indexOf('function drawWatermarkLines(');
  const drawEnd = src.indexOf('\nexport function WatermarkCameraModal(', drawStart);
  assert.ok(drawStart > -1 && drawEnd > drawStart);
  const drawBody = src.slice(drawStart, drawEnd);
  assert.equal(drawBody.includes("rgba(11, 20, 70, 0.82)"), true);
  assert.equal(drawBody.includes("const inkWhite = '#FFFFFF';"), true);
  assert.equal(drawBody.includes("const secondaryText = '#E8EEF9';"), true);
  const drawCode = drawBody.replace(/\/\/.*$/gm, '');
  assert.equal(/\bisDark\b|\btheme\b|--color-/.test(drawCode), false);

  const effectDeps = [...src.matchAll(/useEffect\([\s\S]*?,\s*\[([^\]]*)\]\s*\)/g)].map((m) => m[1]);
  assert.ok(effectDeps.length >= 5);
  assert.equal(effectDeps.some((deps) => /\bisDark\b|\btheme\b/.test(deps)), false);

  console.log('own02-camera-theme.test.ts: PASS');
}

main().catch((err) => {
  console.error('own02-camera-theme.test.ts: FAIL', err);
  process.exitCode = 1;
});
