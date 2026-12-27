import assert from 'node:assert/strict';
import {
  buildRosterDateTooltip,
  getLeadingWeekdayOffsetMonFirst,
  getRosterColumnThemeClass,
  getRosterHeaderThemeClass,
  getRosterStatusBadgeClass,
  hasRosterHolidayData,
  resolveRosterDateMeta,
} from '../src/lib/rosterDisplay';

// 1. Regular weekday (Mon-Fri) vs weekend (Sat-Sun) using true calendar dates
{
  // 2026-12-25 is Friday, 2026-12-26 is Saturday, 2026-12-27 is Sunday, 2026-12-28 is Monday
  const fri = resolveRosterDateMeta('2026-12-25', '2026-12-28');
  assert.equal(fri.weekdayShort, 'Jum');
  assert.equal(fri.isWeekend, false);
  assert.equal(fri.category, 'weekday');
  assert.equal(getRosterHeaderThemeClass(fri.category), 'roster-head-weekday');
  assert.equal(getRosterColumnThemeClass(fri.category), 'roster-col-weekday');

  const sat = resolveRosterDateMeta('2026-12-26', '2026-12-28');
  assert.equal(sat.weekdayShort, 'Sab');
  assert.equal(sat.isWeekend, true);
  assert.equal(sat.category, 'weekend');
  assert.equal(getRosterHeaderThemeClass(sat.category), 'roster-head-weekend');
  assert.equal(getRosterColumnThemeClass(sat.category), 'roster-col-weekend');

  const sun = resolveRosterDateMeta('2026-12-27', '2026-12-28');
  assert.equal(sun.weekdayShort, 'Min');
  assert.equal(sun.isWeekend, true);
  assert.equal(sun.category, 'weekend');
}

// 2. Leap year and month boundaries
{
  // 2024-02-29 is Thursday (valid leap day)
  const leapDay = resolveRosterDateMeta('2024-02-29', '2024-03-01');
  assert.equal(leapDay.dayNum, 29);
  assert.equal(leapDay.weekdayShort, 'Kam');
  assert.equal(leapDay.isWeekend, false);
  assert.equal(leapDay.category, 'weekday');

  // 2026-12-31 is Thursday, 2027-01-01 is Friday
  const endYear = resolveRosterDateMeta('2026-12-31', '2027-01-01');
  assert.equal(endYear.weekdayShort, 'Kam');
  assert.equal(endYear.category, 'weekday');
  const startNextYear = resolveRosterDateMeta('2027-01-01', '2027-01-01');
  assert.equal(startNextYear.weekdayShort, 'Jum');
  assert.equal(startNextYear.category, 'today');
}

// 3. Today wins over weekend AND over holiday metadata
{
  const todayOnSunday = resolveRosterDateMeta('2026-12-27', '2026-12-27');
  assert.equal(todayOnSunday.isWeekend, true);
  assert.equal(todayOnSunday.isToday, true);
  assert.equal(todayOnSunday.category, 'today');
  assert.equal(getRosterHeaderThemeClass(todayOnSunday.category), 'roster-head-today');
  assert.equal(getRosterColumnThemeClass(todayOnSunday.category), 'roster-col-today');

  const sampleHolidays = { '2026-12-27': { name: 'Contoh Uji' } };
  const todayOnHoliday = resolveRosterDateMeta('2026-12-27', '2026-12-27', sampleHolidays);
  assert.equal(todayOnHoliday.category, 'today');
  assert.equal(todayOnHoliday.holiday?.name, 'Contoh Uji');
  const tooltip = buildRosterDateTooltip(todayOnHoliday, 'Kerja (Siklus)', true);
  assert.match(tooltip, /Hari ini \(WIB\)/);
  assert.match(tooltip, /Libur Nasional: Contoh Uji/);
  assert.match(tooltip, /Klik untuk ubah/);
}

// 4. Data-driven holiday highlighting stays inactive when no holiday dataset exists
{
  assert.equal(hasRosterHolidayData(undefined), false);
  assert.equal(hasRosterHolidayData(null), false);
  assert.equal(hasRosterHolidayData({}), false);
  assert.equal(hasRosterHolidayData(new Map()), false);

  const dec25NoData = resolveRosterDateMeta('2026-12-25', '2026-12-27', {});
  assert.equal(dec25NoData.holiday, null);
  assert.equal(dec25NoData.category, 'weekday');

  const dec25WithData = resolveRosterDateMeta('2026-12-25', '2026-12-27', new Map([
    ['2026-12-25', { name: 'Hari Uji' }],
  ]));
  assert.equal(hasRosterHolidayData(new Map([['2026-12-25', { name: 'Hari Uji' }]])), true);
  assert.equal(dec25WithData.category, 'holiday');
  assert.equal(getRosterHeaderThemeClass(dec25WithData.category), 'roster-head-holiday');
  assert.equal(getRosterColumnThemeClass(dec25WithData.category), 'roster-col-holiday');
}

// 5. Status badge classes keep K green and L purple even when manually overridden
{
  assert.equal(getRosterStatusBadgeClass('K', false), 'roster-status-k');
  assert.equal(getRosterStatusBadgeClass('K', true), 'roster-status-k roster-status-manual');
  assert.equal(getRosterStatusBadgeClass('L', false), 'roster-status-l');
  assert.equal(getRosterStatusBadgeClass('L', true), 'roster-status-l roster-status-manual');
  assert.equal(getRosterStatusBadgeClass('C', false), 'roster-status-c');
  assert.equal(getRosterStatusBadgeClass('P', false), 'roster-status-p');
}

// 6. Mobile 7-column Mon-Sun leading offset
{
  // 2026-12-01 is Tuesday -> offset 1 (Mon blank, Tue=1)
  assert.equal(getLeadingWeekdayOffsetMonFirst('2026-12-01'), 1);
  // 2026-06-01 is Monday -> offset 0
  assert.equal(getLeadingWeekdayOffsetMonFirst('2026-06-01'), 0);
  // 2026-11-01 is Sunday -> offset 6
  assert.equal(getLeadingWeekdayOffsetMonFirst('2026-11-01'), 6);
}

console.log('roster-display.test.ts PASSED');
