import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import { isMissingTableError } from './messageReads';
import { pickNullableStr, pickStr } from './chatScope';
import type { NotificationItem } from '../types/app';

export async function fetchNotifications(userId: string | null): Promise<{
  items: NotificationItem[];
  tableMissing: boolean;
  error: string | null;
}> {
  if (!isSupabaseConfigured || !userId) {
    return { items: [], tableMissing: false, error: null };
  }
  const supabase = getSupabaseClient();
  if (!supabase) return { items: [], tableMissing: false, error: null };

  const query = supabase
    .from(SCHEMA_MAPPING.notificationsTable)
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(40);

  let { data, error } = await query;
  if (error && /column .* does not exist/i.test(error.message)) {
    const retry = await supabase
      .from(SCHEMA_MAPPING.notificationsTable)
      .select('*')
      .order('created_at', { ascending: false })
      .limit(40);
    data = retry.data;
    error = retry.error;
  }

  if (error) {
    if (isMissingTableError(error)) {
      return { items: [], tableMissing: true, error: null };
    }
    return { items: [], tableMissing: false, error: error.message };
  }

  const items: NotificationItem[] = ((data ?? []) as Record<string, unknown>[]).map((raw, idx) => {
    const readVal = raw.is_read ?? raw.read ?? raw.read_at;
    const isRead = typeof readVal === 'boolean' ? readVal : Boolean(readVal);
    const meta = raw.meta && typeof raw.meta === 'object' ? (raw.meta as Record<string, unknown>) : raw;
    return {
      id: pickStr(raw, ['id']) || `notif-${idx}`,
      userId: pickNullableStr(raw, ['user_id', 'recipient_id']),
      title: pickStr(raw, ['title', 'subject', 'type']) || 'Notifikasi',
      body: pickStr(raw, ['body', 'message', 'content', 'description']),
      type: pickStr(raw, ['type', 'kind', 'category']) || 'info',
      woId: pickNullableStr(meta, ['wo_id']) || pickNullableStr(raw, ['wo_id']),
      woNumber: pickNullableStr(meta, ['wo_number']) || pickNullableStr(raw, ['wo_number']),
      isRead,
      createdAt: pickNullableStr(raw, ['created_at']),
    };
  });

  return { items, tableMissing: false, error: null };
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  if (!isSupabaseConfigured || !notificationId) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from(SCHEMA_MAPPING.notificationsTable)
    .update({ is_read: true })
    .eq('id', notificationId);

  if (error && /column .* does not exist/i.test(error.message)) {
    await supabase
      .from(SCHEMA_MAPPING.notificationsTable)
      .update({ read_at: new Date().toISOString() })
      .eq('id', notificationId);
  }
}

export async function markAllNotificationsRead(userId: string | null): Promise<void> {
  if (!isSupabaseConfigured || !userId) return;
  const supabase = getSupabaseClient();
  if (!supabase) return;

  const { error } = await supabase
    .from(SCHEMA_MAPPING.notificationsTable)
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);

  if (error && /column .* does not exist/i.test(error.message)) {
    await supabase
      .from(SCHEMA_MAPPING.notificationsTable)
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', userId)
      .is('read_at', null);
  }
}
