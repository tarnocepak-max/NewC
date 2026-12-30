import type { HTMLAttributes, ReactNode } from 'react';

export interface NeuCardProps extends HTMLAttributes<HTMLElement> {
  selected?: boolean;
  interactive?: boolean;
  accentLeft?: boolean;
  as?: 'article' | 'div' | 'section';
  children: ReactNode;
}

/**
 * Kartu Premium Neumorphic bersama untuk daftar data mobile.
 * - Memakai token `--neu-surface` & `--neu-border` (terang/gelap di `src/index.css`)
 * - Radius 22px, padding 16px, shadow raised
 * - Saat selected: border 2.5px `--neu-accent`
 */
export function NeuCard({
  selected = false,
  interactive = false,
  accentLeft = false,
  as = 'article',
  className = '',
  children,
  ...rest
}: NeuCardProps) {
  const Tag = as;
  const classes = [
    'neu-card',
    interactive ? 'neu-card-interactive' : '',
    selected ? 'neu-card-selected' : '',
    accentLeft ? 'neu-card-wo' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <Tag
      data-selected={selected ? 'true' : undefined}
      className={classes}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export interface NeuCardHeaderProps {
  title: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  leftControl?: ReactNode;
  className?: string;
}

/**
 * Header kartu dengan judul di kiri, badge status cekung di kanan,
 * dan garis pemisah bawah 2px `--neu-border-strong`. Tanpa nomor urut.
 */
export function NeuCardHeader({
  title,
  subtitle,
  badge,
  leftControl,
  className = '',
}: NeuCardHeaderProps) {
  return (
    <div className={`neu-card-header ${className}`}>
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        {leftControl && <div className="shrink-0">{leftControl}</div>}
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="font-display text-[13.5px] font-bold text-ink leading-snug break-words">
            {title}
          </div>
          {subtitle && (
            <div className="text-[11.5px] text-ink-secondary leading-snug break-words">
              {subtitle}
            </div>
          )}
        </div>
      </div>
      {badge && <div className="neu-inset-badge">{badge}</div>}
    </div>
  );
}

export interface NeuSummaryBoxProps {
  cols?: 2 | 3 | 4;
  className?: string;
  children: ReactNode;
}

/**
 * Kotak cekung berbingkai 1.5px `--neu-border` untuk angka ringkasan,
 * antar kolom dipisah garis vertikal 1.5px.
 */
export function NeuSummaryBox({ cols = 3, className = '', children }: NeuSummaryBoxProps) {
  const gridClass =
    cols === 2
      ? 'neu-summary-box-grid-2'
      : cols === 4
        ? 'neu-summary-box-grid-4'
        : 'neu-summary-box-grid-3';

  return <div className={`neu-summary-box ${gridClass} ${className}`}>{children}</div>;
}

export function NeuSummaryCell({
  label,
  value,
  className = '',
  valueClassName = '',
}: {
  label: string;
  value: ReactNode;
  className?: string;
  valueClassName?: string;
}) {
  return (
    <div className={`neu-summary-cell ${className}`}>
      <div className="text-[10.5px] font-medium text-ink-muted leading-tight truncate">
        {label}
      </div>
      <div className={`mt-0.5 text-[13px] font-bold tabular-nums leading-snug truncate ${valueClassName || 'text-ink'}`}>
        {value}
      </div>
    </div>
  );
}

export interface NeuTablePanelProps {
  children: ReactNode;
  className?: string;
  /** Versi ringan untuk daftar sekunder: 1 panel raised + garis 1.5px tanpa shadow per baris */
  light?: boolean;
  /** Versi raised untuk tabel operasional utama (shadow hanya pada kontainer luar) */
  raised?: boolean;
  /** Seamless di layar mobile (<768px) agar kartu mobile berdiri sendiri dengan gap 22px */
  mobileSeamless?: boolean;
}

export function NeuTablePanel({
  children,
  className = '',
  light = false,
  raised = false,
  mobileSeamless = false,
}: NeuTablePanelProps) {
  const classes = [
    light ? 'neu-panel-light' : 'neu-table-panel',
    raised && !light ? 'neu-table-raised' : '',
    mobileSeamless ? 'neu-mobile-seamless' : '',
    className,
  ]
    .filter(Boolean)
    .join(' ');
  return <div className={classes}>{children}</div>;
}

export function NeuModalTableWrap({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return <div className={`neu-modal-table-wrap ${className}`}>{children}</div>;
}
