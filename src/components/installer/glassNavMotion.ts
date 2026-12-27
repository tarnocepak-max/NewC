export interface SpringState {
  position: number;
  velocity: number;
}

export interface LensStretch {
  scaleX: number;
  scaleY: number;
}

export interface TiltAngles {
  rotateX: number;
  rotateY: number;
}

export interface SlotMetrics {
  x: number;
  width: number;
}

export const LENS_STIFFNESS = 340;
export const LENS_DAMPING = 26;
export const MAX_FRAME_DT_SEC = 0.032;
export const MAX_TILT_DEG = 1.6;

/**
 * Pure semi-implicit Euler damped harmonic spring step.
 * Clamps dt so tab-resume spikes never overshoot violently.
 */
export function stepDampedSpring(
  state: SpringState,
  target: number,
  dtSec: number,
  stiffness = LENS_STIFFNESS,
  damping = LENS_DAMPING,
): SpringState {
  const safeDt = Math.max(0, Math.min(dtSec, MAX_FRAME_DT_SEC));
  if (safeDt === 0) return state;
  const displacement = state.position - target;
  const springForce = -stiffness * displacement;
  const dampingForce = -damping * state.velocity;
  const nextVelocity = state.velocity + (springForce + dampingForce) * safeDt;
  const nextPosition = state.position + nextVelocity * safeDt;
  return { position: nextPosition, velocity: nextVelocity };
}

/**
 * Computes subtle liquid-crystal stretch along X and squash along Y
 * while the raised purple glass lens glides quickly between tabs.
 */
export function computeLensStretch(velocityPxPerSec: number): LensStretch {
  const speed = Math.abs(velocityPxPerSec);
  const stretch = Math.min(0.085, speed / 3800);
  const squash = Math.min(0.036, speed / 8400);
  return {
    scaleX: 1 + stretch,
    scaleY: 1 - squash,
  };
}

/**
 * Maps normalized pointer coordinates [0..1] inside the glass capsule
 * into restrained physical 3D tilt degrees.
 */
export function computeTiltFromNormalizedPoint(
  normX: number,
  normY: number,
  maxDeg = MAX_TILT_DEG,
): TiltAngles {
  const clampedX = Math.max(0, Math.min(1, normX));
  const clampedY = Math.max(0, Math.min(1, normY));
  const cx = clampedX - 0.5;
  const cy = clampedY - 0.5;
  return {
    rotateX: Number((-cy * maxDeg * 2).toFixed(3)),
    rotateY: Number((cx * maxDeg * 2).toFixed(3)),
  };
}

/**
 * Pure geometry fallback for evenly distributed capsule slots.
 */
export function computeSlotMetrics(
  itemCount: number,
  activeIndex: number,
  trackWidth: number,
): SlotMetrics | null {
  if (itemCount <= 0 || activeIndex < 0 || activeIndex >= itemCount || trackWidth <= 0) {
    return null;
  }
  const slotWidth = trackWidth / itemCount;
  return {
    x: slotWidth * activeIndex,
    width: slotWidth,
  };
}
