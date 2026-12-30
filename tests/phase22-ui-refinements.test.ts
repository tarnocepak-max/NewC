import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';

async function runTests(): Promise<void> {
  const [indexCss, topBarSrc, liveChatSrc, woInfoSrc, inboxCss, loginSrc, loginCss] =
    await Promise.all([
      fs.readFile(path.resolve('src/index.css'), 'utf8'),
      fs.readFile(path.resolve('src/components/FloatingTopBar.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/pages/LiveChatPage.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/components/WoInfoModal.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/pages/livechat-inbox-glass.css'), 'utf8'),
      fs.readFile(path.resolve('src/pages/LoginPage.tsx'), 'utf8'),
      fs.readFile(path.resolve('src/pages/login-glass.css'), 'utf8'),
    ]);

  // B. FloatingTopBar dark theme surface (no white translucent surface in dark selector)
  const darkTopbarMatch = indexCss.match(
    /\.floating-topbar\[data-topbar-theme="dark"\]\s*\{[\s\S]*?\}/,
  );
  assert.ok(darkTopbarMatch, 'Dark FloatingTopBar rule must exist');
  assert.doesNotMatch(darkTopbarMatch[0], /rgba\(255,\s*255,\s*255,\s*0\.62\)/);
  assert.match(darkTopbarMatch[0], /rgba\(22,\s*13,\s*41,\s*0\.94\)/);
  assert.match(indexCss, /\.floating-topbar\[data-topbar-theme="dark"\]\s+\.topbar-btn/);
  assert.doesNotMatch(topBarSrc, /classList\.add\(['"]dark['"]\)/);

  // C. LiveChat & WoInfoModal render StatusText in dark mode + scoped dark neon tokens
  assert.doesNotMatch(woInfoSrc, /isDark\s*\?\s*<span[^>]*>\{order\.status\}<\/span>/);
  assert.match(woInfoSrc, /<StatusText\s+status=\{order\.status\}\s*\/>/);
  assert.doesNotMatch(liveChatSrc, /isDark\s*\?\s*<span[^>]*>\{wo\.status\}<\/span>/);
  assert.match(liveChatSrc, /<StatusText\s+status=\{wo\.status\}\s*\/>/);
  const lcDarkMatch = indexCss.match(/\[data-livechat-theme="dark"\]\s*\{[\s\S]*?\}/);
  assert.ok(lcDarkMatch, 'LiveChat dark theme token block must exist');
  assert.match(lcDarkMatch[0], /--neon-success-fg:\s*#86efac/);
  assert.match(lcDarkMatch[0], /--neon-danger-fg:\s*#fca5a5/);
  assert.match(indexCss, /\[data-livechat-theme="dark"\]\s+\.wo-status-glass-pill/);

  // D. LiveChat unread pill/badge/time typography >= 12px & no truncation
  assert.doesNotMatch(inboxCss, /font-size:\s*(?:9\.5|10|10\.5)px/);
  assert.match(
    inboxCss,
    /\[data-livechat-theme\]\s+\.mj-livechat-inbox-glass\s+\.mj-inbox-unread-pill\s*\{[\s\S]*?font-size:\s*12px;[\s\S]*?white-space:\s*nowrap;[\s\S]*?flex-shrink:\s*0;[\s\S]*?overflow:\s*visible;[\s\S]*?text-overflow:\s*clip;/,
  );
  assert.match(liveChatSrc, /totalUnread > 99 \? '99\+' : totalUnread/);
  assert.match(liveChatSrc, /max=\{99\}/);

  // E. Modal close button touch target >= 44x44px
  assert.doesNotMatch(liveChatSrc, /aria-label="Tutup dialog"[\s\S]{0,260}w-\[40px\] h-\[40px\]/);
  assert.match(liveChatSrc, /aria-label="Tutup dialog"[\s\S]{0,260}w-\[44px\] h-\[44px\]/);

  // F. FloatingTopBar immediate action (decoupled from press timer, deduplication intact)
  assert.doesNotMatch(topBarSrc, /ACTION_DELAY_MS/);
  assert.doesNotMatch(topBarSrc, /actionTimerRef/);
  assert.match(topBarSrc, /PRESS_DURATION_MS = 130/);
  assert.match(topBarSrc, /inFlightRef\.current/);
  assert.match(topBarSrc, /handledByPointerRef\.current/);
  assert.match(topBarSrc, /prefersReducedMotion\(\)/);

  // G. Login selective ambient reduction (keep both JPGs, overlay, 2 opposing blobs, panel, sheen)
  assert.match(loginCss, /morajaws-login-glass-bg-mobile\.jpg/);
  assert.match(loginCss, /morajaws-login-glass-bg-desktop\.jpg/);
  assert.doesNotMatch(loginSrc, /login-liquid-blob-pearl/);
  assert.doesNotMatch(loginSrc, /login-liquid-blob-mist/);
  assert.match(loginSrc, /login-liquid-blob-violet/);
  assert.match(loginSrc, /login-liquid-blob-lilac/);
  assert.match(loginCss, /\.login-glass-panel::after/);

  // H. LiveChat parent blur(12px) kept, child backdrop-filter removed
  assert.match(inboxCss, /backdrop-filter:\s*blur\(12px\)\s+saturate\(145%\)/);
  assert.doesNotMatch(inboxCss, /backdrop-filter:\s*blur\(8px\)/);

  console.log('phase22-ui-refinements.test.ts: PASS');
}

await runTests();
