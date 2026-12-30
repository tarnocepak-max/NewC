import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Eye,
  EyeOff,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { ROLE_LABELS } from '../config/navigation';
import { MIN_PASSWORD_LENGTH, validatePassword } from '../lib/accountUtils';
import type { AppRole, ContractorRecord } from '../types/app';

export const ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  superadmin: 'Akses penuh sistem, staff, dan pengaturan.',
  dispatch: 'Verifikasi laporan, tiket WO, dan penjadwalan.',
  leader: 'Kelola installer dan WO sesuai cakupan area.',
  installer: 'Eksekusi tugas lapangan dan laporan bukti.',
};

export function RoleCardSelector({
  roles,
  value,
  disabled = false,
  onChange,
}: {
  roles: AppRole[];
  value: AppRole;
  disabled?: boolean;
  onChange: (role: AppRole) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Pilih peran"
      className={`grid grid-cols-1 gap-2 ${
        roles.length === 4 ? 'sm:grid-cols-2' : 'sm:grid-cols-3'
      }`}
    >
      {roles.map((role) => {
        const selected = value === role;
        return (
          <button
            key={role}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled}
            onClick={() => onChange(role)}
            className={`text-left rounded-[10px] border p-2.5 transition-colors ${
              disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
            } ${
              selected
                ? 'border-primary bg-primary/5'
                : 'border-border bg-surface hover:bg-hover'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span
                className={`text-[12.5px] font-semibold ${
                  selected ? 'text-primary' : 'text-ink'
                }`}
              >
                {ROLE_LABELS[role]}
              </span>
              <span
                className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 ${
                  selected
                    ? 'border-primary bg-primary text-white'
                    : 'border-border bg-surface'
                }`}
              >
                {selected && <Check className="w-2.5 h-2.5" strokeWidth={2.5} />}
              </span>
            </div>
            <p className="mt-1 text-[11.5px] leading-4 text-ink-muted">
              {ROLE_DESCRIPTIONS[role]}
            </p>
          </button>
        );
      })}
    </div>
  );
}

export function PasswordPairFields({
  idPrefix,
  password,
  confirmPassword,
  onPasswordChange,
  onConfirmPasswordChange,
  passwordLabel = `Kata sandi baru * (min. ${MIN_PASSWORD_LENGTH} karakter, tanpa spasi)`,
  confirmLabel = 'Konfirmasi kata sandi *',
  passwordPlaceholder = `Minimal ${MIN_PASSWORD_LENGTH} karakter, tanpa spasi`,
  confirmPlaceholder = 'Ulangi kata sandi',
  layout = 'grid',
  inputHeightClass = 'h-9',
  autoComplete = 'new-password',
  touchTarget = 'compact',
}: {
  idPrefix: string;
  password: string;
  confirmPassword: string;
  onPasswordChange: (value: string) => void;
  onConfirmPasswordChange: (value: string) => void;
  passwordLabel?: string;
  confirmLabel?: string;
  passwordPlaceholder?: string;
  confirmPlaceholder?: string;
  layout?: 'grid' | 'stack';
  inputHeightClass?: string;
  autoComplete?: string;
  touchTarget?: 'compact' | 'comfortable';
}) {
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const passwordError = password.length > 0 ? validatePassword(password) : null;
  const confirmMismatch =
    confirmPassword.length > 0 && password !== confirmPassword
      ? 'Konfirmasi kata sandi tidak cocok.'
      : null;

  const passwordId = `${idPrefix}-password`;
  const confirmId = `${idPrefix}-confirm-password`;
  const passwordErrorId = `${idPrefix}-password-error`;
  const confirmErrorId = `${idPrefix}-confirm-password-error`;
  const isComfortable = touchTarget === 'comfortable';
  const inputPadRight = isComfortable ? 'pr-12' : 'pr-9';
  const toggleBtnClass = isComfortable
    ? 'absolute inset-y-0 right-0 w-11 min-w-[44px] flex items-center justify-center rounded-r-[10px] text-ink-muted hover:text-ink cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-focus-outline'
    : 'absolute inset-y-0 right-0 px-2.5 text-ink-muted hover:text-ink cursor-pointer';

  return (
    <div
      className={
        layout === 'grid' ? 'grid grid-cols-1 sm:grid-cols-2 gap-3' : 'space-y-3.5'
      }
    >
      <div>
        <label
          htmlFor={passwordId}
          className="block text-[12.5px] font-medium text-ink-secondary mb-1"
        >
          {passwordLabel}
        </label>
        <div className="relative">
          <input
            id={passwordId}
            type={showPassword ? 'text' : 'password'}
            autoComplete={autoComplete}
            value={password}
            onChange={(e) => onPasswordChange(e.target.value)}
            placeholder={passwordPlaceholder}
            aria-invalid={Boolean(passwordError)}
            aria-describedby={passwordError ? passwordErrorId : undefined}
            className={`w-full ${inputHeightClass} pl-3 ${inputPadRight} text-[13px] bg-surface border rounded-[10px] text-ink placeholder:text-ink-muted ${
              passwordError ? 'border-status-cancel-border' : 'border-border'
            }`}
          />
          <button
            type="button"
            aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Lihat kata sandi'}
            onClick={() => setShowPassword((prev) => !prev)}
            className={toggleBtnClass}
          >
            {showPassword ? (
              <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
        {passwordError && (
          <p id={passwordErrorId} role="status" className="mt-1 text-[12px] text-status-cancel">
            {passwordError}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor={confirmId}
          className="block text-[12.5px] font-medium text-ink-secondary mb-1"
        >
          {confirmLabel}
        </label>
        <div className="relative">
          <input
            id={confirmId}
            type={showConfirm ? 'text' : 'password'}
            autoComplete={autoComplete}
            value={confirmPassword}
            onChange={(e) => onConfirmPasswordChange(e.target.value)}
            placeholder={confirmPlaceholder}
            aria-invalid={Boolean(confirmMismatch)}
            aria-describedby={confirmMismatch ? confirmErrorId : undefined}
            className={`w-full ${inputHeightClass} pl-3 ${inputPadRight} text-[13px] bg-surface border rounded-[10px] text-ink placeholder:text-ink-muted ${
              confirmMismatch ? 'border-status-cancel-border' : 'border-border'
            }`}
          />
          <button
            type="button"
            aria-label={
              showConfirm
                ? 'Sembunyikan konfirmasi kata sandi'
                : 'Lihat konfirmasi kata sandi'
            }
            onClick={() => setShowConfirm((prev) => !prev)}
            className={toggleBtnClass}
          >
            {showConfirm ? (
              <EyeOff className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Eye className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </div>
        {confirmMismatch && (
          <p id={confirmErrorId} role="status" className="mt-1 text-[12px] text-status-cancel">
            {confirmMismatch}
          </p>
        )}
      </div>
    </div>
  );
}

export function SearchableContractorSelect({
  contractors,
  value,
  onChange,
  placeholder = 'Cari & pilih kontraktor...',
  emptyLabel = 'Tidak ada kontraktor yang cocok.',
}: {
  contractors: ContractorRecord[];
  value: string;
  onChange: (contractorId: string) => void;
  placeholder?: string;
  emptyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const selected = useMemo(
    () => contractors.find((c) => c.id === value) ?? null,
    [contractors, value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contractors;
    return contractors.filter((c) => c.name.toLowerCase().includes(q));
  }, [contractors, query]);

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((prev) => !prev);
          setQuery('');
        }}
        className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-hover/40"
      >
        <span className={selected ? 'text-ink truncate' : 'text-ink-muted truncate'}>
          {selected ? selected.name : placeholder}
        </span>
        <ChevronDown
          className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-1 z-chrome-popover bg-surface border border-border rounded-[10px] shadow-lg overflow-hidden">
          <div className="p-2 border-b border-border">
            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2"
                strokeWidth={1.75}
              />
              <input
                type="text"
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Ketik nama kontraktor..."
                className="w-full h-8 pl-8 pr-2.5 text-[12.5px] bg-background border border-border rounded-[8px] text-ink placeholder:text-ink-muted"
              />
            </div>
          </div>

          <div className="max-h-48 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <div className="px-3 py-2.5 text-[12px] text-ink-muted">{emptyLabel}</div>
            ) : (
              filtered.map((c) => {
                const isSelected = c.id === value;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      onChange(c.id);
                      setOpen(false);
                      setQuery('');
                    }}
                    className={`w-full px-3 py-2 text-[12.5px] flex items-center justify-between gap-2 text-left cursor-pointer ${
                      isSelected
                        ? 'bg-primary/10 text-primary font-medium'
                        : 'text-ink hover:bg-hover'
                    }`}
                  >
                    <span className="truncate">{c.name}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function SearchableMultiAreaSelect({
  options,
  selected,
  onChange,
  placeholder = 'Cari atau tambah area...',
}: {
  options: string[];
  selected: string[];
  onChange: (nextAreas: string[]) => void;
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [open]);

  const selectedLower = useMemo(
    () => new Set(selected.map((a) => a.trim().toLowerCase())),
    [selected],
  );

  const trimmedQuery = query.trim();

  const filteredOptions = useMemo(() => {
    const q = trimmedQuery.toLowerCase();
    const list = q
      ? options.filter((a) => a.toLowerCase().includes(q))
      : options;
    return list;
  }, [options, trimmedQuery]);

  const exactMatchExists = useMemo(() => {
    if (!trimmedQuery) return true;
    const lower = trimmedQuery.toLowerCase();
    return (
      options.some((a) => a.trim().toLowerCase() === lower) ||
      selectedLower.has(lower)
    );
  }, [options, selectedLower, trimmedQuery]);

  const toggleArea = (areaName: string) => {
    const trimmed = areaName.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (selectedLower.has(key)) {
      onChange(selected.filter((a) => a.trim().toLowerCase() !== key));
    } else {
      onChange([...selected, trimmed]);
    }
  };

  const addNewArea = (rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!selectedLower.has(key)) {
      onChange([...selected, trimmed]);
    }
    setQuery('');
  };

  return (
    <div ref={containerRef} className="space-y-2">
      {/* Selected chips */}
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((area) => (
            <span
              key={area.toLowerCase()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-[8px] bg-primary/10 border border-primary/25 text-primary text-[12px] font-medium"
            >
              <span>{area}</span>
              <button
                type="button"
                aria-label={`Hapus area ${area}`}
                onClick={() => toggleArea(area)}
                className="p-0.5 rounded hover:bg-primary/20 cursor-pointer"
              >
                <X className="w-3 h-3" strokeWidth={2} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Trigger */}
      <div className="relative">
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px] flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-hover/40"
        >
          <span className={selected.length > 0 ? 'text-ink truncate' : 'text-ink-muted truncate'}>
            {selected.length > 0
              ? `${selected.length} area dipilih — klik untuk ubah`
              : placeholder}
          </span>
          <ChevronDown
            className={`w-4 h-4 text-ink-muted shrink-0 transition-transform ${
              open ? 'rotate-180' : ''
            }`}
            strokeWidth={1.75}
          />
        </button>

        {open && (
          <div className="absolute left-0 right-0 mt-1 z-chrome-popover bg-surface border border-border rounded-[10px] shadow-lg overflow-hidden">
            <div className="p-2 border-b border-border">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && trimmedQuery && !exactMatchExists) {
                      e.preventDefault();
                      addNewArea(trimmedQuery);
                    }
                  }}
                  placeholder="Cari area atau ketik area baru..."
                  className="w-full h-8 pl-8 pr-2.5 text-[12.5px] bg-background border border-border rounded-[8px] text-ink placeholder:text-ink-muted"
                />
              </div>
            </div>

            <div className="max-h-52 overflow-y-auto py-1">
              {trimmedQuery && !exactMatchExists && (
                <div className="px-2 py-1.5 border-b border-border bg-status-pending-bg/50">
                  <button
                    type="button"
                    onClick={() => addNewArea(trimmedQuery)}
                    className="w-full px-2 py-1.5 rounded-[8px] bg-surface border border-status-pending-border hover:bg-status-pending-bg text-ink text-[12.5px] font-medium flex items-center gap-1.5 text-left cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5 text-status-pending shrink-0" strokeWidth={2} />
                    <span className="truncate">
                      Tambah area baru: <strong>{trimmedQuery}</strong>
                    </span>
                  </button>
                  <p className="mt-1 px-1 text-[11px] leading-4 text-status-pending flex items-start gap-1">
                    <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" strokeWidth={2} />
                    <span>
                      Peringatan: ejaan area baru harus sama persis dengan file import WO.
                    </span>
                  </p>
                </div>
              )}

              {filteredOptions.length === 0 ? (
                <div className="px-3 py-2.5 text-[12px] text-ink-muted">
                  {trimmedQuery
                    ? 'Area belum ada di daftar. Gunakan tombol "Tambah area baru" di atas.'
                    : 'Belum ada data area dari Work Order maupun leader_scopes.'}
                </div>
              ) : (
                filteredOptions.map((areaName) => {
                  const isSelected = selectedLower.has(areaName.trim().toLowerCase());
                  return (
                    <button
                      key={areaName.toLowerCase()}
                      type="button"
                      onClick={() => toggleArea(areaName)}
                      className={`w-full px-3 py-2 text-[12.5px] flex items-center justify-between gap-2 text-left cursor-pointer ${
                        isSelected
                          ? 'bg-primary/10 text-primary font-medium'
                          : 'text-ink hover:bg-hover'
                      }`}
                    >
                      <span className="truncate">{areaName}</span>
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />}
                    </button>
                  );
                })
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
