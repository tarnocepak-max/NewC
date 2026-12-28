export const TIMEZONE_WIB = 'Asia/Jakarta';

const dateFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIMEZONE_WIB,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIMEZONE_WIB,
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const isoDateFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIMEZONE_WIB,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const timeOnlyFormatter = new Intl.DateTimeFormat('id-ID', {
  timeZone: TIMEZONE_WIB,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

const PURE_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

export function isPureIsoDate(value: string | null | undefined): boolean {
  return Boolean(value && PURE_DATE_REGEX.test(value.trim()));
}

export function extractIsoDateWIB(value: string | Date | null | undefined): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (PURE_DATE_REGEX.test(trimmed)) return trimmed;
    const date = new Date(trimmed);
    if (Number.isNaN(date.getTime())) {
      const match = trimmed.match(/^(\d{4}-\d{2}-\d{2})/);
      return match ? match[1] : '';
    }
    return isoDateFormatter.format(date);
  }
  if (Number.isNaN(value.getTime())) return '';
  return isoDateFormatter.format(value);
}

export function formatDateWIB(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (typeof value === 'string' && PURE_DATE_REGEX.test(value.trim())) {
    const [y, m, d] = value.trim().split('-').map(Number);
    const utcDate = new Date(Date.UTC(y, m - 1, d, 5, 0, 0));
    return dateFormatter.format(utcDate);
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return dateFormatter.format(date);
}

export function formatDateTimeWIB(value: string | Date | null | undefined): string {
  if (!value) return '—';
  if (typeof value === 'string' && PURE_DATE_REGEX.test(value.trim())) {
    return formatDateWIB(value);
  }
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return '—';
  return `${dateTimeFormatter.format(date)} WIB`;
}

export function formatClockWIB(date: Date = new Date()): string {
  return `${timeOnlyFormatter.format(date).replace('.', ':')} WIB`;
}

export function getTodayIsoWIB(): string {
  return isoDateFormatter.format(new Date());
}

export function addDaysIsoWIB(baseIsoDate: string, days: number): string {
  const iso = extractIsoDateWIB(baseIsoDate) || getTodayIsoWIB();
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days, 5, 0, 0));
  return isoDateFormatter.format(dt);
}

export function getFilenameStampWIB(): string {
  const now = new Date();
  const datePart = isoDateFormatter.format(now);
  const timePart = timeOnlyFormatter.format(now).replace(/[^0-9]/g, '');
  return `${datePart}_${timePart}WIB`;
}

const NON_OVERDUE_FINAL_SET = new Set(['done', 'cancelled', 'waiting_verification']);

export function isOverdueStatusFinal(status: string | null | undefined): boolean {
  const raw = (status ?? '').trim().toLowerCase();
  const normalized = raw === 'approved' ? 'done' : raw;
  return NON_OVERDUE_FINAL_SET.has(normalized);
}

export function getOverdueDaysWIB(
  appointmentDate: string | null | undefined,
  status: string | null | undefined,
): number {
  if (!appointmentDate || isOverdueStatusFinal(status)) return 0;
  const scheduledIso = extractIsoDateWIB(appointmentDate);
  if (!scheduledIso) return 0;
  const todayIso = getTodayIsoWIB();
  if (scheduledIso >= todayIso) return 0;

  const [sy, sm, sd] = scheduledIso.split('-').map(Number);
  const [ty, tm, td] = todayIso.split('-').map(Number);
  const scheduledMs = Date.UTC(sy, sm - 1, sd);
  const todayMs = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.floor((todayMs - scheduledMs) / 86_400_000);
  return diffDays > 0 ? diffDays : 0;
}

export function formatOverdueDuration(days: number): string {
  if (days <= 0) return '—';
  return `${days} hari`;
}

export function formatTodayLabelWIB(isoDate?: string): string {
  const target = isoDate && PURE_DATE_REGEX.test(isoDate.trim()) ? isoDate.trim() : getTodayIsoWIB();
  return `Hari ini, ${formatDateWIB(target)}`;
}

export function getMsUntilNextMidnightWIB(now: Date = new Date()): number {
  const currentIso = isoDateFormatter.format(now);
  const nextIso = addDaysIsoWIB(currentIso, 1);
  const nextMidnightMs = Date.parse(`${nextIso}T00:00:00+07:00`);
  if (Number.isNaN(nextMidnightMs)) {
    return 60_000;
  }
  return Math.max(1_000, nextMidnightMs - now.getTime());
}

export function isDateBeforeTodayWIB(
  value: string | null | undefined,
  todayIso?: string,
): boolean {
  const target = extractIsoDateWIB(value);
  if (!target) return false;
  const ref = todayIso && PURE_DATE_REGEX.test(todayIso.trim()) ? todayIso.trim() : getTodayIsoWIB();
  return target < ref;
}
