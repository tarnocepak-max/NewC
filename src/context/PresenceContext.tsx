import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { useAuth } from './AuthContext';
import type { AppRole, OnlinePresenceUser } from '../types/app';

const PRESENCE_CHANNEL = 'morajaws-online-presence';

interface PresenceContextValue {
  onlineUsers: OnlinePresenceUser[];
  onlineUserIds: Set<string>;
  presenceReady: boolean;
}

const PresenceContext = createContext<PresenceContextValue>({
  onlineUsers: [],
  onlineUserIds: new Set<string>(),
  presenceReady: false,
});

const VALID_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader', 'installer']);

export function PresenceProvider({ children }: { children: ReactNode }) {
  const { user, isPreviewMode } = useAuth();
  const [onlineUsers, setOnlineUsers] = useState<OnlinePresenceUser[]>([]);
  const [presenceReady, setPresenceReady] = useState(false);

  useEffect(() => {
    if (!isSupabaseConfigured || isPreviewMode || !user || !user.active || user.mustChangePassword) {
      setOnlineUsers([]);
      setPresenceReady(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const channel = supabase.channel(PRESENCE_CHANNEL, {
      config: {
        presence: {
          key: user.id,
        },
      },
    });

    const syncFromChannel = () => {
      const state = channel.presenceState<Record<string, unknown>>();
      const byId = new Map<string, OnlinePresenceUser>();

      for (const [key, metas] of Object.entries(state)) {
        const meta = Array.isArray(metas) && metas.length > 0 ? metas[0] : null;
        if (!meta) continue;
        const userId = typeof meta.userId === 'string' && meta.userId ? meta.userId : key;
        const roleCandidate = typeof meta.role === 'string' ? meta.role.toLowerCase() : 'installer';
        const role: AppRole = VALID_ROLES.has(roleCandidate as AppRole)
          ? (roleCandidate as AppRole)
          : 'installer';
        byId.set(userId, {
          userId,
          fullName: typeof meta.fullName === 'string' && meta.fullName ? meta.fullName : 'Staf',
          email: typeof meta.email === 'string' ? meta.email : '',
          role,
          onlineAt:
            typeof meta.onlineAt === 'string' && meta.onlineAt
              ? meta.onlineAt
              : new Date().toISOString(),
        });
      }

      setOnlineUsers(
        Array.from(byId.values()).sort((a, b) => a.fullName.localeCompare(b.fullName, 'id')),
      );
      setPresenceReady(true);
    };

    channel
      .on('presence', { event: 'sync' }, syncFromChannel)
      .on('presence', { event: 'join' }, syncFromChannel)
      .on('presence', { event: 'leave' }, syncFromChannel)
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          void channel.track({
            userId: user.id,
            fullName: user.fullName || user.email || 'Staf',
            email: user.email,
            role: user.role,
            onlineAt: new Date().toISOString(),
          });
        }
      });

    return () => {
      void channel.untrack();
      void supabase.removeChannel(channel);
    };
  }, [isPreviewMode, user]);

  const onlineUserIds = useMemo(
    () => new Set(onlineUsers.map((item) => item.userId)),
    [onlineUsers],
  );

  const value = useMemo<PresenceContextValue>(
    () => ({
      onlineUsers,
      onlineUserIds,
      presenceReady,
    }),
    [onlineUsers, onlineUserIds, presenceReady],
  );

  return <PresenceContext.Provider value={value}>{children}</PresenceContext.Provider>;
}

export function usePresence(): PresenceContextValue {
  return useContext(PresenceContext);
}
