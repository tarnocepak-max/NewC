/**
 * Single source of truth for the responsive table vs. mobile card breakpoint.
 * - Width >= 768px (`md`): render desktop table (scroll horizontally inside panel if wide).
 * - Width < 768px: render mobile card layout.
 *
 * Exception: Installer "Tugas Saya" (`InstallerTasksPage`) always renders cards.
 * CSS `@media (max-width: 767px)` rules in `src/index.css` mirror `TABLE_BREAKPOINT_PX`.
 */
export const TABLE_BREAKPOINT_PX = 768;
export const TABLE_DESKTOP_MEDIA_QUERY = `(min-width: ${TABLE_BREAKPOINT_PX}px)`;
export const TABLE_MOBILE_MEDIA_QUERY = `(max-width: ${TABLE_BREAKPOINT_PX - 1}px)`;

export const TABLE_DESKTOP_BLOCK = 'hidden md:block';
export const TABLE_DESKTOP_FLEX = 'hidden md:flex';
export const TABLE_MOBILE_BLOCK = 'md:hidden';
export const TABLE_MOBILE_FLEX = 'flex md:hidden';
export const TABLE_WRAPPER_GAP = 'space-y-2 md:space-y-0';
