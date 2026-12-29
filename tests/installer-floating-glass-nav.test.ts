import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  computeLensStretch,
  computeSlotMetrics,
  computeTiltFromNormalizedPoint,
  stepDampedSpring,
} from '../src/components/installer/glassNavMotion';

// 1. Spring converges smoothly toward target without NaN/explosions
{
  let state = { position: 0, velocity: 0 };
  for (let i = 0; i < 120; i++) {
    state = stepDampedSpring(state, 200, 1 / 60);
    assert.ok(Number.isFinite(state.position));
    assert.ok(Number.isFinite(state.velocity));
  }
  assert.ok(Math.abs(state.position - 200) < 0.5, `Expected convergence near 200, got ${state.position}`);
  assert.ok(Math.abs(state.velocity) < 5, `Expected settled velocity, got ${state.velocity}`);
}

// 2. Huge dt spikes (e.g. background tab resume) are clamped safely
{
  const normal = stepDampedSpring({ position: 0, velocity: 0 }, 100, 0.032);
  const spike = stepDampedSpring({ position: 0, velocity: 0 }, 100, 10.0);
  assert.deepEqual(spike, normal, 'dt > 0.032s must be clamped identically');
}

// 3. Liquid-crystal stretch reacts to velocity and stays bounded
{
  const idle = computeLensStretch(0);
  assert.equal(idle.scaleX, 1);
  assert.equal(idle.scaleY, 1);

  const fast = computeLensStretch(99999);
  assert.ok(fast.scaleX > 1 && fast.scaleX <= 1.085);
  assert.ok(fast.scaleY < 1 && fast.scaleY >= 0.964);
}

// 4. 3D tilt stays clamped and centered at neutral
{
  const center = computeTiltFromNormalizedPoint(0.5, 0.5);
  assert.equal(center.rotateX, 0);
  assert.equal(center.rotateY, 0);

  const corner = computeTiltFromNormalizedPoint(-5, 9, 1.6);
  assert.ok(Math.abs(corner.rotateX) <= 1.6);
  assert.ok(Math.abs(corner.rotateY) <= 1.6);
}

// 5. Slot metrics handle dynamic counts and invalid inputs safely
{
  assert.equal(computeSlotMetrics(0, 0, 320), null);
  assert.equal(computeSlotMetrics(5, -1, 320), null);
  assert.equal(computeSlotMetrics(5, 5, 320), null);
  assert.equal(computeSlotMetrics(5, 2, 0), null);

  const slot = computeSlotMetrics(5, 2, 350);
  assert.deepEqual(slot, { x: 140, width: 70 });
}

// 6. Role isolation check: InstallerFloatingGlassNav is ONLY used inside the isInstaller branch
{
  const appShellSource = fs.readFileSync('src/components/AppShell.tsx', 'utf8');
  const matches = appShellSource.match(/<InstallerFloatingGlassNav\b/g) ?? [];
  assert.equal(matches.length, 1, 'InstallerFloatingGlassNav should appear exactly once in AppShell');

  const installerBranchStart = appShellSource.indexOf('if (isInstaller)');
  const navUsageIndex = appShellSource.indexOf('<InstallerFloatingGlassNav');
  const otherRolesReturnIndex = appShellSource.indexOf('data-sidebar-open=');
  assert.ok(installerBranchStart > 0 && navUsageIndex > installerBranchStart && navUsageIndex < otherRolesReturnIndex,
    'InstallerFloatingGlassNav must remain strictly inside the isInstaller branch');
}

// 7. Scoped CSS check: zero cyan/teal/pink hex accents in the new glass nav block
{
  const css = fs.readFileSync('src/index.css', 'utf8');
  const start = css.indexOf('@keyframes mj-glass-idle-float');
  assert.ok(start > 0, 'Expected scoped Installer glass CSS block');
  const end = css.indexOf('.mj-cosmic-root', start);
  const block = end > start ? css.slice(start, end) : css.slice(start);
  const blockNoComments = block.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(block.includes('@media (prefers-reduced-motion: reduce)'), 'Must include reduced-motion fallback');
  assert.ok(block.includes('@supports ((backdrop-filter: blur(1px))'), 'Must include backdrop-filter fallback');
  assert.ok(!/65ddf5|06b6d4|22d3ee|ec4899|14b8a6|cyan|teal|pink/i.test(blockNoComments), 'No cyan/teal/pink accents allowed');
}

console.log('installer-floating-glass-nav tests passed');
