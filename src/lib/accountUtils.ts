import * as XLSX from 'xlsx';
import { ROLE_LABELS } from '../config/navigation';
import { formatDateTimeWIB, getFilenameStampWIB } from './date';
import type { StaffMember } from '../types/app';

export const MIN_PASSWORD_LENGTH = 8;
export const STAFF_EMAIL_DOMAIN = 'morajaws.id';
export const INSTALLER_EMAIL_DOMAIN = 'installer.morajaws.net';
export const USERNAME_RE = /^[a-z0-9][a-z0-9._-]{2,49}$/;

/**
 * Membentuk username huruf kecil otomatis dari nama lengkap.
 */
export function slugifyUsername(fullName: string): string {
  const cleaned = fullName
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/\.{2,}/g, '.')
    .replace(/^[._-]+|[._-]+$/g, '');
  return cleaned.slice(0, 40);
}

export function normalizeUsername(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '.');
}

export function buildDefaultEmail(username: string, role: 'staff' | 'installer'): string {
  const safe = normalizeUsername(username);
  if (!safe) return '';
  return role === 'installer'
    ? `${safe}@${INSTALLER_EMAIL_DOMAIN}`
    : `${safe}@${STAFF_EMAIL_DOMAIN}`;
}

export function validatePassword(password: string): string | null {
  if (!password || password.length < MIN_PASSWORD_LENGTH) {
    return `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`;
  }
  if (/\s/.test(password)) {
    return 'Kata sandi tidak boleh mengandung spasi.';
  }
  if (password.length > 128) {
    return 'Kata sandi terlalu panjang (maksimal 128 karakter).';
  }
  return null;
}

export function validatePasswordPair(password: string, confirmPassword: string): string | null {
  const pwErr = validatePassword(password);
  if (pwErr) return pwErr;
  if (password !== confirmPassword) {
    return 'Konfirmasi kata sandi tidak cocok.';
  }
  return null;
}

export function isPasswordPairValid(password: string, confirmPassword: string): boolean {
  return validatePasswordPair(password, confirmPassword) === null;
}

/**
 * Export daftar akun ke Excel TANPA data rahasia (tidak menyertakan password, token, atau metadata sensitif).
 */
export function exportAccountsToExcel(
  accounts: StaffMember[],
  options: {
    sheetName?: string;
    filenamePrefix?: string;
    includeAltEmail?: boolean;
    includeScopes?: boolean;
  } = {},
): void {
  const sheetName = options.sheetName || 'Akun';
  const filenamePrefix = options.filenamePrefix || 'MoraJaws_Akun';
  const includeAltEmail = options.includeAltEmail ?? true;
  const includeScopes = options.includeScopes ?? true;

  const headers = [
    'Nama',
    'Username',
    'Email',
    ...(includeAltEmail ? ['Email Alternatif'] : []),
    'Telepon / WhatsApp',
    'Peran',
    'Kontraktor',
    'Area',
    ...(includeScopes ? ['Leader Scopes'] : []),
    'Kuota Harian',
    'Status',
    'Wajib Ganti Sandi',
    'Login Terakhir (WIB)',
  ];

  const rows = accounts.map((m) => {
    const rec: Record<string, string | number> = {
      Nama: m.fullName || '',
      Username: m.username || '',
      Email: m.email || '',
    };
    if (includeAltEmail) {
      rec['Email Alternatif'] = m.altEmail || '';
    }
    rec['Telepon / WhatsApp'] = m.phone || '';
    rec.Peran = ROLE_LABELS[m.role] || m.role;
    rec.Kontraktor = m.contractorName || '';
    rec.Area = m.area || '';
    if (includeScopes) {
      rec['Leader Scopes'] = (m.leaderScopes ?? [])
        .map((s) => `${s.contractorName || s.contractorId} - ${s.area}`)
        .join('; ');
    }
    rec['Kuota Harian'] = m.quota !== null && m.quota !== undefined ? m.quota : '';
    rec.Status = m.active ? 'Aktif' : 'Nonaktif';
    rec['Wajib Ganti Sandi'] = m.mustChangePassword ? 'Ya' : 'Tidak';
    rec['Login Terakhir (WIB)'] = m.lastSignInAt ? formatDateTimeWIB(m.lastSignInAt) : '';
    return rec;
  });

  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows, { header: headers })
      : XLSX.utils.aoa_to_sheet([headers]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  const safePrefix = filenamePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
  XLSX.writeFile(wb, `${safePrefix}_${getFilenameStampWIB()}.xlsx`);
}
