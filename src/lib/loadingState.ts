import type { SessionStage } from '../context/AuthContext';

export const LOADING_TIMEOUT_MS = 15_000;

export const MIN_LOADING_MS = 3000;

export const OFFLINE_STATUS_TEXT =
  'Tidak ada koneksi internet. Periksa jaringan Anda lalu coba lagi.';

export function resolveSessionStageText(stage: SessionStage, isOnline: boolean): string {
  if (!isOnline) {
    return OFFLINE_STATUS_TEXT;
  }
  if (stage === 'verifying_profile') {
    return 'Menghubungkan sistem...';
  }
  return 'Memeriksa sesi pengguna...';
}

export function resolveAttendanceStageText(isOnline: boolean): string {
  if (!isOnline) {
    return OFFLINE_STATUS_TEXT;
  }
  return 'Memeriksa absensi...';
}

export interface LatestRequestGuard {
  /** Attempts to start a retry/request. Returns null if one is already in flight. */
  start: () => number | null;
  /** Checks whether a completed sequence is still the latest active attempt. */
  isLatest: (seq: number) => boolean;
  /** Marks the attempt complete (clears in-flight lock only if it matches the latest attempt). */
  finish: (seq: number) => void;
  /** Starts a fresh superseding attempt even if an older hung request has not settled yet. */
  supersede: () => number;
  /** True while a guarded retry attempt is actively in flight. */
  isInFlight: () => boolean;
}

export function createLatestRequestGuard(): LatestRequestGuard {
  let latestSeq = 0;
  let inFlightSeq: number | null = null;

  return {
    start() {
      if (inFlightSeq !== null) return null;
      latestSeq += 1;
      inFlightSeq = latestSeq;
      return latestSeq;
    },
    supersede() {
      latestSeq += 1;
      inFlightSeq = latestSeq;
      return latestSeq;
    },
    isLatest(seq: number) {
      return seq === latestSeq;
    },
    finish(seq: number) {
      if (inFlightSeq === seq) {
        inFlightSeq = null;
      }
    },
    isInFlight() {
      return inFlightSeq !== null;
    },
  };
}
