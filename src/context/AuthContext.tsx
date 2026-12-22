import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session } from '@supabase/supabase-js';
import type { AppRole, LeaderScopeRecord, UserProfile } from '../types/app';
import { getSupabaseClient, isSupabaseConfigured } from '../lib/supabase';
import { SCHEMA_MAPPING } from '../lib/schema';

const VALID_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader', 'installer']);

interface AuthContextValue {
  user: UserProfile | null;
  accessToken: string | null;
  loading: boolean;
  authError: string | null;
  isPreviewMode: boolean;
  isConfigured: boolean;
  signIn: (email: string, password: string) => Promise<{ ok: boolean; error: string | null }>;
  signOut: () => Promise<void>;
  signOutAllDevices: () => Promise<{ ok: boolean; error: string | null }>;
  refreshProfile: () => Promise<void>;
  changeOwnPassword: (
    newPassword: string,
    confirmPassword: string,
  ) => Promise<{ ok: boolean; error: string | null }>;
  enterPreviewLayout: (role: AppRole) => void;
  switchPreviewRole: (role: AppRole) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function readQuota(row: Record<string, unknown> | null): number | null {
  if (!row) return null;
  const candidates = [SCHEMA_MAPPING.profileQuotaColumn, 'daily_quota', 'quota', 'kuota'];
  for (const key of candidates) {
    const val = row[key];
    if (typeof val === 'number' && Number.isFinite(val)) return val;
    if (typeof val === 'string' && val.trim() !== '' && Number.isFinite(Number(val))) {
      return Number(val);
    }
  }
  return null;
}

async function resolveProfileFromSupabase(
  session: Session,
): Promise<{ profile: UserProfile | null; error: string | null }> {
  const sessionUser = session.user;
  const userId = sessionUser.id;
  const email = sessionUser.email ?? '';
  const accessToken = session.access_token ?? null;
  const appMeta =
    sessionUser.app_metadata && typeof sessionUser.app_metadata === 'object'
      ? (sessionUser.app_metadata as Record<string, unknown>)
      : {};
  const metaMustChange = appMeta.must_change_password === true;

  // Prioritas 1: verifikasi peran, status active, dan app_metadata lewat endpoint server /api/me
  if (accessToken) {
    try {
      const res = await fetch('/api/me', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      if (res.status === 401) {
        const errPayload = (await res.json().catch(() => ({}))) as { code?: string; error?: string };
        if (errPayload.code === 'FORCE_LOGOUT') {
          const client = getSupabaseClient();
          await client?.auth.signOut({ scope: 'local' }).catch(() => undefined);
          return {
            profile: null,
            error: errPayload.error || 'Sesi Anda telah diakhiri oleh superadmin.',
          };
        }
      }
      if (res.ok) {
        const data = (await res.json()) as {
          userId?: string;
          email?: string | null;
          fullName?: string | null;
          role?: string;
          active?: boolean;
          mustChangePassword?: boolean;
          contractorId?: string | null;
          contractorName?: string | null;
          quota?: number | null;
          leaderScopes?: LeaderScopeRecord[];
        };
        const roleRaw = typeof data.role === 'string' ? data.role.toLowerCase() : 'installer';
        const role: AppRole = VALID_ROLES.has(roleRaw as AppRole)
          ? (roleRaw as AppRole)
          : 'installer';

        return {
          profile: {
            id: data.userId || userId,
            email: data.email || email,
            fullName: typeof data.fullName === 'string' ? data.fullName : null,
            role,
            active: data.active === true,
            mustChangePassword: data.mustChangePassword === true || metaMustChange,
            contractorId: typeof data.contractorId === 'string' ? data.contractorId : null,
            contractorName: typeof data.contractorName === 'string' ? data.contractorName : null,
            quota: typeof data.quota === 'number' ? data.quota : null,
            leaderScopes: Array.isArray(data.leaderScopes) ? data.leaderScopes : [],
          },
          error: null,
        };
      }
    } catch {
      // Lanjut ke query profil RLS di bawah jika endpoint server belum terhubung
    }
  }

  // Prioritas 2: query tabel profil langsung tunduk RLS
  const supabase = getSupabaseClient();
  if (!supabase) {
    return { profile: null, error: 'Klien Supabase belum tersedia.' };
  }

  const { data, error } = await supabase
    .from(SCHEMA_MAPPING.profilesTable)
    .select('*')
    .eq(SCHEMA_MAPPING.profileIdColumn, userId)
    .maybeSingle();

  if (error) {
    return {
      profile: null,
      error: `Gagal membaca peran pengguna dari tabel profil: ${error.message}`,
    };
  }

  const row = data as Record<string, unknown> | null;
  if (!row) {
    return {
      profile: {
        id: userId,
        email,
        fullName:
          typeof sessionUser.user_metadata?.full_name === 'string'
            ? sessionUser.user_metadata.full_name
            : null,
        role: 'installer',
        active: false,
        mustChangePassword: metaMustChange,
        contractorId: null,
        contractorName: null,
        quota: null,
        leaderScopes: [],
      },
      error: null,
    };
  }

  const rawRole = row[SCHEMA_MAPPING.profileRoleColumn];
  const roleCandidate =
    typeof rawRole === 'string' ? (rawRole.trim().toLowerCase() as AppRole) : null;
  const active = row[SCHEMA_MAPPING.profileActiveColumn] === true;
  const rawName = row[SCHEMA_MAPPING.profileNameColumn];
  const rawContractorId = row[SCHEMA_MAPPING.profileContractorIdColumn];
  const contractorId =
    typeof rawContractorId === 'string' && rawContractorId.trim() ? rawContractorId.trim() : null;

  if (!active) {
    return {
      profile: {
        id: userId,
        email,
        fullName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
        role: roleCandidate && VALID_ROLES.has(roleCandidate) ? roleCandidate : 'installer',
        active: false,
        mustChangePassword: metaMustChange,
        contractorId,
        contractorName: null,
        quota: readQuota(row),
        leaderScopes: [],
      },
      error: null,
    };
  }

  if (!roleCandidate || !VALID_ROLES.has(roleCandidate)) {
    return {
      profile: null,
      error: 'Akun Anda belum memiliki peran operasional (superadmin / dispatch / leader / installer).',
    };
  }

  let contractorName: string | null = null;
  if (contractorId) {
    const { data: contractorRow } = await supabase
      .from(SCHEMA_MAPPING.contractorsTable)
      .select('id, name')
      .eq('id', contractorId)
      .maybeSingle();
    if (contractorRow && typeof (contractorRow as { name?: unknown }).name === 'string') {
      contractorName = (contractorRow as { name: string }).name;
    }
  }

  let leaderScopes: LeaderScopeRecord[] = [];
  if (roleCandidate === 'leader') {
    const { data: scopes } = await supabase
      .from(SCHEMA_MAPPING.leaderScopesTable)
      .select('leader_id, contractor_id, area')
      .eq('leader_id', userId);
    leaderScopes = ((scopes ?? []) as Array<{
      leader_id: string;
      contractor_id: string;
      area: string;
    }>).map((s) => ({
      leaderId: s.leader_id,
      contractorId: s.contractor_id,
      area: s.area,
    }));
  }

  return {
    profile: {
      id: userId,
      email,
      fullName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
      role: roleCandidate,
      active: true,
      mustChangePassword: metaMustChange,
      contractorId,
      contractorName,
      quota: readQuota(row),
      leaderScopes,
    },
    error: null,
  };
}

async function logLoginAudit(userId: string): Promise<void> {
  const supabase = getSupabaseClient();
  if (!supabase) return;
  try {
    const { error } = await supabase.from(SCHEMA_MAPPING.auditLogsTable).insert({
      user_id: userId,
      action: 'login',
    });
    if (error) {
      // Coba tanpa user_id jika database mengisi auth.uid() otomatis lewat default kolom
      await supabase.from(SCHEMA_MAPPING.auditLogsTable).insert({
        action: 'login',
      });
    }
  } catch {
    // Jangan menghalangi proses masuk apabila pencatatan log sementara gagal
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);
  const pendingLoginLogRef = useRef<boolean>(false);

  const applySession = useCallback(async (session: Session | null) => {
    if (!session?.user) {
      setUser(null);
      setAccessToken(null);
      setAuthError(null);
      setLoading(false);
      return;
    }

    setAccessToken(session.access_token ?? null);
    const resolved = await resolveProfileFromSupabase(session);
    setUser(resolved.profile);
    setAuthError(resolved.error);
    setIsPreviewMode(false);
    setLoading(false);

    if (pendingLoginLogRef.current && resolved.profile?.active) {
      pendingLoginLogRef.current = false;
      void logLoginAudit(resolved.profile.id);
    }
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let active = true;

    const syncSession = async () => {
      const { data, error } = await supabase.auth.getSession();
      if (!active) return;

      if (error) {
        setUser(null);
        setAccessToken(null);
        setAuthError(error.message);
        setLoading(false);
        return;
      }

      await applySession(data.session ?? null);
    };

    void syncSession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        setUser(null);
        setAccessToken(null);
        setAuthError(null);
        setLoading(false);
        return;
      }
      if (event === 'TOKEN_REFRESHED') {
        setAccessToken(session.access_token ?? null);
      }
      void applySession(session);
    });

    return () => {
      active = false;
      listener.subscription.unsubscribe();
    };
  }, [applySession]);

  // RPC ping setiap 60 detik ketika pengguna sudah aktif & selesai ganti password wajib
  useEffect(() => {
    if (!isSupabaseConfigured || isPreviewMode || !user || !user.active || user.mustChangePassword) {
      return;
    }

    const supabase = getSupabaseClient();
    if (!supabase) return;

    const sendPing = () => {
      void supabase.rpc(SCHEMA_MAPPING.rpcs.ping).then(
        () => undefined,
        () => undefined,
      );
    };

    sendPing();
    const timer = window.setInterval(sendPing, 60_000);
    return () => window.clearInterval(timer);
  }, [isPreviewMode, user]);

  const signIn = useCallback(async (email: string, password: string) => {
    if (!isSupabaseConfigured) {
      const msg =
        'Supabase belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY terlebih dahulu.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }

    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Klien Supabase tidak tersedia.' };
    }

    setAuthError(null);
    pendingLoginLogRef.current = true;
    const { data, error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (error) {
      pendingLoginLogRef.current = false;
      setAuthError(error.message);
      return { ok: false, error: error.message };
    }

    if (data.session) {
      await applySession(data.session);
    }

    return { ok: true, error: null };
  }, [applySession]);

  const signOut = useCallback(async () => {
    if (isPreviewMode) {
      setIsPreviewMode(false);
      setUser(null);
      setAccessToken(null);
      setAuthError(null);
      return;
    }

    pendingLoginLogRef.current = false;
    const currentUserId = user?.id;
    const supabase = getSupabaseClient();
    if (supabase) {
      if (currentUserId) {
        await supabase
          .from(SCHEMA_MAPPING.auditLogsTable)
          .insert({ user_id: currentUserId, action: 'logout' })
          .then(
            () => undefined,
            () => undefined,
          );
      }
      await supabase.auth.signOut();
    }
    setUser(null);
    setAccessToken(null);
    setAuthError(null);
  }, [isPreviewMode, user?.id]);

  const signOutAllDevices = useCallback(async () => {
    if (isPreviewMode) {
      return { ok: false, error: 'Mode pratinjau tidak terhubung ke sesi Supabase.' };
    }
    pendingLoginLogRef.current = false;
    const supabase = getSupabaseClient();
    if (!supabase) {
      return { ok: false, error: 'Klien Supabase tidak tersedia.' };
    }
    if (user?.id) {
      await supabase
        .from(SCHEMA_MAPPING.auditLogsTable)
        .insert({ user_id: user.id, action: 'sign_out_all' })
        .then(
          () => undefined,
          () => undefined,
        );
    }
    const { error } = await supabase.auth.signOut({ scope: 'global' });
    if (error) {
      return { ok: false, error: error.message };
    }
    setUser(null);
    setAccessToken(null);
    setAuthError(null);
    return { ok: true, error: null };
  }, [isPreviewMode, user?.id]);

  const refreshProfile = useCallback(async () => {
    if (isPreviewMode) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const { data } = await supabase.auth.getSession();
    await applySession(data.session ?? null);
  }, [applySession, isPreviewMode]);

  const changeOwnPassword = useCallback(
    async (newPassword: string, confirmPassword: string) => {
      if (isPreviewMode) {
        return { ok: false, error: 'Mode pratinjau tidak terhubung ke server Supabase.' };
      }

      const supabase = getSupabaseClient();
      if (!supabase) {
        return { ok: false, error: 'Klien Supabase tidak tersedia.' };
      }

      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      if (!token) {
        return { ok: false, error: 'Sesi Anda sudah berakhir. Silakan masuk kembali.' };
      }

      try {
        const res = await fetch('/api/admin-users', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            action: 'change_own_password',
            newPassword,
            confirmPassword,
          }),
        });

        const payload = (await res.json().catch(() => ({}))) as { error?: string };
        if (!res.ok) {
          return {
            ok: false,
            error: payload.error || 'Gagal mengganti kata sandi.',
          };
        }

        // Refresh sesi agar app_metadata.must_change_password terbaru terbaca pada JWT
        const { data: refreshed } = await supabase.auth.refreshSession();
        if (refreshed.session) {
          await applySession(refreshed.session);
        } else {
          await refreshProfile();
        }

        return { ok: true, error: null };
      } catch {
        return {
          ok: false,
          error: 'Tidak dapat terhubung ke endpoint server /api/admin-users.',
        };
      }
    },
    [applySession, isPreviewMode, refreshProfile],
  );

  // Hanya tersedia saat Supabase belum dikonfigurasi (tanpa data dummy, tanpa bypass auth produksi)
  const enterPreviewLayout = useCallback((role: AppRole) => {
    if (isSupabaseConfigured) return;
    setIsPreviewMode(true);
    setAuthError(null);
    setUser({
      id: 'preview-shell',
      email: 'Belum terhubung',
      fullName: 'Pratinjau Kerangka',
      role,
      active: true,
      mustChangePassword: false,
      contractorId: null,
      contractorName: null,
      quota: null,
      leaderScopes: [],
    });
  }, []);

  const switchPreviewRole = useCallback(
    (role: AppRole) => {
      if (isSupabaseConfigured || !isPreviewMode) return;
      setUser({
        id: 'preview-shell',
        email: 'Belum terhubung',
        fullName: 'Pratinjau Kerangka',
        role,
        active: true,
        mustChangePassword: false,
        contractorId: null,
        contractorName: null,
        quota: null,
        leaderScopes: [],
      });
    },
    [isPreviewMode],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      accessToken,
      loading,
      authError,
      isPreviewMode,
      isConfigured: isSupabaseConfigured,
      signIn,
      signOut,
      signOutAllDevices,
      refreshProfile,
      changeOwnPassword,
      enterPreviewLayout,
      switchPreviewRole,
    }),
    [
      user,
      accessToken,
      loading,
      authError,
      isPreviewMode,
      signIn,
      signOut,
      signOutAllDevices,
      refreshProfile,
      changeOwnPassword,
      enterPreviewLayout,
      switchPreviewRole,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  }
  return ctx;
}
