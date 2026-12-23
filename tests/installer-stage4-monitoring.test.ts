import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type {
  AttendanceRecord,
  InstallerDirectoryItem,
  InstallerLastLocation,
  LeaveRecord,
  WorkOrderRow,
} from '../src/types/app.js';

interface Stage4Modules {
  buildInstallerMonitoringRows: (params: Record<string, unknown>) => Array<Record<string, unknown>>;
  buildInstallerMonitoringSummary: (rows: Array<Record<string, unknown>>) => Record<string, number>;
  filterAndSortMonitoringRows: (
    rows: Array<Record<string, unknown>>,
    filter: Record<string, unknown>,
  ) => Array<Record<string, unknown>>;
  computeAvgClockInMinutesWIB: (records: AttendanceRecord[]) => number | null;
  computeTotalWorkMinutes: (
    records: AttendanceRecord[],
    todayIso: string,
    nowMs: number,
  ) => number;
  countLeaveDaysInRange: (
    staffId: string,
    leaves: LeaveRecord[],
    rangeFrom: string,
    rangeTo: string,
  ) => number;
  formatMinutesAsClockWIB: (minutes: number | null) => string;
  formatMinutesAsDuration: (minutes: number | null) => string;
  buildMonitoringExcelPayload: (
    rows: Array<Record<string, unknown>>,
    todayIso?: string,
  ) => {
    summarySheet: Array<Record<string, string | number>>;
    attendanceSheet: Array<Record<string, string | number>>;
    workOrdersSheet: Array<Record<string, string | number>>;
  };
  MonitoringSummaryStrip: React.ComponentType<Record<string, unknown>>;
  MonitoringInstallerTable: React.ComponentType<Record<string, unknown>>;
}

async function withStage4Modules<T>(fn: (mods: Stage4Modules) => T | Promise<T>): Promise<T> {
  const outFile = path.resolve('tests/.stage4-monitoring.tmp.mjs');
  const virtualEntry = `
    export {
      buildInstallerMonitoringRows,
      buildInstallerMonitoringSummary,
      filterAndSortMonitoringRows,
      computeAvgClockInMinutesWIB,
      computeTotalWorkMinutes,
      countLeaveDaysInRange,
      formatMinutesAsClockWIB,
      formatMinutesAsDuration,
      buildMonitoringExcelPayload,
    } from ${JSON.stringify(path.resolve('src/lib/installerMonitoring.ts'))};
    export { MonitoringSummaryStrip } from ${JSON.stringify(path.resolve('src/components/monitoring/MonitoringSummaryStrip.tsx'))};
    export { MonitoringInstallerTable } from ${JSON.stringify(path.resolve('src/components/monitoring/MonitoringInstallerTable.tsx'))};
  `;
  await build({
    stdin: {
      contents: virtualEntry,
      resolveDir: path.resolve('.'),
      loader: 'ts',
    },
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'es2022',
    outfile: outFile,
    packages: 'external',
    define: {
      'import.meta.env': '{}',
    },
  });
  try {
    const mods = (await import(pathToFileURL(outFile).href)) as Stage4Modules;
    return await fn(mods);
  } finally {
    await fs.rm(outFile, { force: true });
  }
}

function makeInstaller(overrides: Partial<InstallerDirectoryItem> = {}): InstallerDirectoryItem {
  return {
    id: 'inst-1',
    email: 'budi@morajaws.id',
    username: 'budi',
    fullName: 'Budi Santoso',
    phone: '08123456789',
    active: true,
    contractorId: 'ctr-1',
    contractorName: 'Mitra Satu',
    area: 'Jakarta Selatan',
    dailyQuota: 6,
    ...overrides,
  };
}

function makeWo(overrides: Partial<WorkOrderRow> = {}): WorkOrderRow {
  return {
    id: 'wo-1',
    ticketCode: 'WO-001',
    customerId: 'CUST-1',
    customerName: 'Andi',
    phone1: '0811111111',
    phone2: '',
    phone3: '',
    address: 'Jl. Mawar 1',
    streetAlt: '',
    clusterName: '',
    area: 'Jakarta Selatan',
    fdtCode: 'FDT-1',
    fatCode: 'FAT-1',
    slotTime: '09:00-11:00',
    source: 'Internal',
    serviceType: 'Install',
    contractor: 'Mitra Satu',
    installer: 'Budi Santoso',
    installerId: 'inst-1',
    status: 'On Progress',
    scheduledAt: '2026-12-23',
    updatedAt: '2026-12-23T02:00:00.000Z',
    ...overrides,
  };
}

const results: Array<{ name: string; status: 'PASS' | 'FAIL'; detail?: string }> = [];

function runCase(name: string, fn: () => void): void {
  try {
    fn();
    results.push({ name, status: 'PASS' });
  } catch (err) {
    results.push({ name, status: 'FAIL', detail: err instanceof Error ? err.message : String(err) });
  }
}

async function main(): Promise<void> {
  await withStage4Modules((mods) => {
    const todayIso = '2026-12-23';
    const nowMs = new Date('2026-12-23T05:00:00.000Z').getTime(); // 12:00 WIB

    const installers = [
      makeInstaller({ id: 'inst-1', fullName: 'Budi Santoso', dailyQuota: 4 }),
      makeInstaller({
        id: 'inst-2',
        email: 'sari@morajaws.id',
        username: 'sari',
        fullName: 'Sari Dewi',
        contractorId: 'ctr-2',
        contractorName: 'Mitra Dua',
        area: 'Depok',
        dailyQuota: 5,
      }),
      makeInstaller({
        id: 'inst-3',
        email: 'eko@morajaws.id',
        username: 'eko',
        fullName: 'Eko Pratama',
        contractorId: 'ctr-1',
        contractorName: 'Mitra Satu',
        area: 'Jakarta Selatan',
        dailyQuota: 5,
      }),
    ];

    const workOrders = [
      makeWo({ id: 'w1', ticketCode: 'WO-001', installerId: 'inst-1', status: 'approved' }),
      makeWo({ id: 'w2', ticketCode: 'WO-002', installerId: 'inst-1', status: 'revision', scheduledAt: '2026-12-22' }),
      makeWo({ id: 'w3', ticketCode: 'WO-003', installerId: 'inst-1', status: 'cancelled' }),
      makeWo({ id: 'w4', ticketCode: 'WO-004', installerId: 'inst-1', status: 'waiting_verification' }),
      makeWo({ id: 'w5', ticketCode: 'WO-005', installerId: 'inst-1', status: 'On Progress' }),
      makeWo({ id: 'w6', ticketCode: 'WO-006', installerId: 'inst-1', status: 'assigned' }),
      makeWo({ id: 'w7', ticketCode: 'WO-007', installerId: 'inst-1', status: 'assigned' }),
      // w8 sengaja mempertahankan teks installer lama "Budi Santoso" sementara installerId = "inst-2"
      // untuk memastikan tidak terjadi double-counting antar installer.
      makeWo({ id: 'w8', ticketCode: 'WO-008', installerId: 'inst-2', contractor: 'Mitra Dua', area: 'Depok', status: 'approved' }),
    ];

    const attendanceRecords: AttendanceRecord[] = [
      {
        staffId: 'inst-1',
        workDate: '2026-12-22',
        inAt: '2026-12-22T01:00:00.000Z', // 08:00 WIB
        outAt: '2026-12-22T09:30:00.000Z', // 16:30 WIB (8j 30m)
        lat: -6.2,
        lng: 106.8,
        selfiePath: 'inst-1/2026-12-22_in.jpg',
      },
      {
        staffId: 'inst-1',
        workDate: '2026-12-23',
        inAt: '2026-12-23T02:00:00.000Z', // 09:00 WIB -> running 3j until 12:00 WIB
        outAt: null,
        lat: -6.21,
        lng: 106.81,
        selfiePath: 'inst-1/2026-12-23_in.jpg',
      },
      // Hari lampau lupa absen pulang -> tidak boleh menggelembungkan durasi
      {
        staffId: 'inst-2',
        workDate: '2026-12-21',
        inAt: '2026-12-21T01:00:00.000Z',
        outAt: null,
        lat: -6.3,
        lng: 106.82,
        selfiePath: 'inst-2/2026-12-21_in.jpg',
      },
    ];

    const leaves: LeaveRecord[] = [
      {
        id: 'lv-1',
        staffId: 'inst-3',
        dateFrom: '2026-12-22',
        dateTo: '2026-12-23',
        kind: 'Izin',
        note: 'Urusan keluarga',
        status: 'approved',
        decidedBy: 'admin',
      },
    ];

    const locationsByStaffId = new Map<string, InstallerLastLocation>([
      [
        'inst-2',
        {
          staffId: 'inst-2',
          lat: -6.31,
          lng: 106.83,
          accuracyM: 8,
          recordedAt: '2026-12-23T04:58:00.000Z', // fresh 2m ago
        },
      ],
    ]);

    const onlineUserIds = new Set<string>(['inst-1']);

    runCase('computeAvgClockInMinutesWIB & formatMinutesAsClockWIB akurat pada zona WIB', () => {
      const avg = mods.computeAvgClockInMinutesWIB(attendanceRecords.slice(0, 2));
      assert.equal(avg, 510); // avg of 08:00 (480) & 09:00 (540) = 08:30 (510)
      assert.equal(mods.formatMinutesAsClockWIB(avg), '08:30 WIB');
      assert.equal(mods.computeAvgClockInMinutesWIB([]), null);
      assert.equal(mods.formatMinutesAsClockWIB(null), '—');
    });

    runCase('computeTotalWorkMinutes menghitung durasi berjalan hanya hari ini & aman terhadap clock-out lama yang kosong', () => {
      const budiMins = mods.computeTotalWorkMinutes(attendanceRecords.slice(0, 2), todayIso, nowMs);
      assert.equal(budiMins, 510 + 180); // 8j 30m + 3j = 690 menit
      assert.equal(mods.formatMinutesAsDuration(budiMins), '11j 30m');

      const sariMins = mods.computeTotalWorkMinutes([attendanceRecords[2]], todayIso, nowMs);
      assert.equal(sariMins, 0);
      assert.equal(mods.formatMinutesAsDuration(sariMins), '—');
    });

    runCase('countLeaveDaysInRange memotong rentang cuti sesuai filter tanggal', () => {
      assert.equal(mods.countLeaveDaysInRange('inst-3', leaves, '2026-12-23', '2026-12-23'), 1);
      assert.equal(mods.countLeaveDaysInRange('inst-3', leaves, '2026-12-21', '2026-12-25'), 2);
      assert.equal(mods.countLeaveDaysInRange('inst-1', leaves, '2026-12-21', '2026-12-25'), 0);
    });

    const rows = mods.buildInstallerMonitoringRows({
      installers,
      workOrders,
      attendanceRecords,
      leaves,
      locationsByStaffId,
      onlineUserIds,
      defaultQuota: 6,
      dateFrom: '2026-12-22',
      dateTo: '2026-12-23',
      todayIso,
      nowMs,
    });

    runCase('buildInstallerMonitoringRows menghitung revisi, overdue, kuota, online (Presence + GPS), dan rekap multi-hari', () => {
      const budi = rows.find((r) => (r.installer as InstallerDirectoryItem).id === 'inst-1')!;
      assert.equal(budi.totalWo, 7);
      assert.equal(budi.selesai, 1);
      assert.equal(budi.revisi, 1);
      assert.equal(budi.overdue, 1);
      assert.equal(budi.batal, 1);
      assert.equal(budi.waitingVerification, 1);
      assert.equal(budi.completionPct, 17); // 1 / 6 = 16.6 -> 17%
      assert.equal(budi.loadToday, 5); // w1,w4,w5,w6,w7 (w3 cancelled, w2 date 22)
      assert.equal(budi.remainingQuota, -1); // quota 4 - load 5
      assert.equal(budi.isOnline, true);
      assert.equal(budi.presenceOnline, true);
      assert.equal(budi.locationOnline, false);
      assert.equal(budi.presentDays, 2);
      assert.equal(budi.completedDays, 1);

      const sari = rows.find((r) => (r.installer as InstallerDirectoryItem).id === 'inst-2')!;
      assert.equal(sari.isOnline, true);
      assert.equal(sari.locationOnline, true);
      assert.equal(sari.presenceOnline, false);
      assert.equal(sari.completionPct, 100);

      const eko = rows.find((r) => (r.installer as InstallerDirectoryItem).id === 'inst-3')!;
      assert.equal(eko.leaveDays, 2);
      assert.equal(eko.isOnline, false);
    });

    runCase('buildInstallerMonitoringSummary & filterAndSortMonitoringRows bekerja akurat', () => {
      const summary = mods.buildInstallerMonitoringSummary(rows);
      assert.equal(summary.totalInstallers, 3);
      assert.equal(summary.onlineCount, 2);
      assert.equal(summary.presentCount, 1);
      assert.equal(summary.leaveCount, 1);
      assert.equal(summary.absentCount, 1);
      assert.equal(summary.revisi, 1);
      assert.equal(summary.overdue, 1);
      assert.equal(summary.selesai, 2);

      const onlyRevision = mods.filterAndSortMonitoringRows(rows, {
        search: '',
        contractor: '',
        area: '',
        status: 'revision',
        sortBy: 'total',
        sortDir: 'desc',
      });
      assert.equal(onlyRevision.length, 1);
      assert.equal((onlyRevision[0].installer as InstallerDirectoryItem).id, 'inst-1');

      const onlyQuotaFull = mods.filterAndSortMonitoringRows(rows, {
        search: '',
        contractor: '',
        area: '',
        status: 'quota_full',
        sortBy: 'name',
        sortDir: 'asc',
      });
      assert.equal(onlyQuotaFull.length, 1);

      const searchSari = mods.filterAndSortMonitoringRows(rows, {
        search: 'depok',
        contractor: '',
        area: '',
        status: 'all',
        sortBy: 'name',
        sortDir: 'asc',
      });
      assert.equal(searchSari.length, 1);
      assert.equal((searchSari[0].installer as InstallerDirectoryItem).id, 'inst-2');
    });

    runCase('buildMonitoringExcelPayload menghasilkan 3 sheet lengkap (Ringkasan, Absensi, Detail WO)', () => {
      const payload = mods.buildMonitoringExcelPayload(rows, todayIso);
      assert.equal(payload.summarySheet.length, 3);
      assert.equal(payload.attendanceSheet.length, 3);
      assert.equal(payload.workOrdersSheet.length, 8);
      assert.equal(payload.summarySheet[0]['Status Absensi'], 'Hadir');
      assert.equal(payload.summarySheet[0].Revisi, 1);
      assert.equal(payload.workOrdersSheet.some((r) => r.Revisi === 'Ya'), true);
    });

    runCase('SSR MonitoringSummaryStrip & MonitoringInstallerTable merender tab progress dan recap tanpa raw storage path', () => {
      const summary = mods.buildInstallerMonitoringSummary(rows);
      const stripHtml = renderToStaticMarkup(
        React.createElement(mods.MonitoringSummaryStrip, {
          summary,
          activeStatus: 'revision',
          activeTab: 'progress',
          onSelectStatus: () => {},
        }),
      );
      assert.equal(stripHtml.includes('Total WO'), true);
      assert.equal(stripHtml.includes('Revisi'), true);
      assert.equal(stripHtml.includes('Online Sekarang'), true);
      assert.equal(stripHtml.includes('Belum Absen'), true);

      const progressHtml = renderToStaticMarkup(
        React.createElement(mods.MonitoringInstallerTable, {
          tab: 'progress',
          rows,
          targetDate: todayIso,
          dateFrom: '2026-12-22',
          dateTo: todayIso,
          waTemplates: [],
          loading: false,
          onSelectRow: () => {},
        }),
      );
      assert.equal(progressHtml.includes('Monitoring Progres &amp; Kehadiran'), true);
      assert.equal(progressHtml.includes('Budi Santoso'), true);
      assert.equal(progressHtml.includes('Cuti (Izin)'), true);
      assert.equal(progressHtml.includes('inst-1/2026-12-23_in.jpg'), false);

      const recapHtml = renderToStaticMarkup(
        React.createElement(mods.MonitoringInstallerTable, {
          tab: 'recap',
          rows,
          targetDate: todayIso,
          dateFrom: '2026-12-22',
          dateTo: todayIso,
          waTemplates: [],
          loading: false,
          onSelectRow: () => {},
        }),
      );
      assert.equal(recapHtml.includes('Rekap Absensi &amp; Performa Installer'), true);
      assert.equal(recapHtml.includes('08:30 WIB'), true);
      assert.equal(recapHtml.includes('11j 30m'), true);

      const emptyHtml = renderToStaticMarkup(
        React.createElement(mods.MonitoringInstallerTable, {
          tab: 'progress',
          rows: [],
          targetDate: todayIso,
          dateFrom: todayIso,
          dateTo: todayIso,
          waTemplates: [],
          loading: false,
          onSelectRow: () => {},
          onResetFilters: () => {},
        }),
      );
      assert.equal(emptyHtml.includes('Tidak ada data installer untuk filter ini.'), true);
      assert.equal(emptyHtml.includes('Reset Filter'), true);
    });
  });

  let failed = 0;
  for (const r of results) {
    console.log(`[${r.status}] ${r.name}${r.detail ? ` :: ${r.detail}` : ''}`);
    if (r.status === 'FAIL') failed += 1;
  }
  console.log(`\nTotal: ${results.length}, PASS: ${results.length - failed}, FAIL: ${failed}`);
  if (failed > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
