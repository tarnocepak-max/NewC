export const SIDEBAR_OPEN_DURATION_MS = 250;
export const SIDEBAR_CLOSE_DURATION_MS = 200;
export const SIDEBAR_PUSH_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
export const SIDEBAR_DESKTOP_QUERY = '(min-width: 1024px)';
export const SIDEBAR_SETTLE_GRACE_MS = 40;

export type SidebarPushPhase = 'opening' | 'closing';

export interface SidebarPushPlan {
  animate: boolean;
  phase: SidebarPushPhase | null;
  durationMs: number;
  fromRailX: number;
  toRailX: number;
  fromMainX: number;
  toMainX: number;
}

export interface AnimHandle {
  cancel: () => void;
  finished?: Promise<unknown>;
}

export interface SidebarPushElement {
  dataset: Record<string, string | undefined>;
  style: { transform: string; willChange: string };
  animate?: (
    keyframes: Array<{ transform: string }>,
    options: { duration: number; easing: string; fill: 'none' },
  ) => AnimHandle;
}

export interface SidebarPushState {
  runId: number;
  timer: ReturnType<typeof setTimeout> | null;
  animations: AnimHandle[];
}

export function parseTranslateX(transform: string | null | undefined): number {
  if (!transform || transform === 'none') return 0;
  const m2d = transform.match(/^matrix\(([^)]+)\)$/);
  if (m2d) {
    const tx = Number.parseFloat(m2d[1].split(',')[4] ?? '');
    return Number.isFinite(tx) ? tx : 0;
  }
  const m3d = transform.match(/^matrix3d\(([^)]+)\)$/);
  if (m3d) {
    const tx = Number.parseFloat(m3d[1].split(',')[12] ?? '');
    return Number.isFinite(tx) ? tx : 0;
  }
  return 0;
}

export function computeSidebarPushPlan(input: {
  targetOpen: boolean;
  width: number;
  currentMainX: number;
  isMobile: boolean;
  reducedMotion: boolean;
}): SidebarPushPlan {
  const { targetOpen, width, currentMainX, isMobile, reducedMotion } = input;
  if (!isMobile || reducedMotion || !Number.isFinite(width) || width <= 0) {
    return {
      animate: false,
      phase: null,
      durationMs: 0,
      fromRailX: 0,
      toRailX: 0,
      fromMainX: 0,
      toMainX: 0,
    };
  }
  const fromMainX = Math.min(width, Math.max(0, Number.isFinite(currentMainX) ? currentMainX : 0));
  const toMainX = targetOpen ? width : 0;
  const distance = Math.abs(toMainX - fromMainX);
  if (distance < 0.5) {
    return {
      animate: false,
      phase: null,
      durationMs: 0,
      fromRailX: 0,
      toRailX: 0,
      fromMainX: toMainX,
      toMainX,
    };
  }
  const baseDuration = targetOpen ? SIDEBAR_OPEN_DURATION_MS : SIDEBAR_CLOSE_DURATION_MS;
  return {
    animate: true,
    phase: targetOpen ? 'opening' : 'closing',
    durationMs: Math.max(1, Math.round(baseDuration * (distance / width))),
    fromRailX: fromMainX - width,
    toRailX: targetOpen ? 0 : -width,
    fromMainX,
    toMainX,
  };
}

export function clearSidebarPush(
  shell: Pick<SidebarPushElement, 'dataset'> | null,
  rail: Pick<SidebarPushElement, 'style'> | null,
  main: Pick<SidebarPushElement, 'style'> | null,
  state: SidebarPushState,
): void {
  state.runId += 1;
  if (state.timer !== null) {
    clearTimeout(state.timer);
    state.timer = null;
  }
  for (const anim of state.animations) {
    try {
      anim.cancel();
    } catch {
      // Ignore already detached or cancelled animations.
    }
  }
  state.animations = [];
  if (shell) {
    delete shell.dataset.sidebarPhase;
  }
  if (rail) {
    rail.style.transform = '';
    rail.style.willChange = '';
  }
  if (main) {
    main.style.transform = '';
    main.style.willChange = '';
  }
}

export function startSidebarPush(params: {
  shell: Pick<SidebarPushElement, 'dataset'>;
  rail: Pick<SidebarPushElement, 'style' | 'animate'>;
  main: Pick<SidebarPushElement, 'style' | 'animate'>;
  state: SidebarPushState;
  targetOpen: boolean;
  width: number;
  currentMainX: number;
  isMobile: boolean;
  reducedMotion: boolean;
}): SidebarPushPlan {
  const { shell, rail, main, state, targetOpen, width, currentMainX, isMobile, reducedMotion } = params;
  const wasAnimating = Boolean(shell.dataset.sidebarPhase);
  const effectiveMainX = wasAnimating ? currentMainX : targetOpen ? 0 : width;

  clearSidebarPush(shell, rail, main, state);

  const plan = computeSidebarPushPlan({
    targetOpen,
    width,
    currentMainX: effectiveMainX,
    isMobile,
    reducedMotion,
  });

  if (!plan.animate || !plan.phase || typeof rail.animate !== 'function' || typeof main.animate !== 'function') {
    return { ...plan, animate: false, phase: null, durationMs: 0 };
  }

  const runId = state.runId;
  shell.dataset.sidebarPhase = plan.phase;
  const opts = { duration: plan.durationMs, easing: SIDEBAR_PUSH_EASING, fill: 'none' as const };
  const railAnim = rail.animate(
    [
      { transform: `translate3d(${plan.fromRailX}px, 0, 0)` },
      { transform: `translate3d(${plan.toRailX}px, 0, 0)` },
    ],
    opts,
  );
  const mainAnim = main.animate(
    [
      { transform: `translate3d(${plan.fromMainX}px, 0, 0)` },
      { transform: `translate3d(${plan.toMainX}px, 0, 0)` },
    ],
    opts,
  );
  state.animations = [railAnim, mainAnim];

  const finish = () => {
    if (state.runId !== runId) return;
    clearSidebarPush(shell, rail, main, state);
  };

  // Fallback timer guarantees final idle state even if finished never resolves.
  state.timer = setTimeout(finish, plan.durationMs + SIDEBAR_SETTLE_GRACE_MS);
  if (railAnim.finished && mainAnim.finished) {
    Promise.all([railAnim.finished, mainAnim.finished]).then(finish, () => {});
  }

  return plan;
}
