import type { RealtimeChannel } from '@supabase/supabase-js';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';
import { SCHEMA_MAPPING } from './schema';
import {
  canRoleBroadcastTyping,
  normalizeIncomingTypingPayload,
  TYPING_BROADCAST_EVENT,
  type TypingBroadcastPayload,
} from './chatTyping';

export type ChatRealtimeStatus = 'SUBSCRIBED' | 'TIMED_OUT' | 'CLOSED' | 'CHANNEL_ERROR';

export function subscribeWoChatRealtime(params: {
  woId?: string | null;
  onMessageEvent: () => void;
  onReadEvent: () => void;
  onStatusChange?: (status: ChatRealtimeStatus) => void;
}): () => void {
  if (!isSupabaseConfigured) return () => {};
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const table = SCHEMA_MAPPING.detailTables.messages;
  const channelName = params.woId ? `morajaws-chat-${params.woId}` : 'morajaws-chat-inbox';
  const channel: RealtimeChannel = supabase.channel(channelName);

  if (params.woId) {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table, filter: `wo_id=eq.${params.woId}` },
      () => params.onMessageEvent(),
    );
    channel.on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: SCHEMA_MAPPING.messageReadsTable,
        filter: `wo_id=eq.${params.woId}`,
      },
      () => params.onReadEvent(),
    );
  } else {
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table },
      () => params.onMessageEvent(),
    );
    channel.on(
      'postgres_changes',
      { event: '*', schema: 'public', table: SCHEMA_MAPPING.messageReadsTable },
      () => params.onReadEvent(),
    );
  }

  channel.subscribe((status) => {
    params.onStatusChange?.(status as ChatRealtimeStatus);
  });

  return () => {
    void supabase.removeChannel(channel);
  };
}

export interface TypingBroadcastHandle {
  sendTyping: (isTyping: boolean) => void;
  unsubscribe: () => void;
}

/**
 * Langganan broadcast indikator mengetik per WO tanpa tabel database.
 * Leader tidak pernah mengirim sinyal mengetik.
 */
export function subscribeWoTypingBroadcast(params: {
  woId: string;
  currentUserId: string | null;
  currentUserName: string;
  currentUserRole: string | null;
  onTypingEvent: (payload: TypingBroadcastPayload) => void;
}): TypingBroadcastHandle {
  const noop: TypingBroadcastHandle = { sendTyping: () => {}, unsubscribe: () => {} };
  if (!isSupabaseConfigured || !params.woId) return noop;
  const supabase = getSupabaseClient();
  if (!supabase) return noop;

  const canEmit = Boolean(params.currentUserId && canRoleBroadcastTyping(params.currentUserRole));
  let isSubscribed = false;

  const channel: RealtimeChannel = supabase.channel(`morajaws-typing-${params.woId}`, {
    config: { broadcast: { self: false } },
  });

  channel.on('broadcast', { event: TYPING_BROADCAST_EVENT }, (msg) => {
    const normalized = normalizeIncomingTypingPayload(msg?.payload, params.currentUserId);
    if (normalized) {
      params.onTypingEvent(normalized);
    }
  });

  channel.subscribe((status) => {
    isSubscribed = status === 'SUBSCRIBED';
  });

  const sendTyping = (isTyping: boolean) => {
    if (!canEmit || !isSubscribed || !params.currentUserId || !params.currentUserRole) return;
    const payload: TypingBroadcastPayload = {
      userId: params.currentUserId,
      fullName: params.currentUserName.trim().slice(0, 60) || 'Pengguna',
      role: params.currentUserRole.trim().toLowerCase(),
      isTyping,
    };
    void channel.send({
      type: 'broadcast',
      event: TYPING_BROADCAST_EVENT,
      payload,
    });
  };

  return {
    sendTyping,
    unsubscribe: () => {
      isSubscribed = false;
      void supabase.removeChannel(channel);
    },
  };
}

export function subscribeNotificationsRealtime(
  userId: string | null,
  onChange: () => void,
): () => void {
  if (!isSupabaseConfigured || !userId) return () => {};
  const supabase = getSupabaseClient();
  if (!supabase) return () => {};

  const channel = supabase
    .channel(`morajaws-notif-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: SCHEMA_MAPPING.notificationsTable },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void supabase.removeChannel(channel);
  };
}
