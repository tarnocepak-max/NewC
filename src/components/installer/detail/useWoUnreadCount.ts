import { useCallback, useEffect, useRef, useState } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { fetchMessageReadsByWoIds } from '../../../lib/chatReadsClient';
import { countUnreadMessagesForWo } from '../../../lib/messageReads';
import { SCHEMA_MAPPING } from '../../../lib/schema';
import { getSupabaseClient, isSupabaseConfigured } from '../../../lib/supabase';

/**
 * Hitung jumlah pesan belum dibaca khusus satu WO tanpa pernah menandai pesan dibaca.
 * Menggunakan channel realtime terpisah agar tidak berbenturan dengan channel LiveChatThread.
 */
export function useWoUnreadCount(params: {
  woId: string;
  userId: string | null;
  enabled?: boolean;
}) {
  const { woId, userId, enabled = true } = params;
  const [unreadCount, setUnreadCount] = useState(0);
  const seqRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!enabled || !isSupabaseConfigured || !woId || !userId) {
      setUnreadCount(0);
      return;
    }
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const reqSeq = ++seqRef.current;
    const msgTable = SCHEMA_MAPPING.detailTables.messages;

    const [msgRes, readsRes] = await Promise.all([
      supabase
        .from(msgTable)
        .select('sender_id, created_at')
        .eq('wo_id', woId)
        .order('created_at', { ascending: false })
        .limit(200),
      fetchMessageReadsByWoIds([woId], { userId }),
    ]);

    if (reqSeq !== seqRef.current) return;
    if (msgRes.error) return;
    if (readsRes.tableMissing) {
      setUnreadCount(0);
      return;
    }
    if (readsRes.loadFailed) return;

    const rows = (msgRes.data ?? []) as Array<{ sender_id?: string | null; created_at?: string | null }>;
    const myReadRow = (readsRes.byWoId.get(woId) ?? []).find((r) => r.userId === userId);
    const nextUnread = countUnreadMessagesForWo(
      rows.map((r) => ({
        senderId: typeof r.sender_id === 'string' ? r.sender_id : null,
        createdAt: typeof r.created_at === 'string' ? r.created_at : null,
      })),
      userId,
      myReadRow?.lastReadAt ?? null,
    );
    setUnreadCount(nextUnread);
  }, [enabled, userId, woId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || !woId || !userId) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel: RealtimeChannel = supabase.channel(`morajaws-chat-unread-${woId}`);
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: SCHEMA_MAPPING.detailTables.messages,
        filter: `wo_id=eq.${woId}`,
      },
      () => void refresh(),
    );
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: SCHEMA_MAPPING.messageReadsTable,
        filter: `wo_id=eq.${woId}`,
      },
      () => void refresh(),
    );
    channel.subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [enabled, refresh, userId, woId]);

  return { unreadCount, refreshUnread: refresh };
}
