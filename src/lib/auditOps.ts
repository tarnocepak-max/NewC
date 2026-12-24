import * as XLSX from 'xlsx';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { formatDateTimeWIB, getFilenameStampWIB } from './date';
import type { AuditLogEntry } from '../types/app';

export const LOGIN_LOG_ACTIONS = ['login', 'logout', 'sign_out_all', 'force_logout', 'end_sessions'];

export interface AuditLogQuery {
  dateFrom?: string;
  dateTo?: string;
  action?: string;
  actionsIn?: string[];
  userId?: string;
  search?: string;
  limit?: number;
}

export async function fetchAuditLogs(query: AuditLogQuery): Promise<{
  entries: AuditLogEntry[];
  availableActions: string[];
  users: Array<{ id: string; label: string; email: string; role: string }>;
  truncated?: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured) {
    return {
      entries: [],
      availableActions: [],
      users: [],
      truncated: false,
      error: 'Supabase belum dikonfigurasi.',
    };
  }
  const supabase = getSupabaseClient();
  if (!supabase) {
    return {
      entries: [],
      availableActions: [],
      users: [],
      truncated: false,
      error: 'Klien Supabase belum siap.',
    };
  }

  const maxRows = query.limit ?? 500;
  let dbQuery = supabase
    .from(SCHEMA_MAPPING.auditLogsTable)
    .select('*')
    .order('created_at', { ascending: false })
    .limit(maxRows);

  if (query.dateFrom) {
    dbQuery = dbQuery.gte('created_at', `${query.dateFrom}T00:00:00+07:00`);
  }
  if (query.dateTo) {
    dbQuery = dbQuery.lte('created_at', `${query.dateTo}T23:59:59.999+07:00`);
  }
  if (query.actionsIn && query.actionsIn.length > 0) {
    dbQuery = dbQuery.in('action', query.actionsIn);
  } else if (query.action && query.action !== 'SEMUA') {
    dbQuery = dbQuery.eq('action', query.action);
  }
  if (query.userId && query.userId !== 'SEMUA') {
    dbQuery = dbQuery.eq('user_id', query.userId);
  }

  const [logsRes, profilesRes] = await Promise.all([
    dbQuery,
    supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select(`id, ${SCHEMA_MAPPING.profileNameColumn}, ${SCHEMA_MAPPING.profileRoleColumn}, email`),
  ]);

  if (logsRes.error) {
    return {
      entries: [],
      availableActions: [],
      users: [],
      error: logsRes.error.message,
    };
  }

  const profileMap = new Map<string, { name: string; email: string; role: string }>();
  const usersList: Array<{ id: string; label: string; email: string; role: string }> = [];

  if (!profilesRes.error && profilesRes.data) {
    for (const raw of profilesRes.data as unknown as Array<Record<string, unknown>>) {
      const id = String(raw.id ?? '');
      if (!id) continue;
      const name = String(raw[SCHEMA_MAPPING.profileNameColumn] ?? '').trim();
      const email = String(raw.email ?? '').trim();
      const role = String(raw[SCHEMA_MAPPING.profileRoleColumn] ?? '').trim();
      const display = name || email || id.slice(0, 8);
      profileMap.set(id, { name: display, email, role });
      usersList.push({ id, label: display, email, role });
    }
  } else {
    // Fallback jika kolom email tidak ada di tabel profiles
    const { data: simpleProfiles } = await supabase
      .from(SCHEMA_MAPPING.profilesTable)
      .select(`id, ${SCHEMA_MAPPING.profileNameColumn}, ${SCHEMA_MAPPING.profileRoleColumn}`);
    for (const raw of (simpleProfiles ?? []) as unknown as Array<Record<string, unknown>>) {
      const id = String(raw.id ?? '');
      if (!id) continue;
      const name = String(raw[SCHEMA_MAPPING.profileNameColumn] ?? '').trim();
      const role = String(raw[SCHEMA_MAPPING.profileRoleColumn] ?? '').trim();
      const display = name || id.slice(0, 8);
      profileMap.set(id, { name: display, email: '', role });
      usersList.push({ id, label: display, email: '', role });
    }
  }

  usersList.sort((a, b) => a.label.localeCompare(b.label, 'id'));

  const actionSet = new Set<string>();
  const searchTerm = (query.search ?? '').trim().toLowerCase();

  const entries: AuditLogEntry[] = ((logsRes.data ?? []) as Array<Record<string, unknown>>)
    .map((raw, idx) => {
      const userId =
        typeof raw.user_id === 'string' && raw.user_id.trim()
          ? raw.user_id.trim()
          : typeof raw.actor_id === 'string' && raw.actor_id.trim()
            ? raw.actor_id.trim()
            : null;
      const profile = userId ? profileMap.get(userId) : null;
      const action = String(raw.action ?? 'unknown').trim();
      if (action) actionSet.add(action);

      const metaRaw = raw.metadata ?? raw.details ?? raw.payload ?? null;
      const metadata =
        metaRaw && typeof metaRaw === 'object' && !Array.isArray(metaRaw)
          ? (metaRaw as Record<string, unknown>)
          : null;

      return {
        id: String(raw.id ?? `log-${idx}`),
        userId,
        userName: profile?.name || (userId ? userId.slice(0, 8) : 'Sistem'),
        userEmail: profile?.email || '',
        userRole: profile?.role || '',
        action,
        metadata,
        createdAt: typeof raw.created_at === 'string' ? raw.created_at : null,
      };
    })
    .filter((entry) => {
      if (!searchTerm) return true;
      const metaText = entry.metadata ? JSON.stringify(entry.metadata).toLowerCase() : '';
      return (
        entry.action.toLowerCase().includes(searchTerm) ||
        entry.userName.toLowerCase().includes(searchTerm) ||
        entry.userEmail.toLowerCase().includes(searchTerm) ||
        metaText.includes(searchTerm)
      );
    });

  const rawLogRows = (logsRes.data ?? []) as Array<Record<string, unknown>>;
  return {
    entries,
    availableActions: Array.from(actionSet).sort(),
    users: usersList,
    truncated: rawLogRows.length >= maxRows,
    error: null,
  };
}

export function exportAuditLogsToExcel(entries: AuditLogEntry[], prefix = 'MoraJaws_AuditLog'): void {
  const rows = entries.map((e) => ({
    'Waktu (WIB)': formatDateTimeWIB(e.createdAt),
    Aksi: e.action,
    Pengguna: e.userName,
    Email: e.userEmail,
    Peran: e.userRole,
    Metadata: e.metadata ? JSON.stringify(e.metadata) : '',
  }));
  const ws =
    rows.length > 0
      ? XLSX.utils.json_to_sheet(rows)
      : XLSX.utils.aoa_to_sheet([['Waktu (WIB)', 'Aksi', 'Pengguna', 'Email', 'Peran', 'Metadata']]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, 'Log');
  XLSX.writeFile(wb, `${prefix}_${getFilenameStampWIB()}.xlsx`);
}
