export type RosterDateCategory = 'today' | 'holiday' | 'weekend' | 'weekday';

export interface RosterHolidayEntry {
  name: string;
  description?: string;
}

export type RosterHolidayMap =
  | ReadonlyMap<string, RosterHolidayEntry>
  | Readonly<Record<string, RosterHolidayEntry>>;

export interface RosterDateMeta {
  dateIso: string;
  dayNum: number;
  weekdayIndex: number; // 0 = Minggu ... 6 = Sabtu
  weekdayShort: string;
  isToday: boolean;
  isWeekend: boolean;
  holiday: RosterHolidayEntry | null;
  category: RosterDateCategory;
}

export type RosterDisplayCode = 'K' | 'L' | 'C' | 'P';

const WEEKDAY_SHORT_ID = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseIsoUtcParts(dateIso: string): { year: number; month: number; day: number; weekdayIndex: number } | null {
  const match = ISO_DATE_RE.exec(dateIso.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day, weekdayIndex: dt.getUTCDay() };
}

export function lookupRosterHoliday(
  dateIso: string,
  holidayMap?: RosterHolidayMap | null,
): RosterHolidayEntry | null {
  if (!holidayMap) return null;
  if (holidayMap instanceof Map) {
    return holidayMap.get(dateIso) ?? null;
  }
  const entry = (holidayMap as Readonly<Record<string, RosterHolidayEntry | undefined>>)[dateIso];
  return entry && typeof entry.name === 'string' && entry.name.trim() ? entry : null;
}

export function hasRosterHolidayData(holidayMap?: RosterHolidayMap | null): boolean {
  if (!holidayMap) return false;
  if (holidayMap instanceof Map) return holidayMap.size > 0;
  return Object.keys(holidayMap).some((key) => Boolean(lookupRosterHoliday(key, holidayMap)));
}

/**
 * Classifies an ISO calendar date for roster display using true UTC calendar
 * dates (handling month boundaries and leap years) and the app's WIB today ISO.
 * Precedence: today > holiday (only when metadata exists) > weekend > weekday.
 */
export function resolveRosterDateMeta(
  dateIso: string,
  todayIso: string,
  holidayMap?: RosterHolidayMap | null,
): RosterDateMeta {
  const parts = parseIsoUtcParts(dateIso);
  const weekdayIndex = parts ? parts.weekdayIndex : 0;
  const dayNum = parts ? parts.day : Number(dateIso.slice(8, 10)) || 0;
  const isToday = dateIso === todayIso;
  const isWeekend = weekdayIndex === 0 || weekdayIndex === 6;
  const holiday = lookupRosterHoliday(dateIso, holidayMap);

  let category: RosterDateCategory = 'weekday';
  if (isToday) category = 'today';
  else if (holiday) category = 'holiday';
  else if (isWeekend) category = 'weekend';

  return {
    dateIso,
    dayNum,
    weekdayIndex,
    weekdayShort: WEEKDAY_SHORT_ID[weekdayIndex] ?? '',
    isToday,
    isWeekend,
    holiday,
    category,
  };
}

/**
 * Number of leading blank cells (0 = Mon ... 6 = Sun) so a 7-column mobile
 * calendar grid aligns Monday through Sunday vertically.
 */
export function getLeadingWeekdayOffsetMonFirst(firstDateIso: string): number {
  const parts = parseIsoUtcParts(firstDateIso);
  if (!parts) return 0;
  return (parts.weekdayIndex + 6) % 7;
}

export function getRosterHeaderThemeClass(category: RosterDateCategory): string {
  switch (category) {
    case 'today':
      return 'roster-head-today';
    case 'holiday':
      return 'roster-head-holiday';
    case 'weekend':
      return 'roster-head-weekend';
    default:
      return 'roster-head-weekday';
  }
}

export function getRosterColumnThemeClass(category: RosterDateCategory): string {
  switch (category) {
    case 'today':
      return 'roster-col-today';
    case 'holiday':
      return 'roster-col-holiday';
    case 'weekend':
      return 'roster-col-weekend';
    default:
      return 'roster-col-weekday';
  }
}

export function getRosterStatusBadgeClass(code: RosterDisplayCode, isOverride: boolean): string {
  const base = (() => {
    switch (code) {
      case 'C':
        return 'roster-status-c';
      case 'P':
        return 'roster-status-p';
      case 'L':
        return 'roster-status-l';
      case 'K':
      default:
        return 'roster-status-k';
    }
  })();
  return isOverride ? `${base} roster-status-manual` : base;
}

export function buildRosterDateTooltip(
  meta: RosterDateMeta,
  statusTitle: string,
  editable: boolean,
): string {
  const parts = [statusTitle];
  if (meta.isToday) parts.push('Hari ini (WIB)');
  if (meta.holiday) parts.push(`Libur Nasional: ${meta.holiday.name}`);
  else if (meta.isWeekend) parts.push('Akhir pekan');
  if (editable) parts.push('Klik untuk ubah');
  return parts.join(' · ');
}
