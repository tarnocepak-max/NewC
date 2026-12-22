import { useEffect, useRef } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from './supabase';

interface UseRealtimeTablesOptions {
  tables: string[];
  enabled?: boolean;
  debounceMs?: number;
  channelName: string;
  onChange: () => void;
}

/**
 * Langganan perubahan real-time dari Supabase postgres_changes.
 * Memicu callback onChange ter-debounce ketika ada INSERT/UPDATE/DELETE
 * pada tabel operasional yang dipantau. Tidak memakai polling setInterval.
 */
export function useRealtimeTables({
  tables,
  enabled = true,
  debounceMs = 350,
  channelName,
  onChange,
}: UseRealtimeTablesOptions): void {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const tablesKey = tables.join('|');

  useEffect(() => {
    if (!enabled || !isSupabaseConfigured || tables.length === 0) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;

    let timer: number | null = null;
    const schedule = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      timer = window.setTimeout(() => {
        timer = null;
        onChangeRef.current();
      }, debounceMs);
    };

    const channel = supabase.channel(`${channelName}-${Date.now()}`);
    for (const table of tables) {
      channel.on(
        'postgres_changes',
        { event: '*', schema: 'public', table },
        () => {
          schedule();
        },
      );
    }

    channel.subscribe();

    return () => {
      if (timer !== null) {
        window.clearTimeout(timer);
      }
      void supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [channelName, debounceMs, enabled, tablesKey]);
}
