import { ArrowDown, ArrowUp, Download, RefreshCw, RotateCcw, Search } from 'lucide-react';
import { GlowButton } from '../ui';
import { addDaysIsoWIB } from '../../lib/date';
import type {
  MonitoringFilterState,
  MonitoringSortField,
  MonitoringStatusFilter,
} from '../../lib/installerMonitoring';

interface MonitoringFiltersBarProps {
  dateFrom: string;
  dateTo: string;
  todayIso: string;
  contractors: string[];
  areas: string[];
  filters: MonitoringFilterState;
  loading: boolean;
  canExport: boolean;
  hasActiveFilters: boolean;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onApplyPreset: (preset: 'today' | '7d' | '30d') => void;
  onFilterChange: (patch: Partial<MonitoringFilterState>) => void;
  onToggleSortDir: () => void;
  onReset: () => void;
  onRefresh: () => void;
  onExport: () => void;
}

const STATUS_OPTIONS: Array<{ value: MonitoringStatusFilter; label: string }> = [
  { value: 'all', label: 'Semua Status' },
  { value: 'online', label: 'Online Sekarang' },
  { value: 'present', label: 'Hadir (Absen Masuk)' },
  { value: 'out', label: 'Sudah Pulang' },
  { value: 'absent', label: 'Belum Absen' },
  { value: 'leave', label: 'Sedang Cuti' },
  { value: 'revision', label: 'Ada Revisi' },
  { value: 'overdue', label: 'Ada Overdue' },
  { value: 'quota_full', label: 'Kuota Penuh' },
  { value: 'inactive', label: 'Akun Nonaktif' },
];

const SORT_OPTIONS: Array<{ value: MonitoringSortField; label: string }> = [
  { value: 'total', label: 'Total WO' },
  { value: 'load', label: 'Beban Hari Ini' },
  { value: 'selesai', label: 'WO Selesai' },
  { value: 'completion', label: '% Selesai' },
  { value: 'revisi', label: 'Revisi' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'present_days', label: 'Hari Hadir' },
  { value: 'work_minutes', label: 'Jam Kerja' },
  { value: 'name', label: 'Nama Installer' },
];

export function MonitoringFiltersBar({
  dateFrom,
  dateTo,
  todayIso,
  contractors,
  areas,
  filters,
  loading,
  canExport,
  hasActiveFilters,
  onDateFromChange,
  onDateToChange,
  onApplyPreset,
  onFilterChange,
  onToggleSortDir,
  onReset,
  onRefresh,
  onExport,
}: MonitoringFiltersBarProps) {
  const isTodayPreset = dateFrom === todayIso && dateTo === todayIso;
  const is7dPreset = dateFrom === addDaysIsoWIB(todayIso, -6) && dateTo === todayIso;
  const is30dPreset = dateFrom === addDaysIsoWIB(todayIso, -29) && dateTo === todayIso;

  return (
    <section
      aria-label="Filter Monitoring Installer"
      className="tactile-card rounded-[16px] p-3.5 space-y-3"
    >
      {/* Row 1: Date range + quick presets + actions */}
      <div className="flex flex-wrap items-end justify-between gap-2.5">
        <div className="flex flex-wrap items-end gap-2">
          <div>
            <label
              htmlFor="mon-date-from"
              className="block text-[11.5px] font-medium text-ink-secondary mb-1"
            >
              Dari Tanggal (WIB)
            </label>
            <input
              id="mon-date-from"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(e) => onDateFromChange(e.target.value)}
              className="min-h-[44px] px-2.5 border border-border bg-surface rounded-[10px] text-[12.5px] tabular-nums text-ink"
            />
          </div>

          <div>
            <label
              htmlFor="mon-date-to"
              className="block text-[11.5px] font-medium text-ink-secondary mb-1"
            >
              Sampai Tanggal (WIB)
            </label>
            <input
              id="mon-date-to"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(e) => onDateToChange(e.target.value)}
              className="min-h-[44px] px-2.5 border border-border bg-surface rounded-[10px] text-[12.5px] tabular-nums text-ink"
            />
          </div>

          <div
            className="inline-flex items-center gap-1 p-1 rounded-[12px] bg-secondary border border-border"
            role="group"
            aria-label="Preset rentang tanggal"
          >
            <button
              type="button"
              onClick={() => onApplyPreset('today')}
              className={`px-3 min-h-[44px] rounded-[8px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                isTodayPreset
                  ? 'bg-surface text-primary shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Hari Ini
            </button>
            <button
              type="button"
              onClick={() => onApplyPreset('7d')}
              className={`px-3 min-h-[44px] rounded-[8px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                is7dPreset
                  ? 'bg-surface text-primary shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              7 Hari
            </button>
            <button
              type="button"
              onClick={() => onApplyPreset('30d')}
              className={`px-3 min-h-[44px] rounded-[8px] text-[12px] font-medium whitespace-nowrap cursor-pointer transition-colors ${
                is30dPreset
                  ? 'bg-surface text-primary shadow-sm'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              30 Hari
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {hasActiveFilters && (
            <GlowButton
              type="button"
              isLightSurface
              outerGlowColor="#9D5CFF"
              onClick={onReset}
              className="tactile-control min-h-[44px] px-3.5 rounded-[10px] text-[12.5px] font-medium text-ink-secondary inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Reset</span>
            </GlowButton>
          )}
          <GlowButton
            type="button"
            isLightSurface
            outerGlowColor="#9D5CFF"
            onClick={onRefresh}
            disabled={loading}
            className="tactile-control min-h-[44px] px-3.5 rounded-[10px] text-[12.5px] font-medium text-ink-secondary inline-flex items-center justify-center whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>Muat Ulang</span>
          </GlowButton>
          <GlowButton
            type="button"
            outerGlowColor="#7135B5"
            onClick={onExport}
            disabled={!canExport}
            className="min-h-[44px] px-3.5 bg-primary hover:bg-primary-hover disabled:opacity-45 disabled:cursor-not-allowed text-surface rounded-[10px] text-[12.5px] font-semibold inline-flex items-center justify-center whitespace-nowrap cursor-pointer shadow-[var(--shadow-tactile-primary)]"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </GlowButton>
        </div>
      </div>

      {/* Row 2: Search, Contractor, Area, Status, Sort */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-2.5 pt-2 border-t border-border">
        <div className="mj-search-morph mj-search-morph-wrap lg:col-span-4 relative">
          <Search
            className="mj-search-morph-icon w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            strokeWidth={1.75}
          />
          <input
            type="search"
            aria-label="Cari installer"
            value={filters.search}
            onChange={(e) => onFilterChange({ search: e.target.value })}
            placeholder="Cari nama, username, email, WA..."
            className="w-full min-h-[44px] pl-9 pr-3 border border-border bg-surface rounded-[10px] text-[12.5px] text-ink placeholder:text-ink-muted"
          />
        </div>

        <select
          aria-label="Filter kontraktor"
          value={filters.contractor}
          onChange={(e) => onFilterChange({ contractor: e.target.value })}
          className="lg:col-span-2 min-h-[44px] px-2.5 border border-border bg-surface rounded-[10px] text-[12.5px] text-ink"
        >
          <option value="">Semua Kontraktor</option>
          {contractors.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter area"
          value={filters.area}
          onChange={(e) => onFilterChange({ area: e.target.value })}
          className="lg:col-span-2 min-h-[44px] px-2.5 border border-border bg-surface rounded-[10px] text-[12.5px] text-ink"
        >
          <option value="">Semua Area</option>
          {areas.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>

        <select
          aria-label="Filter status installer"
          value={filters.status}
          onChange={(e) =>
            onFilterChange({ status: e.target.value as MonitoringStatusFilter })
          }
          className="lg:col-span-2 min-h-[44px] px-2.5 border border-border bg-surface rounded-[10px] text-[12.5px] text-ink"
        >
          {STATUS_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <div className="lg:col-span-2 flex items-center gap-1.5">
          <select
            aria-label="Urutkan berdasarkan"
            value={filters.sortBy}
            onChange={(e) =>
              onFilterChange({ sortBy: e.target.value as MonitoringSortField })
            }
            className="flex-1 min-w-0 min-h-[44px] px-2.5 border border-border bg-surface rounded-[10px] text-[12.5px] text-ink"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={onToggleSortDir}
            aria-label={
              filters.sortDir === 'asc'
                ? 'Urutan naik (klik untuk turun)'
                : 'Urutan turun (klik untuk naik)'
            }
            className="tactile-control min-w-[44px] min-h-[44px] rounded-[10px] inline-flex items-center justify-center text-ink-secondary hover:text-ink shrink-0 cursor-pointer"
          >
            {filters.sortDir === 'asc' ? (
              <ArrowUp className="w-4 h-4" strokeWidth={1.75} />
            ) : (
              <ArrowDown className="w-4 h-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </div>
    </section>
  );
}
