import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createFullscreenCounter } from '../src/context/FullscreenChromeContext.js';

interface TestResult {
  name: string;
  status: 'PASS' | 'FAIL';
  detail?: string;
}

interface FullviewModules {
  WoDetailHeader: React.ComponentType<Record<string, unknown>>;
  WoActionFooter: React.ComponentType<Record<string, unknown>>;
  WoLiveChatFab: React.ComponentType<Record<string, unknown>>;
}

async function withFullviewModules<T>(fn: (mods: FullviewModules) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.wo-fullview.tmp.mjs');
  const virtualEntry = `
    export { WoDetailHeader } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoDetailHeader.tsx'))};
    export { WoActionFooter } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoActionFooter.tsx'))};
    export { WoLiveChatFab } from ${JSON.stringify(path.resolve('src/components/installer/detail/WoLiveChatFab.tsx'))};
  `;
  await build({
    stdin: {
      contents: virtualEntry,
      resolveDir: path.resolve('.'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    plugins: [
      {
        name: 'stub-live-chat-thread-for-fullview-test',
        setup(buildApi) {
          buildApi.onResolve({ filter: /^\.\.\/\.\.\/LiveChatThread$/ }, () => ({
            path: 'live-chat-thread-stub',
            namespace: 'stub',
          }));
          buildApi.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
            contents: `
              import React from 'react';
              export function LiveChatThread() {
                return React.createElement('div', { 'data-testid': 'stub-livechat-thread' });
              }
            `,
            loader: 'js',
            resolveDir: path.resolve('.'),
          }));
        },
      },
    ],
    define: {
      'import.meta.env': '{}',
    },
  });
  try {
    const mods = (await import(pathToFileURL(outFile).href)) as FullviewModules;
    return await fn(mods);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

const results: TestResult[] = [];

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

async function runTests() {
  await testCase('createFullscreenCounter: dukung tumpukan overlay, idempoten, dan tanpa underflow', () => {
    const history: number[] = [];
    const counter = createFullscreenCounter((n) => history.push(n));

    assert.equal(counter.getCount(), 0);
    const releaseWo = counter.acquire();
    assert.equal(counter.getCount(), 1);

    const releaseChat = counter.acquire();
    assert.equal(counter.getCount(), 2);

    // Tutup LiveChat terlebih dulu (mis. tombol Kembali Android) -> WO tetap fullscreen
    releaseChat();
    assert.equal(counter.getCount(), 1);

    // Cleanup ganda (StrictMode / race unmount) tidak boleh menurunkan counter lagi
    releaseChat();
    assert.equal(counter.getCount(), 1);

    // Tutup Detail WO -> counter kembali 0, navigasi bawah tampil kembali
    releaseWo();
    assert.equal(counter.getCount(), 0);

    // Cleanup ganda saat sudah 0 tetap aman
    releaseWo();
    assert.equal(counter.getCount(), 0);

    // Reset juga aman
    const releaseOther = counter.acquire();
    assert.equal(counter.getCount(), 1);
    counter.reset();
    assert.equal(counter.getCount(), 0);
    releaseOther();
    assert.equal(counter.getCount(), 0);

    assert.deepEqual(history, [1, 2, 1, 0, 1, 0, 0]);
  });

  await withFullviewModules(async ({ WoDetailHeader, WoActionFooter, WoLiveChatFab }) => {
    await testCase('WoDetailHeader: tombol Chat WO 44px tampil khusus HP dengan badge unread', () => {
      const baseProps = {
        woNumber: 'WO-2026-0777',
        checkinStartIso: null,
        nowMs: Date.now(),
        installerName: 'Budi Santoso',
        installerEmail: 'budi@morajaws.id',
        contractor: 'Mitra A',
        area: 'Jakarta Selatan',
        isOnline: true,
        onBack: () => {},
      };

      const withoutChat = renderToStaticMarkup(React.createElement(WoDetailHeader, baseProps));
      assert.equal(withoutChat.includes('aria-label="Chat WO"'), false);

      const zeroUnread = renderToStaticMarkup(
        React.createElement(WoDetailHeader, {
          ...baseProps,
          mobileFullscreen: true,
          unreadCount: 0,
          onOpenChat: () => {},
        }),
      );
      assert.equal(zeroUnread.includes('aria-label="Chat WO"'), true);
      assert.equal(zeroUnread.includes('md:hidden'), true);
      assert.equal(zeroUnread.includes('min-w-[44px]'), true);
      assert.equal(zeroUnread.includes('min-h-[44px]'), true);
      assert.equal(zeroUnread.includes('belum dibaca'), false);
      assert.equal(zeroUnread.includes('z-chrome-popover'), true);
      assert.equal(zeroUnread.includes('relative shrink-0 overflow-visible'), true);
      assert.equal(zeroUnread.includes('pt-[calc(8px+env(safe-area-inset-top))]'), true);

      const withUnread = renderToStaticMarkup(
        React.createElement(WoDetailHeader, {
          ...baseProps,
          mobileFullscreen: true,
          unreadCount: 4,
          onOpenChat: () => {},
        }),
      );
      assert.equal(withUnread.includes('>4<'), true);
      assert.equal(withUnread.includes('4 pesan belum dibaca'), true);

      const cappedUnread = renderToStaticMarkup(
        React.createElement(WoDetailHeader, {
          ...baseProps,
          mobileFullscreen: false,
          unreadCount: 150,
          onOpenChat: () => {},
        }),
      );
      assert.equal(cappedUnread.includes('>150<'), true);
      assert.equal(cappedUnread.includes('sticky'), true);
      assert.equal(cappedUnread.includes('!top-[calc(78px+env(safe-area-inset-top))]'), true);
    });

    await testCase('WoActionFooter: fullview HP menempel bawah 100dvh + safe area; desktop sticky di atas nav', () => {
      const baseProps = {
        hasCheckin: true,
        locked: false,
        hasQueuedReport: false,
        mandatoryFilled: 2,
        mandatoryTotal: 3,
        totalFilled: 3,
        totalSlots: 9,
        onCheckin: () => {},
        onScanBarcode: () => {},
        onCompleted: () => {},
        onUnsuccess: () => {},
        onBack: () => {},
      };

      const mobileFooter = renderToStaticMarkup(
        React.createElement(WoActionFooter, {
          ...baseProps,
          mobileFullscreen: true,
          bottomOffsetPx: 56,
        }),
      );
      assert.equal(mobileFooter.includes('absolute bottom-0 left-0 right-0'), true);
      assert.equal(mobileFooter.includes('env(safe-area-inset-bottom)'), true);

      const desktopFooter = renderToStaticMarkup(
        React.createElement(WoActionFooter, {
          ...baseProps,
          mobileFullscreen: false,
          bottomOffsetPx: 56,
        }),
      );
      assert.equal(desktopFooter.includes('sticky z-app-chrome'), true);
      assert.equal(desktopFooter.includes('bottom:56px'), true);
    });

    await testCase('WoLiveChatFab: mode desktopOnly tersembunyi di HP dan perhitungkan offset nav bawah', () => {
      const html = renderToStaticMarkup(
        React.createElement(WoLiveChatFab, {
          unreadCount: 2,
          desktopOnly: true,
          bottomOffsetPx: 100,
          bottomNavOffsetPx: 56,
          onClick: () => {},
        }),
      );
      assert.equal(html.includes('hidden md:flex'), true);
      assert.equal(html.includes('calc(156px + 12px)'), true);
      assert.equal(html.includes('calc(50% - 360px - 62px)'), true);
      assert.equal(html.includes('>2<'), true);
    });
  });

  await testCase('Wiring statis: AppShell, LiveChatFullviewOverlay, dan InstallerWoFlow berbagi context fullscreen', async () => {
    const [appShellSrc, overlaySrc, woFlowSrc] = await Promise.all([
      fs.readFile(path.resolve('src/components/AppShell.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/components/chat/LiveChatFullviewOverlay.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/components/installer/InstallerWoFlow.tsx'), 'utf8'),
    ]);

    assert.ok(appShellSrc.includes('<FullscreenChromeProvider>'), 'AppShell harus menyediakan FullscreenChromeProvider');
    assert.ok(appShellSrc.includes('showInstallerBottomNav && ('), 'Navigasi bawah harus dilepas secara kondisional, bukan ditimpa z-index');
    assert.ok(overlaySrc.includes('useFullscreenChrome(open)'), 'LiveChatFullviewOverlay harus memakai useFullscreenChrome(open)');
    assert.ok(woFlowSrc.includes('useFullscreenChrome(true)'), 'InstallerWoFlow harus memakai useFullscreenChrome(true)');
    assert.ok(woFlowSrc.includes('scrollRoot={isMobileFullscreen ? scrollRootEl : null}'), 'TicketReportsSection harus memakai scrollRoot mobile saat fullview');
    assert.ok(woFlowSrc.includes('desktopOnly'), 'WoLiveChatFab di Detail WO harus desktopOnly');
  });

  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

runTests().catch((err) => {
  console.error(err);
  process.exit(1);
});
