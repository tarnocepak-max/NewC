import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

interface LoadingModule {
  MoraJawsLoadingScreen: React.ComponentType<Record<string, unknown>>;
  OFFLINE_LOADING_MESSAGE: string;
  TIMEOUT_LOADING_MESSAGE: Record<'session' | 'attendance', string>;
  LOADING_TIMEOUT_MS: number;
  OFFLINE_STATUS_TEXT: string;
  resolveSessionStageText: (stage: 'checking_session' | 'verifying_profile' | 'idle', isOnline: boolean) => string;
  resolveAttendanceStageText: (isOnline: boolean) => string;
  createLatestRequestGuard: () => {
    start: () => number | null;
    supersede: () => number;
    isLatest: (seq: number) => boolean;
    finish: (seq: number) => void;
    isInFlight: () => boolean;
  };
}

async function withModule<T>(fn: (mod: LoadingModule) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.morajaws-loading.tmp.mjs');
  const entry = `
    export { MoraJawsLoadingScreen, OFFLINE_LOADING_MESSAGE, TIMEOUT_LOADING_MESSAGE } from ${JSON.stringify(path.resolve('src/components/MoraJawsLoadingScreen.tsx'))};
    export { LOADING_TIMEOUT_MS, OFFLINE_STATUS_TEXT, resolveSessionStageText, resolveAttendanceStageText, createLatestRequestGuard } from ${JSON.stringify(path.resolve('src/lib/loadingState.ts'))};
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
    const mod = (await import(pathToFileURL(outFile).href)) as LoadingModule;
    return await fn(mod);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

async function testCase(name: string, fn: () => void | Promise<void>) {
  try {
    await fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

function countPulseBars(html: string): number {
  return (html.match(/class="mj-pulse-bar\b/g) ?? []).length;
}

async function main() {
  await withModule(async (mod) => {
    await testCase('Render varian session dan attendance memakai 13 pulse bars, 100dvh, tanpa wallpaper/CDN/card/telemetri', () => {
      const sessionHtml = renderToStaticMarkup(
        React.createElement(mod.MoraJawsLoadingScreen, { variant: 'session' }),
      );
      const attendanceHtml = renderToStaticMarkup(
        React.createElement(mod.MoraJawsLoadingScreen, { variant: 'attendance' }),
      );

      for (const [label, html, expectedText] of [
        ['session', sessionHtml, 'Memeriksa sesi pengguna...'],
        ['attendance', attendanceHtml, 'Memeriksa absensi...'],
      ] as const) {
        assert.equal(html.includes(expectedText), true, `${label}: copy default tidak cocok`);
        assert.equal(countPulseBars(html), 13, `${label}: harus tepat 13 pulse bars`);
        assert.equal(html.includes('min-h-[100dvh]'), true, `${label}: harus pakai 100dvh`);
        assert.equal(html.includes('min-h-[884px]'), false, `${label}: tidak boleh min-h-[884px]`);
        assert.equal(html.includes('min-h-[1024px]'), false, `${label}: tidak boleh min-h-[1024px]`);
        assert.equal(html.includes('/brand/wallpaper-'), false, `${label}: tidak boleh pakai wallpaper jpg`);
        assert.equal(html.includes('cdn.tailwindcss.com'), false, `${label}: tidak boleh Tailwind CDN`);
        assert.equal(html.includes('lh3.googleusercontent.com'), false, `${label}: tidak boleh URL lh3`);
        assert.equal(html.includes('CORE INIT'), false, `${label}: tidak boleh telemetri CORE INIT`);
        assert.equal(html.includes('SYNC WIB'), false, `${label}: tidak boleh telemetri SYNC WIB`);
        assert.equal(html.includes('tactile-card'), false, `${label}: tidak boleh card`);
        assert.equal(html.includes('backdrop-blur'), false, `${label}: tidak boleh glass container`);
        assert.equal(html.includes('animate-spin'), false, `${label}: tidak boleh spinner`);
        assert.equal(html.includes('aria-valuenow'), false, `${label}: tidak boleh persentase palsu`);
        assert.equal(html.includes('data-component-id="typography-display"'), true, `${label}: wajib typography-display`);
        assert.equal(html.includes('data-component-id="typography-body"'), true, `${label}: wajib typography-body`);
        assert.equal(html.includes('data-component-id="loading-pulse-bars"'), true, `${label}: wajib loading-pulse-bars`);
        assert.equal(html.includes('/brand/cosmic-launch/desktop.webp'), true, `${label}: wajib self-hosted desktop.webp`);
        assert.equal(html.includes('/brand/cosmic-launch/mobile.webp'), true, `${label}: wajib self-hosted mobile.webp`);
        assert.equal(html.includes('bg-[#7136C8]'), true, `${label}: wajib palet Light Theme pulse bars`);
        assert.equal(html.includes('bg-[#006877]'), true, `${label}: wajib palet Light Theme pulse bars`);
        assert.equal(html.includes('bg-[#870343]'), true, `${label}: wajib palet Light Theme pulse bars`);
        assert.equal(html.includes('bg-[#5811AF]'), true, `${label}: wajib palet Light Theme pulse bars`);
      }
    });

    await testCase('Dua instance simultan memiliki ID gradient dan filter SVG yang unik', () => {
      const both = renderToStaticMarkup(
        React.createElement(
          React.Fragment,
          null,
          React.createElement(mod.MoraJawsLoadingScreen, { variant: 'session' }),
          React.createElement(mod.MoraJawsLoadingScreen, { variant: 'attendance' }),
        ),
      );
      const ids = Array.from(both.matchAll(/\sid="([^"]+)"/g)).map((m) => m[1]);
      assert.ok(ids.length >= 4, `Expected unique SVG gradient IDs, got ${ids.length}`);
      assert.equal(new Set(ids).size, ids.length, `Duplicate IDs detected: ${ids.join(', ')}`);
    });

    await testCase('Poin 4: Status offline menampilkan pesan offline jelas (bukan status koneksi/absensi)', () => {
      assert.equal(mod.resolveSessionStageText('checking_session', false), mod.OFFLINE_STATUS_TEXT);
      assert.equal(mod.resolveSessionStageText('verifying_profile', false), mod.OFFLINE_STATUS_TEXT);
      assert.equal(mod.resolveAttendanceStageText(false), mod.OFFLINE_STATUS_TEXT);
      assert.equal(mod.resolveSessionStageText('verifying_profile', true), 'Menghubungkan sistem...');
      assert.equal(mod.resolveSessionStageText('checking_session', true), 'Memeriksa sesi pengguna...');
      assert.equal(mod.resolveAttendanceStageText(true), 'Memeriksa absensi...');

      const offlineHtml = renderToStaticMarkup(
        React.createElement(mod.MoraJawsLoadingScreen, {
          variant: 'attendance',
          isOffline: true,
          onRetry: () => {},
        }),
      );
      assert.equal(offlineHtml.includes(mod.OFFLINE_LOADING_MESSAGE), true);
      assert.equal(offlineHtml.includes('Memastikan status kehadiran'), false);
      assert.equal(offlineHtml.includes('Menghubungkan sistem'), false);
      assert.equal(offlineHtml.includes('Coba Lagi'), true);
      assert.equal(offlineHtml.includes('mj-pulse-bar-stopped'), true);
    });

    await testCase('Poin 5: Timeout 15 detik, retry single-flight tanpa ganda, dan guard hasil lama', () => {
      assert.equal(mod.LOADING_TIMEOUT_MS, 15_000);

      const timeoutHtml = renderToStaticMarkup(
        React.createElement(mod.MoraJawsLoadingScreen, {
          variant: 'session',
          isTimeout: true,
          onRetry: () => {},
        }),
      );
      assert.equal(timeoutHtml.includes(mod.TIMEOUT_LOADING_MESSAGE.session), true);
      assert.equal(timeoutHtml.includes('Coba Lagi'), true);

      const retryingHtml = renderToStaticMarkup(
        React.createElement(mod.MoraJawsLoadingScreen, {
          variant: 'session',
          isTimeout: true,
          retrying: true,
          onRetry: () => {},
        }),
      );
      assert.equal(retryingHtml.includes('Mencoba lagi...'), true);
      assert.match(retryingHtml, /<button[^>]*disabled=""[^>]*>Mencoba lagi\.\.\.<\/button>/);

      // Guard perilaku permintaan ganda & stale response
      const guard = mod.createLatestRequestGuard();
      const first = guard.start();
      assert.equal(first, 1);
      assert.equal(guard.start(), null, 'Permintaan kedua saat in-flight harus ditolak');
      const newer = guard.supersede();
      assert.equal(newer, 2);
      assert.equal(guard.isLatest(first), false, 'Hasil lama tidak boleh dianggap terbaru');
      assert.equal(guard.isLatest(newer), true);
      guard.finish(first);
      assert.equal(guard.isInFlight(), true, 'Selesainya permintaan lama tidak boleh melepas lock permintaan baru');
      guard.finish(newer);
      assert.equal(guard.isInFlight(), false);
    });

    await testCase('Wiring statis: cleanup, pause/resume tab, font lokal, hapus loading.html, simpan wallpaper lain', async () => {
      const [compSrc, brandSrc, appSrc, gateSrc, authSrc, cssSrc] = await Promise.all([
        fs.readFile(path.resolve('src/components/MoraJawsLoadingScreen.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/components/MoraJawsBrand.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/App.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/components/AttendanceGate.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/context/AuthContext.tsx'), 'utf8'),
        fs.readFile(path.resolve('src/index.css'), 'utf8'),
      ]);

      // Component hygiene
      assert.equal(compSrc.includes('setInterval('), false, 'Tidak boleh ada setInterval rotasi status');
      assert.equal(compSrc.includes('3000'), false, 'Tidak boleh ada jeda minimum 3 detik');
      assert.ok(compSrc.includes('removeEventListener(\'resize\''));
      assert.ok(compSrc.includes('removeEventListener(\'visibilitychange\''));
      assert.ok(compSrc.includes('startLoop()'));
      assert.ok(compSrc.includes('MoraJawsBrand'));
      assert.ok(compSrc.includes('prefers-reduced-motion: reduce'));
      assert.ok(compSrc.includes('mql.addEventListener(\'change\''));
      assert.ok(brandSrc.includes('if (cancelled) return;'));
      assert.ok(brandSrc.includes('removeEventListener(\'visibilitychange\''));
      assert.ok(brandSrc.includes('prefers-reduced-motion: reduce'));
      assert.ok(brandSrc.includes('cachedWordmark'));

      // App & AttendanceGate wiring
      assert.ok(appSrc.includes('MoraJawsLoadingScreen'));
      assert.ok(appSrc.includes('LOADING_TIMEOUT_MS'));
      assert.ok(appSrc.includes('sessionRetryRef'));
      assert.ok(appSrc.includes('sessionStage'));
      assert.equal(gateSrc.includes('/loading.html'), false, 'AttendanceGate tidak boleh lagi pakai iframe loading.html');
      assert.equal(gateSrc.includes('minTimeDone'), false, 'minTimeDone 3 detik harus dihapus');
      assert.ok(gateSrc.includes('MoraJawsLoadingScreen'));
      assert.ok(gateSrc.includes('retryingRef'));

      // AuthContext minimal additions
      assert.ok(authSrc.includes('sessionStage: SessionStage'));
      assert.ok(authSrc.includes('sessionSeqRef'));

      // Local fonts, Light Theme CSS tokens, and self-hosted Cosmic Dawn artwork
      await fs.access(path.resolve('public/fonts/montserrat-latin.woff2'));
      await fs.access(path.resolve('public/fonts/montserrat-latin-ext.woff2'));
      await fs.access(path.resolve('public/brand/cosmic-launch/desktop.webp'));
      await fs.access(path.resolve('public/brand/cosmic-launch/mobile.webp'));
      await fs.access(path.resolve('public/brand/cosmic-launch/desktop.jpg'));
      await fs.access(path.resolve('public/brand/cosmic-launch/mobile.jpg'));
      assert.ok(cssSrc.includes('/fonts/montserrat-latin.woff2'));
      assert.ok(cssSrc.includes('--mj-cosmic-bg: #fbf8ff;'));
      assert.ok(cssSrc.includes('mix-blend-mode: soft-light;'));
      assert.ok(cssSrc.includes('.mj-cosmic-paused'));
      assert.ok(cssSrc.includes('env(safe-area-inset-top)'));

      // Legacy loading.html deleted while wallpaper assets remain intact for other screens
      await assert.rejects(fs.access(path.resolve('public/loading.html')));
      await fs.access(path.resolve('public/brand/wallpaper-desktop.jpg'));
      await fs.access(path.resolve('public/brand/wallpaper-mobile.jpg'));
    });

    await testCase('Tema Dark Mode Cosmic Night pada session & attendance memakai aset gelap asli dan 13 pulse bars', async () => {
      await fs.access(path.resolve('public/brand/cosmic-launch/desktop-dark.jpg'));
      await fs.access(path.resolve('public/brand/cosmic-launch/mobile-dark.jpg'));

      const sessionDarkHtml = renderToStaticMarkup(
        React.createElement(mod.MoraJawsLoadingScreen, { variant: 'session', theme: 'dark' }),
      );
      const attendanceDarkHtml = renderToStaticMarkup(
        React.createElement(mod.MoraJawsLoadingScreen, {
          variant: 'attendance',
          theme: 'dark',
          isTimeout: true,
          onRetry: () => {},
        }),
      );

      for (const [label, html] of [
        ['session-dark', sessionDarkHtml],
        ['attendance-dark', attendanceDarkHtml],
      ] as const) {
        assert.equal(html.includes('data-loading-theme="dark"'), true, `${label}: wajib atribut data-loading-theme="dark"`);
        assert.equal(html.includes('/brand/cosmic-launch/desktop-dark.jpg'), true, `${label}: wajib desktop-dark.jpg`);
        assert.equal(html.includes('/brand/cosmic-launch/mobile-dark.jpg'), true, `${label}: wajib mobile-dark.jpg`);
        assert.equal(html.includes('/brand/cosmic-launch/desktop.webp'), false, `${label}: tidak boleh memuat aset Light Mode`);
        assert.equal(html.includes('brightness('), false, `${label}: tidak boleh memakai filter brightness`);
        assert.equal(countPulseBars(html), 13, `${label}: harus tepat 13 pulse bars`);
        assert.equal(html.includes('bg-[#A380FE]'), true, `${label}: wajib palet Dark Theme pulse bars`);
        assert.equal(html.includes('bg-[#4DE8FF]'), true, `${label}: wajib palet Dark Theme pulse bars`);
      }

      assert.equal(attendanceDarkHtml.includes(mod.TIMEOUT_LOADING_MESSAGE.attendance), true);
      assert.equal(attendanceDarkHtml.includes('bg-[#7135B5]'), true);
      assert.equal(attendanceDarkHtml.includes('Coba Lagi'), true);

      const cssSrc = await fs.readFile(path.resolve('src/index.css'), 'utf8');
      assert.ok(cssSrc.includes('.mj-cosmic-root[data-loading-theme="dark"]'));
      assert.ok(cssSrc.includes('--mj-cosmic-bg: #0b061a;'));
    });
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
