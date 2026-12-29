import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { formatBadgeCount } from '../src/components/MenuBadge.js';
import {
  ASSIGN_EXCLUDED_STATUSES,
  INSTALLER_FINISHED_STATUSES,
  INSTALLER_TODAY_EXCLUDED_STATUSES,
  WO_STATUS_SET,
} from '../src/lib/woStatus.js';

async function runTests(): Promise<void> {
  // 1. Format angka badge: angka asli penuh tanpa batas "99+"
  assert.equal(formatBadgeCount(0), '0');
  assert.equal(formatBadgeCount(-5), '0');
  assert.equal(formatBadgeCount(Number.NaN), '0');
  assert.equal(formatBadgeCount(1), '1');
  assert.equal(formatBadgeCount(42.9), '42');
  assert.equal(formatBadgeCount(99), '99');
  assert.equal(formatBadgeCount(100), '100');
  assert.equal(formatBadgeCount(128), '128');
  assert.equal(formatBadgeCount(1250), '1250');

  // 2. Pastikan CounterBadge tidak lagi memiliki batas default max = 99
  const badgeSrc = await fs.readFile(path.resolve('src/components/ui/Badge.tsx'), 'utf8');
  assert.doesNotMatch(badgeSrc, /max\s*=\s*99/);

  // 3. Konstanta status enum harus selalu valid terhadap wo_status PostgreSQL
  for (const s of [
    ...ASSIGN_EXCLUDED_STATUSES,
    ...INSTALLER_FINISHED_STATUSES,
    ...INSTALLER_TODAY_EXCLUDED_STATUSES,
  ]) {
    assert.ok(WO_STATUS_SET.has(s), `Invalid wo_status enum: ${s}`);
  }

  assert.deepEqual([...ASSIGN_EXCLUDED_STATUSES], ['done', 'cancelled', 'waiting_verification']);
  assert.deepEqual([...INSTALLER_FINISHED_STATUSES], ['waiting_verification', 'done', 'cancelled']);
  assert.ok(INSTALLER_TODAY_EXCLUDED_STATUSES.includes('revision'));

  // 4. Verifikasi SQL migrasi get_unread_count() & get_today_waiting_verification_count()
  const sql = await fs.readFile(
    path.resolve('supabase/migrations/20261226_menu_badge_unread_count_rpc.sql'),
    'utf8',
  );
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_unread_count\(\)/i);
  assert.match(sql, /CREATE OR REPLACE FUNCTION public\.get_today_waiting_verification_count\(\)/i);
  assert.match(sql, /CREATE INDEX IF NOT EXISTS idx_messages_created_at/i);
  assert.match(sql, /RETURNS integer/i);
  assert.match(sql, /SECURITY INVOKER/i);
  assert.doesNotMatch(sql, /SECURITY DEFINER/i);
  assert.match(sql, /auth\.uid\(\)/i);
  assert.match(sql, /Asia\/Jakarta/i);
  assert.match(sql, /m\.created_at >= b\.start_at/i);
  assert.match(sql, /m\.created_at < b\.end_at/i);
  assert.match(sql, /lr\.report_created_at >= b\.start_at/i);
  assert.match(sql, /lr\.report_created_at < b\.end_at/i);
  assert.match(sql, /public\.v_wo_latest_report/i);
  assert.match(sql, /'waiting_verification'::public\.wo_status/i);
  assert.match(sql, /NOT EXISTS/i);
  assert.match(sql, /public\.message_reads/i);
  assert.match(sql, /wo\.deleted_at IS NULL/i);
  assert.match(sql, /REVOKE ALL ON FUNCTION public\.get_unread_count\(\) FROM PUBLIC, anon;/i);
  assert.match(sql, /GRANT EXECUTE ON FUNCTION public\.get_unread_count\(\) TO authenticated;/i);
  assert.match(
    sql,
    /REVOKE ALL ON FUNCTION public\.get_today_waiting_verification_count\(\) FROM PUBLIC, anon;/i,
  );
  assert.match(
    sql,
    /GRANT EXECUTE ON FUNCTION public\.get_today_waiting_verification_count\(\) TO authenticated;/i,
  );

  // 5. Verifikasi CSS 3D neon biru (desain final), dot bola 3D radial, lebar dinamis nowrap, & prefers-reduced-motion
  const css = await fs.readFile(path.resolve('src/index.css'), 'utf8');
  assert.match(
    css,
    /\.menu-neon-badge\s*\{[\s\S]*?linear-gradient\(180deg,\s*#60A5FA 0%,\s*#2563EB 50%,\s*#1D4ED8 100%\)[\s\S]*?color:\s*#FFFFFF[\s\S]*?font-weight:\s*800[\s\S]*?0 3px 0 #1E3A8A[\s\S]*?0 0 10px rgba\(59,\s*130,\s*246,\s*0\.75\)/i,
  );
  assert.match(css, /\.menu-neon-badge\s*\{[\s\S]*?border-radius:\s*9999px/i);
  assert.match(css, /\.menu-neon-badge\s*\{[\s\S]*?width:\s*auto[\s\S]*?max-width:\s*none[\s\S]*?min-width:\s*20px[\s\S]*?white-space:\s*nowrap/i);
  assert.match(
    css,
    /\.menu-neon-dot\s*\{[\s\S]*?radial-gradient\(circle at 35% 30%,\s*#60A5FA 0%,\s*#2563EB 55%,\s*#1D4ED8 100%\)[\s\S]*?0 1\.5px 0 #1E3A8A[\s\S]*?0 0 10px rgba\(59,\s*130,\s*246,\s*0\.75\)[\s\S]*?menu-neon-pulse/i,
  );
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?\.menu-neon-dot[\s\S]*?animation:\s*none/i);

  // 6. Verifikasi badge Assign khusus Leader memakai format "WO"
  const appShell = await fs.readFile(path.resolve('src/components/AppShell.tsx'), 'utf8');
  assert.match(
    appShell,
    /user\.role === 'leader' && item\.id === 'assign' \? 'WO' : undefined/,
  );

  // 7. Verifikasi badge & dot Verifikasi memakai sumber data tunggal get_verification_summary (waiting)
  //    dan antrean memakai view v_pending_verification_wos
  const hookSrc = await fs.readFile(path.resolve('src/hooks/useBadgeCounts.ts'), 'utf8');
  const verOpsSrc = await fs.readFile(path.resolve('src/lib/verificationOps.ts'), 'utf8');
  assert.match(hookSrc, /fetchVerificationSummary\(\)/);
  assert.doesNotMatch(hookSrc, /WAITING_VERIFICATION_STATUSES/);
  assert.doesNotMatch(hookSrc, /todayWaitingVerificationCount/);
  assert.match(hookSrc, /subscribeVerificationRefresh/);
  assert.match(hookSrc, /SCHEMA_MAPPING\.workOrdersTable/);
  assert.match(hookSrc, /visibilitychange/);
  assert.match(hookSrc, /getMsUntilNextMidnightWIB/);
  assert.match(hookSrc, /if \(role === 'dispatch'\)[\s\S]*?if \(menuId === 'verifikasi'\) return counts\.verifikasi;/);
  assert.match(verOpsSrc, /\.rpc\(rpcName\)\.single\(\)/);
  assert.match(verOpsSrc, /row\?\.waiting/);
  assert.match(verOpsSrc, /row\?\.done/);
  assert.match(verOpsSrc, /row\?\.pending/);
  assert.match(verOpsSrc, /row\?\.reschedule/);
  assert.match(verOpsSrc, /row\?\.cancel/);
  assert.match(verOpsSrc, /row\?\.verified_today/);
  assert.match(verOpsSrc, /v_pending_verification_wos|pendingVerificationWosView/);
  for (const col of [
    'wo_id',
    'wo_number',
    'customer_id',
    'customer_name',
    'contractor_id',
    'area',
    'installer_id',
    'appointment_date',
    'report_id',
    'report_result',
    'report_created_at',
  ]) {
    assert.ok(verOpsSrc.includes(`'${col}'`), `Missing v_pending_verification_wos column: ${col}`);
  }
  assert.match(verOpsSrc, /emitVerificationRefresh\(\);\s*return \{ ok: true, error: null \};/);

  console.log('menu-badges.test.ts: PASS');
}

await runTests();
