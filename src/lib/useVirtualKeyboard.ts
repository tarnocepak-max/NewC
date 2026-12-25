import { useEffect, useState } from 'react';

/**
 * Mendeteksi kemungkinan keyboard virtual sedang terbuka di layar HP/tablet
 * menggunakan perubahan visualViewport (atau fokus input teks saat tinggi menyusut).
 */
export function useVirtualKeyboardOpen(): boolean {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    let maxHeight = window.innerHeight;

    const evaluate = () => {
      const currentH = vv ? vv.height : window.innerHeight;
      if (window.innerWidth >= 1024) {
        setOpen(false);
        return;
      }
      if (currentH > maxHeight) maxHeight = currentH;
      const active = document.activeElement;
      const isTextField =
        active instanceof HTMLTextAreaElement ||
        active instanceof HTMLInputElement &&
          !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'color', 'range'].includes(
            active.type,
          );
      const shrinkRatio = maxHeight > 0 ? (maxHeight - currentH) / maxHeight : 0;
      setOpen(shrinkRatio > 0.22 || (isTextField && shrinkRatio > 0.12));
    };

    evaluate();
    vv?.addEventListener('resize', evaluate);
    window.addEventListener('resize', evaluate);
    document.addEventListener('focusin', evaluate);
    document.addEventListener('focusout', evaluate);
    return () => {
      vv?.removeEventListener('resize', evaluate);
      window.removeEventListener('resize', evaluate);
      document.removeEventListener('focusin', evaluate);
      document.removeEventListener('focusout', evaluate);
    };
  }, []);

  return open;
}
