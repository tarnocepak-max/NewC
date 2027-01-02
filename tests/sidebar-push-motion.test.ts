import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  SIDEBAR_CLOSE_DURATION_MS,
  SIDEBAR_OPEN_DURATION_MS,
  parseTranslateX,
  startSidebarPush,
  type AnimHandle,
  type SidebarPushElement,
  type SidebarPushState,
} from '../src/components/sidebarPushMotion.ts';

function makeElement() {
  const calls: Array<{ keyframes: Array<{ transform: string }>; duration: number; cancelled: boolean }> = [];
  const resolvers: Array<() => void> = [];
  const el: SidebarPushElement = {
    dataset: {},
    style: { transform: '', willChange: '' },
    animate(keyframes, options): AnimHandle {
      const record = { keyframes, duration: options.duration, cancelled: false };
      calls.push(record);
      const finished = new Promise<void>((resolve) => {
        resolvers.push(resolve);
      });
      return {
        finished,
        cancel() {
          record.cancelled = true;
        },
      };
    },
  };
  return { el, calls, resolvers };
}

async function main() {
  // 1. Open -> Close -> Open cepat lalu selesai: phase, transform, dan will-change harus bersih.
  {
    const shell = makeElement();
    const rail = makeElement();
    const main = makeElement();
    const state: SidebarPushState = { runId: 0, timer: null, animations: [] };

    const open1 = startSidebarPush({
      shell: shell.el,
      rail: rail.el,
      main: main.el,
      state,
      targetOpen: true,
      width: 200,
      currentMainX: 0,
      isMobile: true,
      reducedMotion: false,
    });
    assert.equal(open1.phase, 'opening');
    assert.equal(open1.durationMs, SIDEBAR_OPEN_DURATION_MS);
    assert.equal(shell.el.dataset.sidebarPhase, 'opening');
    assert.deepEqual(rail.calls[0].keyframes, [
      { transform: 'translate3d(-200px, 0, 0)' },
      { transform: 'translate3d(0px, 0, 0)' },
    ]);
    assert.deepEqual(main.calls[0].keyframes, [
      { transform: 'translate3d(0px, 0, 0)' },
      { transform: 'translate3d(200px, 0, 0)' },
    ]);

    // Tutup di tengah animasi (mainX = 80px)
    const closeMid = startSidebarPush({
      shell: shell.el,
      rail: rail.el,
      main: main.el,
      state,
      targetOpen: false,
      width: 200,
      currentMainX: parseTranslateX('matrix(1, 0, 0, 1, 80, 0)'),
      isMobile: true,
      reducedMotion: false,
    });
    assert.equal(closeMid.phase, 'closing');
    assert.equal(closeMid.durationMs, Math.round(SIDEBAR_CLOSE_DURATION_MS * (80 / 200)));
    assert.equal(rail.calls[0].cancelled, true);
    assert.equal(main.calls[0].cancelled, true);
    assert.deepEqual(rail.calls[1].keyframes, [
      { transform: 'translate3d(-120px, 0, 0)' },
      { transform: 'translate3d(-200px, 0, 0)' },
    ]);

    // Resolusi promise lama dari open1 tidak boleh menghentikan animasi closeMid.
    rail.resolvers[0]();
    main.resolvers[0]();
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(shell.el.dataset.sidebarPhase, 'closing');

    // Buka lagi di tengah close (mainX = 50px), lalu selesaikan.
    const open2 = startSidebarPush({
      shell: shell.el,
      rail: rail.el,
      main: main.el,
      state,
      targetOpen: true,
      width: 200,
      currentMainX: parseTranslateX('matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,50,0,0,1)'),
      isMobile: true,
      reducedMotion: false,
    });
    assert.equal(open2.phase, 'opening');
    assert.equal(rail.calls[1].cancelled, true);
    assert.equal(main.calls[1].cancelled, true);

    rail.resolvers[2]();
    main.resolvers[2]();
    await Promise.resolve();
    await Promise.resolve();

    assert.equal(shell.el.dataset.sidebarPhase, undefined);
    assert.equal(rail.el.style.transform, '');
    assert.equal(rail.el.style.willChange, '');
    assert.equal(main.el.style.transform, '');
    assert.equal(main.el.style.willChange, '');
    assert.equal(state.timer, null);
    assert.equal(state.animations.length, 0);
  }

  // 2. Fallback timer tetap membersihkan state meski promise finished tidak pernah resolve.
  {
    const shell = makeElement();
    const rail = makeElement();
    const main = makeElement();
    const state: SidebarPushState = { runId: 0, timer: null, animations: [] };

    const closePlan = startSidebarPush({
      shell: shell.el,
      rail: rail.el,
      main: main.el,
      state,
      targetOpen: false,
      width: 190,
      currentMainX: 190,
      isMobile: true,
      reducedMotion: false,
    });
    assert.equal(closePlan.phase, 'closing');
    assert.equal(closePlan.durationMs, SIDEBAR_CLOSE_DURATION_MS);

    await new Promise((r) => setTimeout(r, SIDEBAR_CLOSE_DURATION_MS + 70));
    assert.equal(shell.el.dataset.sidebarPhase, undefined);
    assert.equal(rail.el.style.transform, '');
    assert.equal(rail.el.style.willChange, '');
    assert.equal(main.el.style.transform, '');
    assert.equal(main.el.style.willChange, '');
    assert.equal(state.timer, null);
  }

  // 3. Desktop (>=1024px) & prefers-reduced-motion: tidak ada animasi dan state akhir langsung bersih.
  {
    const shell = makeElement();
    const rail = makeElement();
    const main = makeElement();
    const state: SidebarPushState = { runId: 0, timer: null, animations: [] };

    const desktopPlan = startSidebarPush({
      shell: shell.el,
      rail: rail.el,
      main: main.el,
      state,
      targetOpen: true,
      width: 232,
      currentMainX: 0,
      isMobile: false,
      reducedMotion: false,
    });
    assert.equal(desktopPlan.animate, false);
    assert.equal(rail.calls.length, 0);
    assert.equal(shell.el.dataset.sidebarPhase, undefined);

    const reducedPlan = startSidebarPush({
      shell: shell.el,
      rail: rail.el,
      main: main.el,
      state,
      targetOpen: true,
      width: 190,
      currentMainX: 0,
      isMobile: true,
      reducedMotion: true,
    });
    assert.equal(reducedPlan.animate, false);
    assert.equal(rail.calls.length, 0);
    assert.equal(shell.el.dataset.sidebarPhase, undefined);
  }

  // 4. Kontrak CSS & AppShell: scoped <1024px, tanpa transisi grid/box-shadow, fallback solid saat animasi, resetKey utuh.
  {
    const css = fs.readFileSync('src/index.css', 'utf8');
    const mobileBlockStart = css.indexOf('@media (max-width: 1023px)');
    assert.ok(mobileBlockStart > 0, 'Harus ada blok @media (max-width: 1023px)');
    const mobileBlockEnd = css.indexOf('/* Keep pushed TopBar', mobileBlockStart);
    const mobileBlock = css.slice(mobileBlockStart, mobileBlockEnd);
    assert.ok(mobileBlock.includes('transition: none;'), 'Grid & rail harus tanpa transisi di <1024px');
    assert.ok(mobileBlock.includes('backdrop-filter: none;'), 'Blur harus dimatikan hanya selama animasi');
    assert.ok(mobileBlock.includes('var(--mj-hw-glass-bg-fallback)'), 'Harus memakai latar solid fallback');
    assert.ok(mobileBlock.includes('will-change: transform;'), 'Harus menggunakan will-change saat animasi');
    const restingDarkRailMatch = css.match(
      /\.dark\s+\.ios-glass-surface,\s*\[data-theme="dark"\]\s+\.ios-glass-surface\s*\{([\s\S]*?)\}/,
    );
    assert.ok(restingDarkRailMatch, 'Aturan dark mode .ios-glass-surface harus ada');
    const restingDarkRailBody = restingDarkRailMatch[1];
    const restingDarkBg = restingDarkRailBody.match(/background:\s*([^;]+);/)?.[1]?.trim();
    assert.equal(restingDarkBg, 'var(--color-card)', 'Latar dark sidebar saat diam harus var(--color-card)');
    assert.ok(restingDarkRailBody.includes('color: var(--color-ink);'), 'Teks default dark sidebar harus var(--color-ink)');
    assert.ok(restingDarkRailBody.includes('border: 1px solid var(--color-border);'), 'Garis tepi dark sidebar harus var(--color-border)');
    assert.ok(!restingDarkRailBody.includes('inset'), 'Dark sidebar tidak boleh memiliki kilau putih inset');
    assert.ok(restingDarkRailBody.includes('backdrop-filter: none;'), 'Dark sidebar solid tanpa backdrop-filter');

    const animDarkRailMatch = mobileBlock.match(
      /\.dark\s+\.mj-sidebar-shell\[data-sidebar-phase='opening'\]\s+\.mj-sidebar-rail\.ios-glass-surface,[\s\S]*?\[data-theme="dark"\]\s+\.mj-sidebar-shell\[data-sidebar-phase='opening'\]\s+\.mj-sidebar-rail\.ios-glass-surface,[\s\S]*?\.dark\s+\.mj-sidebar-shell\[data-sidebar-phase='closing'\]\s+\.mj-sidebar-rail\.ios-glass-surface,[\s\S]*?\[data-theme="dark"\]\s+\.mj-sidebar-shell\[data-sidebar-phase='closing'\]\s+\.mj-sidebar-rail\.ios-glass-surface\s*\{([\s\S]*?)\}/,
    );
    assert.ok(animDarkRailMatch, 'Aturan dark mode (.dark & [data-theme="dark"]) saat opening/closing harus ada');
    const animDarkBg = animDarkRailMatch[1].match(/background:\s*([^;]+);/)?.[1]?.trim();
    assert.equal(animDarkBg, restingDarkBg, 'Warna latar dark sidebar saat opening/closing harus sama persis dengan warna diam');
    assert.equal(animDarkBg, 'var(--color-card)', 'Latar animasi dark sidebar harus var(--color-card)');

    const darkActiveMatch = css.match(
      /\.dark\s+\.mj-sidebar-active,\s*\[data-theme="dark"\]\s+\.mj-sidebar-active\s*\{([\s\S]*?)\}/,
    );
    assert.ok(darkActiveMatch, 'Aturan dark mode .mj-sidebar-active harus ada');
    assert.ok(
      darkActiveMatch[1].includes('linear-gradient(135deg, var(--color-brand-grad-start) 0%, var(--color-brand-grad-end) 100%)'),
      'Item aktif dark sidebar harus memakai gradasi brand Midnight',
    );
    assert.ok(darkActiveMatch[1].includes('color: #ffffff;'), 'Item aktif dark sidebar harus memakai teks putih');

    const darkCollapseMatch = css.match(
      /\.dark\s+\.mj-sidebar-collapse-btn,\s*\[data-theme="dark"\]\s+\.mj-sidebar-collapse-btn\s*\{([\s\S]*?)\}/,
    );
    assert.ok(darkCollapseMatch, 'Aturan dark mode .mj-sidebar-collapse-btn harus ada');
    assert.ok(darkCollapseMatch[1].includes('color: var(--color-ink);'), 'Tombol ciutkan dark sidebar harus memakai var(--color-ink)');
    assert.ok(!darkCollapseMatch[1].includes('inset'), 'Tombol ciutkan dark sidebar tidak boleh memiliki kilau inset');

    // Pastikan kontras teks >= 4.5:1 serta ikon & garis fokus >= 3:1 pada latar diam & animasi (var(--color-card)).
    const parseHex = (hex: string) => {
      const clean = hex.replace('#', '');
      return [0, 2, 4].map((i) => Number.parseInt(clean.slice(i, i + 2), 16));
    };
    const relLum = (rgb: number[]) => {
      const [r, g, b] = rgb.map((v) => {
        const c = v / 255;
        return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrastRatio = (a: number[], b: number[]) => {
      const l1 = relLum(a);
      const l2 = relLum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const darkBlock = css.slice(css.indexOf('.dark,'));
    const token = (name: string) => {
      const hex = darkBlock.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6});`))?.[1];
      assert.ok(hex, `Token ${name} (dark) harus ada`);
      return parseHex(hex);
    };
    const darkCard = token('--color-card');
    const darkSurface = token('--color-surface');
    const darkHover = token('--color-hover');
    const darkSelected = token('--color-selected');
    const darkInk = token('--color-ink');
    const darkInkSecondary = token('--color-ink-secondary');
    const darkAccentText = token('--color-accent-text');
    const darkDangerFg = token('--neon-danger-fg');
    const darkGradStart = token('--color-brand-grad-start');
    const darkGradEnd = token('--color-brand-grad-end');
    const darkFocus = token('--color-focus-outline');
    const darkGradMid = darkGradStart.map((c, i) => (c + darkGradEnd[i]) / 2);
    const white = parseHex('#ffffff');

    assert.ok(contrastRatio(darkInk, darkCard) >= 4.5, 'Kontras --color-ink pada sidebar dark harus >= 4.5:1');
    assert.ok(contrastRatio(darkInkSecondary, darkCard) >= 4.5, 'Kontras --color-ink-secondary pada sidebar dark harus >= 4.5:1');
    assert.ok(contrastRatio(darkAccentText, darkCard) >= 4.5, 'Kontras --color-accent-text pada sidebar dark harus >= 4.5:1');
    assert.ok(contrastRatio(darkDangerFg, darkCard) >= 4.5, 'Kontras logout --neon-danger-fg pada sidebar dark harus >= 4.5:1');
    assert.ok(contrastRatio(darkInk, darkSurface) >= 3.0, 'Kontras ikon tombol ciutkan pada --color-surface harus >= 3:1');
    assert.ok(contrastRatio(darkAccentText, darkHover) >= 3.0, 'Kontras ikon hover tombol ciutkan harus >= 3:1');
    assert.ok(contrastRatio(white, darkGradStart) >= 4.5, 'Kontras teks putih pada grad-start aktif harus >= 4.5:1');
    assert.ok(contrastRatio(white, darkGradMid) >= 4.5, 'Kontras teks putih pada grad-mid aktif harus >= 4.5:1');
    assert.ok(contrastRatio(white, darkGradEnd) >= 4.5, 'Kontras teks putih pada grad-end aktif harus >= 4.5:1');
    assert.ok(contrastRatio(darkFocus, darkCard) >= 3.0, 'Kontras garis fokus pada --color-card harus >= 3:1');
    assert.ok(contrastRatio(darkFocus, darkSurface) >= 3.0, 'Kontras garis fokus pada --color-surface harus >= 3:1');
    assert.ok(contrastRatio(darkFocus, darkHover) >= 3.0, 'Kontras garis fokus pada --color-hover harus >= 3:1');
    assert.ok(contrastRatio(darkFocus, darkSelected) >= 3.0, 'Kontras garis fokus pada --color-selected harus >= 3:1');

    const appShell = fs.readFileSync('src/components/AppShell.tsx', 'utf8');
    assert.ok(appShell.includes('const sidebarResetKey = `${sidebarOpen}`;'), 'SidebarNeonButton resetKey tidak boleh diubah');
  }

  console.log('sidebar-push-motion tests passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
