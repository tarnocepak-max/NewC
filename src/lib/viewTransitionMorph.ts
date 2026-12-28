import { flushSync } from 'react-dom';
import { prefersReducedMotion } from './kpiMotion';

interface ViewTransitionLike {
  finished?: Promise<unknown>;
  skipTransition?: () => void;
}

type DocumentWithViewTransition = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

export interface MorphOptions {
  /** Nama unik untuk atribut data-mj-morph agar CSS hanya menonaktifkan animasi konflik yang relevan. */
  morphName: string;
  /** Arah perubahan keadaan agar animasi border-radius eksplisit mengikuti buka/tutup. */
  direction: 'open' | 'close';
}

let activeTransition: ViewTransitionLike | null = null;
let activeTransitionSeq = 0;

function clearMorphDataset(seq: number) {
  if (typeof document === 'undefined') return;
  if (seq !== activeTransitionSeq) return;
  delete document.documentElement.dataset.mjMorph;
  delete document.documentElement.dataset.mjMorphDir;
}

export function canUseViewTransitionMorph(): boolean {
  if (typeof document === 'undefined') return false;
  if (prefersReducedMotion()) return false;
  return typeof (document as DocumentWithViewTransition).startViewTransition === 'function';
}

/**
 * Menjalankan perubahan DOM sinkron (flushSync) di dalam View Transitions API.
 * - Tanpa dukungan browser atau saat prefers-reduced-motion aktif: langsung berganti tanpa gerakan.
 * - Saat klik cepat berulang: transisi lama dibatalkan dengan skipTransition() agar keadaan tidak macet.
 */
export function runViewTransitionMorph(
  update: () => void,
  options: MorphOptions,
): void {
  if (!canUseViewTransitionMorph()) {
    update();
    return;
  }

  const doc = document as DocumentWithViewTransition;

  if (activeTransition) {
    try {
      activeTransition.skipTransition?.();
    } catch {
      // Abaikan error dari transisi lama yang sudah selesai/dibatalkan browser.
    }
    activeTransition = null;
  }

  const seq = ++activeTransitionSeq;
  doc.documentElement.dataset.mjMorph = options.morphName;
  doc.documentElement.dataset.mjMorphDir = options.direction;

  let transition: ViewTransitionLike | undefined;
  try {
    transition = doc.startViewTransition?.(() => {
      flushSync(update);
    });
  } catch {
    clearMorphDataset(seq);
    update();
    return;
  }

  if (!transition) {
    clearMorphDataset(seq);
    return;
  }

  activeTransition = transition;
  const finalize = () => {
    if (activeTransition === transition) {
      activeTransition = null;
    }
    clearMorphDataset(seq);
  };

  if (transition.finished && typeof transition.finished.then === 'function') {
    transition.finished.then(finalize, finalize);
  } else {
    finalize();
  }
}

/** Membatalkan transisi morph aktif (mis. saat komponen di-unmount). */
export function cancelActiveMorph(): void {
  if (!activeTransition) return;
  try {
    activeTransition.skipTransition?.();
  } catch {
    // Abaikan jika browser sudah menyelesaikan transisi.
  }
  activeTransition = null;
  if (typeof document !== 'undefined') {
    delete document.documentElement.dataset.mjMorph;
    delete document.documentElement.dataset.mjMorphDir;
  }
}
