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
    assert.match(
      mobileBlock,
      /\.dark\s+\.mj-sidebar-shell\[data-sidebar-phase='opening'\]\s+\.mj-sidebar-rail\.ios-glass-surface,[\s\S]*?\[data-theme="dark"\]\s+\.mj-sidebar-shell\[data-sidebar-phase='opening'\]\s+\.mj-sidebar-rail\.ios-glass-surface,[\s\S]*?\.dark\s+\.mj-sidebar-shell\[data-sidebar-phase='closing'\]\s+\.mj-sidebar-rail\.ios-glass-surface,[\s\S]*?\[data-theme="dark"\]\s+\.mj-sidebar-shell\[data-sidebar-phase='closing'\]\s+\.mj-sidebar-rail\.ios-glass-surface\s*\{[\s\S]*?background:\s*var\(--color-card\);/,
      'Dark mode (.dark & [data-theme="dark"]) saat opening/closing harus memakai latar solid gelap var(--color-card)',
    );

    const appShell = fs.readFileSync('src/components/AppShell.tsx', 'utf8');
    assert.ok(appShell.includes('const sidebarResetKey = `${sidebarOpen}`;'), 'SidebarNeonButton resetKey tidak boleh diubah');
  }

  console.log('sidebar-push-motion tests passed');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
