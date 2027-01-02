import { Moon, Sun } from 'lucide-react';
import { useThemePreference } from '../context/ThemePreferenceContext';

interface ThemePreferenceToggleProps {
  idPrefix?: string;
}

export function ThemePreferenceToggle({ idPrefix = 'theme' }: ThemePreferenceToggleProps) {
  const { isDark, saving, error, toggleTheme } = useThemePreference();
  const labelId = `${idPrefix}-appearance-label`;
  const stateId = `${idPrefix}-appearance-state`;
  const activeLabel = isDark ? 'Mode Gelap' : 'Mode Terang';

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-4">
        <div className="min-w-0">
          <div id={labelId} className="text-[14px] font-semibold text-ink">
            Tampilan
          </div>
          <div
            id={stateId}
            className="mt-0.5 flex items-center gap-2 text-[13px] font-medium text-ink-secondary"
          >
            {isDark ? (
              <Moon className="w-3.5 h-3.5 text-[#7135B5] mj-theme-toggle-state-icon shrink-0" strokeWidth={2} aria-hidden="true" />
            ) : (
              <Sun className="w-3.5 h-3.5 text-[#7135B5] mj-theme-toggle-state-icon shrink-0" strokeWidth={2} aria-hidden="true" />
            )}
            <span>{activeLabel}</span>
            {saving && (
              <span className="text-[12px] font-normal text-ink-muted">Menyimpan...</span>
            )}
          </div>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={isDark}
          aria-labelledby={labelId}
          aria-describedby={stateId}
          onClick={toggleTheme}
          className="mj-theme-toggle-btn group relative inline-flex min-h-[44px] min-w-[68px] shrink-0 items-center justify-center rounded-full px-1 cursor-pointer select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7135B5] active:scale-[0.97] transition-transform duration-150 motion-reduce:transition-none"
        >
          <span
            aria-hidden="true"
            className={`mj-theme-toggle-track relative flex h-8 w-[60px] items-center rounded-full border p-0.5 transition-colors duration-200 motion-reduce:transition-none ${
              isDark
                ? 'bg-[#7135B5] border-[#5E289B] shadow-[inset_0_2px_4px_rgba(32,12,58,0.36)]'
                : 'bg-[#EDE6F8] border-[#D4C3EE] shadow-[inset_0_2px_4px_rgba(113,53,181,0.14)] group-hover:bg-[#E5DAF6]'
            }`}
          >
            <span
              className={`mj-theme-toggle-thumb flex h-6 w-6 items-center justify-center rounded-full shadow-[0_2px_6px_rgba(35,16,66,0.22)] transition-transform duration-200 ease-out motion-reduce:transition-none ${
                isDark
                  ? 'translate-x-7 bg-[#FBF8FF] text-[#7135B5]'
                  : 'translate-x-0 bg-white text-[#7135B5]'
              }`}
            >
              {isDark ? (
                <Moon className="h-3.5 w-3.5" strokeWidth={2.2} />
              ) : (
                <Sun className="h-3.5 w-3.5" strokeWidth={2.2} />
              )}
            </span>
          </span>
        </button>
      </div>

      {error && (
        <p role="alert" className="text-[12px] text-status-cancel">
          {error}
        </p>
      )}
    </div>
  );
}
