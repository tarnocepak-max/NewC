export function formatBadgeCount(count: number): string {
  if (!Number.isFinite(count)) return '0';
  return String(Math.max(0, Math.floor(count)));
}

export interface MenuBadgeProps {
  count: number;
  /** Mode ringkas khusus untuk pojok kanan atas ikon navigasi bawah installer */
  placement?: 'sidebar' | 'bottom-nav';
  /** Label tambahan opsional di belakang angka khusus sidebar (mis. "Unassign") */
  suffix?: string;
  className?: string;
}

/**
 * Badge angka 3D biru neon khusus menu navigasi (sidebar & navigasi bawah).
 * Disembunyikan saat count <= 0 dan selalu menampilkan angka penuh tanpa batas "99+".
 */
export function MenuBadge({
  count,
  placement = 'sidebar',
  suffix,
  className = '',
}: MenuBadgeProps) {
  const safeCount = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (safeCount <= 0) return null;

  const numText = formatBadgeCount(safeCount);
  const cleanSuffix = placement === 'sidebar' ? suffix?.trim() : '';
  const text = cleanSuffix ? `${numText} ${cleanSuffix}` : numText;
  const placementClass =
    placement === 'bottom-nav'
      ? 'menu-neon-badge-nav absolute -top-1.5 left-[55%] pointer-events-none'
      : 'shrink-0';

  return (
    <span
      aria-label={cleanSuffix ? text : `${numText} item`}
      className={`menu-neon-badge ${placementClass} ${className}`.trim()}
    >
      {text}
    </span>
  );
}

export interface MenuNeonDotProps {
  visible: boolean;
  className?: string;
}

/**
 * Dot 3D biru neon berdenyut di pojok kanan atas ikon menu (mis. Verifikasi, tombol menu saat ada pesan belum dibaca).
 * Hilang saat visible === false dan otomatis diam bila prefers-reduced-motion aktif.
 */
export function MenuNeonDot({ visible, className = '' }: MenuNeonDotProps) {
  if (!visible) return null;

  return (
    <span
      aria-hidden="true"
      className={`menu-neon-dot absolute -top-0.5 -right-0.5 pointer-events-none ${className}`.trim()}
    />
  );
}
