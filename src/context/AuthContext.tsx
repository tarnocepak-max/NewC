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
import { clearAllAttendanceExemptAcks } from '../lib/attendanceGate';

const VALID_ROLES = new Set<AppRole>(['superadmin', 'dispatch', 'leader', 'installer']);

export type SessionStage = 'checking_session' | 'verifying_profile' | 'idle';

interface AuthContextValue {
  user: UserProfile | null;
  accessToken: string | null;
  loading: boolean;
  sessionStage: SessionStage;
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
          clearAllAttendanceExemptAcks();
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
          username?: string | null;
          fullName?: string | null;
          role?: string;
          active?: boolean;
          mustChangePassword?: boolean;
          contractorId?: string | null;
          contractorName?: string | null;
          area?: string | null;
          phone?: string | null;
          altEmail?: string | null;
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
            username: typeof data.username === 'string' ? data.username : null,
            fullName: typeof data.fullName === 'string' ? data.fullName : null,
            role,
            active: data.active === true,
            mustChangePassword: data.mustChangePassword === true || metaMustChange,
            contractorId: typeof data.contractorId === 'string' ? data.contractorId : null,
            contractorName: typeof data.contractorName === 'string' ? data.contractorName : null,
            area: typeof data.area === 'string' ? data.area : null,
            phone: typeof data.phone === 'string' ? data.phone : null,
            altEmail: typeof data.altEmail === 'string' ? data.altEmail : null,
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

  const rawUsername = row[SCHEMA_MAPPING.profileUsernameColumn];
  const rawArea = row[SCHEMA_MAPPING.profileAreaColumn];
  const rawPhone = row[SCHEMA_MAPPING.profilePhoneColumn];

  return {
    profile: {
      id: userId,
      email,
      username: typeof rawUsername === 'string' && rawUsername.trim() ? rawUsername.trim().toLowerCase() : null,
      fullName: typeof rawName === 'string' && rawName.trim() ? rawName.trim() : null,
      role: roleCandidate,
      active: true,
      mustChangePassword: metaMustChange,
      contractorId,
      contractorName,
      area: typeof rawArea === 'string' && rawArea.trim() ? rawArea.trim() : null,
      phone: typeof rawPhone === 'string' && rawPhone.trim() ? rawPhone.trim() : null,
      altEmail:
        typeof appMeta.email_alternatif === 'string' && appMeta.email_alternatif.trim()
          ? appMeta.email_alternatif.trim()
          : null,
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
  const [sessionStage, setSessionStage] = useState<SessionStage>(
    isSupabaseConfigured ? 'checking_session' : 'idle',
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [isPreviewMode, setIsPreviewMode] = useState<boolean>(false);
  const pendingLoginLogRef = useRef<boolean>(false);
  const sessionSeqRef = useRef<number>(0);

  const applySession = useCallback(async (session: Session | null, expectedSeq?: number) => {
    const seq = expectedSeq ?? ++sessionSeqRef.current;
    if (!session?.user) {
      if (seq !== sessionSeqRef.current) return;
      setUser(null);
      setAccessToken(null);
      setAuthError(null);
      setSessionStage('idle');
      setLoading(false);
      return;
    }

    setSessionStage('verifying_profile');
    setAccessToken(session.access_token ?? null);
    const resolved = await resolveProfileFromSupabase(session);
    if (seq !== sessionSeqRef.current) return;
    setUser(resolved.profile);
    setAuthError(resolved.error);
    setIsPreviewMode(false);
    setSessionStage('idle');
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
      const seq = ++sessionSeqRef.current;
      setSessionStage('checking_session');
      const { data, error } = await supabase.auth.getSession();
      if (!active || seq !== sessionSeqRef.current) return;

      if (error) {
        setUser(null);
        setAccessToken(null);
        setAuthError(error.message);
        setSessionStage('idle');
        setLoading(false);
        return;
      }

      await applySession(data.session ?? null, seq);
    };

    void syncSession();

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT' || !session?.user) {
        sessionSeqRef.current += 1;
        clearAllAttendanceExemptAcks();
        setUser(null);
        setAccessToken(null);
        setAuthError(null);
        setSessionStage('idle');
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

  const signIn = useCallback(async (identifier: string, password: string) => {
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

    const trimmed = identifier.trim();
    if (!trimmed || !password) {
      const msg = 'Email/username dan kata sandi wajib diisi.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }

    setAuthError(null);
    pendingLoginLogRef.current = false;

    if (trimmed.includes('@')) {
      pendingLoginLogRef.current = true;
      try {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: trimmed.toLowerCase(),
          password,
        });

        if (error) {
          pendingLoginLogRef.current = false;
          const code = typeof error.code === 'string' ? error.code.trim() : '';
          let msg: string;
          if (code === 'invalid_credentials') {
            msg = 'Email atau kata sandi tidak valid.';
          } else if (code === 'email_not_confirmed') {
            msg = 'Email akun belum terkonfirmasi. Silakan verifikasi email terlebih dahulu.';
          } else if (code === 'user_banned') {
            msg = 'Akun ini sedang diblokir atau dinonaktifkan di autentikasi.';
          } else if (code === 'over_request_rate_limit' || error.status === 429) {
            msg = 'Terlalu banyak percobaan masuk. Silakan tunggu beberapa saat.';
          } else if (code === 'request_timeout' || error.status === 408 || error.status === 504) {
            msg = 'Koneksi ke layanan autentikasi melewati batas waktu. Silakan coba lagi.';
          } else if (code) {
            msg = `Gagal masuk (${code}): ${error.message || 'Kendala pada layanan autentikasi.'}`;
          } else {
            msg = error.message
              ? `Gagal masuk: ${error.message}`
              : 'Gagal masuk karena kendala layanan autentikasi. Silakan coba lagi.';
          }
          setAuthError(msg);
          return { ok: false, error: msg };
        }

        if (!data.session) {
          pendingLoginLogRef.current = false;
          const msg = 'Gagal mengaktifkan sesi masuk. Silakan coba lagi.';
          setAuthError(msg);
          return { ok: false, error: msg };
        }

        await applySession(data.session);
        return { ok: true, error: null };
      } catch {
        pendingLoginLogRef.current = false;
        const msg = 'Tidak dapat terhubung ke layanan autentikasi Supabase.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }
    }

    try {
      const res = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: trimmed,
          password,
        }),
      });

      const payload = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        code?: string;
        session?: { access_token?: string; refresh_token?: string };
      };

      if (!res.ok) {
        const fallbackMsg =
          payload.code === 'invalid_credentials'
            ? 'Username atau kata sandi tidak valid.'
            : `Gagal masuk ke akun (HTTP ${res.status}). Silakan coba lagi.`;
        const msg = payload.error || fallbackMsg;
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      if (!payload.session?.access_token || !payload.session?.refresh_token) {
        const msg = 'Server tidak mengembalikan sesi masuk yang valid. Silakan coba lagi.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      const { data: sessionData, error: setErr } = await supabase.auth.setSession({
        access_token: payload.session.access_token,
        refresh_token: payload.session.refresh_token,
      });

      if (setErr || !sessionData.session) {
        const msg = setErr?.code
          ? `Gagal mengaktifkan sesi masuk (${setErr.code}). Silakan coba lagi.`
          : 'Gagal mengaktifkan sesi masuk. Silakan coba lagi.';
        setAuthError(msg);
        return { ok: false, error: msg };
      }

      await applySession(sessionData.session);
      return { ok: true, error: null };
    } catch {
      const msg = 'Tidak dapat terhubung ke layanan login server.';
      setAuthError(msg);
      return { ok: false, error: msg };
    }
  }, [applySession]);

  const signOut = useCallback(async () => {
    if (isPreviewMode) {
      clearAllAttendanceExemptAcks();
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
    clearAllAttendanceExemptAcks();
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
    clearAllAttendanceExemptAcks();
    setUser(null);
    setAccessToken(null);
    setAuthError(null);
    return { ok: true, error: null };
  }, [isPreviewMode, user?.id]);

  const refreshProfile = useCallback(async () => {
    if (isPreviewMode) return;
    const supabase = getSupabaseClient();
    if (!supabase) return;
    const seq = ++sessionSeqRef.current;
    setSessionStage('checking_session');
    const { data, error } = await supabase.auth.getSession();
    if (seq !== sessionSeqRef.current) return;
    if (error) {
      setUser(null);
      setAccessToken(null);
      setAuthError(error.message);
      setSessionStage('idle');
      setLoading(false);
      return;
    }
    await applySession(data.session ?? null, seq);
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
      sessionStage,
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
      sessionStage,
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
