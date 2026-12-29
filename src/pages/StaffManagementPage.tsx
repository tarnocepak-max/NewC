import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import {
  ArrowRight,
  Download,
  KeyRound,
  LogOut,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { Badge } from '../components/ui';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';
import { getSupabaseClient } from '../lib/supabase';
import {
  USERNAME_RE,
  buildDefaultEmail,
  exportAccountsToExcel,
  isPasswordPairValid,
  normalizeUsername,
  slugifyUsername,
  validatePasswordPair,
} from '../lib/accountUtils';
import {
  PasswordPairFields,
  RoleCardSelector,
  SearchableContractorSelect,
  SearchableMultiAreaSelect,
} from '../components/AccountFormControls';
import {
  DeleteAccountConfirmModal,
  OnceCredentialsModal,
  OnceRecoveryTokenModal,
  ResetPasswordModal,
} from '../components/AccountActionModals';
import type {
  AppRole,
  ContractorRecord,
  LeaderScopeRecord,
  RecoveryTokenOnce,
  StaffMember,
  TemporaryCredential,
} from '../types/app';

const STAFF_CREATE_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader'];
const ALL_ROLES: AppRole[] = ['superadmin', 'dispatch', 'leader', 'installer'];

interface ScopeDraftRow {
  key: string;
  contractorId: string;
  area: string;
}

interface ScopeConflict {
  contractorId: string;
  contractorName: string;
  area: string;
  currentLeaderId: string;
  currentLeaderName: string;
}

interface StaffManagementPageProps {
  onNavigateInstallers?: () => void;
}

interface EditScopeGroup {
  key: string;
  contractorId: string;
  areas: string[];
}

export function StaffManagementPage({ onNavigateInstallers }: StaffManagementPageProps) {
  const { user, isConfigured, isPreviewMode } = useAuth();
  const isSuperadmin = user?.role === 'superadmin';
  const [activeTab, setActiveTab] = useState<'staff' | 'scopes'>('staff');
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [allScopes, setAllScopes] = useState<LeaderScopeRecord[]>([]);
  const [areaOptions, setAreaOptions] = useState<string[]>([]);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Filters
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'INACTIVE'>('ALL');

  // Bulk selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bulkConfirmOpen, setBulkConfirmOpen] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  // Create staff modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createName, setCreateName] = useState('');
  const [createUsername, setCreateUsername] = useState('');
  const [createUsernameTouched, setCreateUsernameTouched] = useState(false);
  const [createUsernameStatus, setCreateUsernameStatus] = useState<{
    checking: boolean;
    available: boolean | null;
    message: string | null;
    suggestion?: string;
  }>({ checking: false, available: null, message: null });
  const [createEmail, setCreateEmail] = useState('');
  const [createAltEmail, setCreateAltEmail] = useState('');
  const [createPhone, setCreatePhone] = useState('');
  const [createRole, setCreateRole] = useState<AppRole>('dispatch');
  const [createContractorId, setCreateContractorId] = useState('');
  const [createAreas, setCreateAreas] = useState<string[]>([]);
  const [createQuota, setCreateQuota] = useState('');
  const [createActive, setCreateActive] = useState(true);
  const [createMustChange, setCreateMustChange] = useState(true);
  const [createPassword, setCreatePassword] = useState('');
  const [createConfirmPassword, setCreateConfirmPassword] = useState('');
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit modal
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editAltEmail, setEditAltEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editRole, setEditRole] = useState<AppRole>('dispatch');
  const [editScopeGroups, setEditScopeGroups] = useState<EditScopeGroup[]>([]);
  const [editQuota, setEditQuota] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editMustChange, setEditMustChange] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Action modals
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StaffMember | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  // One-time credential / token modals
  const [onceCredentials, setOnceCredentials] = useState<TemporaryCredential[] | null>(null);
  const [onceTitle, setOnceTitle] = useState('');
  const [onceFailed, setOnceFailed] = useState<Array<{ email: string; reason: string }>>([]);
  const [onceRecoveryToken, setOnceRecoveryToken] = useState<RecoveryTokenOnce | null>(null);
  const [onceTokenTitle, setOnceTokenTitle] = useState('');

  // Row busy state
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Leader scope modal
  const [scopeLeader, setScopeLeader] = useState<StaffMember | null>(null);
  const [scopeDraft, setScopeDraft] = useState<ScopeDraftRow[]>([]);
  const [newScopeContractor, setNewScopeContractor] = useState('');
  const [newScopeArea, setNewScopeArea] = useState('');
  const [scopeConflicts, setScopeConflicts] = useState<ScopeConflict[] | null>(null);
  const [scopeSaving, setScopeSaving] = useState(false);
  const [scopeError, setScopeError] = useState<string | null>(null);

  const getToken = useCallback(async (): Promise<string | null> => {
    const supabase = getSupabaseClient();
    if (!supabase) return null;
    const { data } = await supabase.auth.getSession();
    return data.session?.access_token ?? null;
  }, []);

  const loadData = useCallback(async () => {
    if (!isConfigured || isPreviewMode) return;
    setLoading(true);
    setError(null);

    try {
      const token = await getToken();
      if (!token) {
        setError('Sesi autentikasi tidak tersedia. Silakan masuk ulang.');
        setLoading(false);
        return;
      }

      const res = await fetch('/api/admin-users', {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });

      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        users?: StaffMember[];
        contractors?: ContractorRecord[];
        leaderScopes?: LeaderScopeRecord[];
        areas?: string[];
        currentUserId?: string;
      };

      if (!res.ok) {
        setError(payload.error || 'Gagal memuat daftar staff.');
        setLoading(false);
        return;
      }

      setStaff(payload.users ?? []);
      setContractors(payload.contractors ?? []);
      setAllScopes(payload.leaderScopes ?? []);
      setAreaOptions(payload.areas ?? []);
      setCurrentUserId(payload.currentUserId ?? user?.id ?? null);
      setSelectedIds(new Set());
    } catch {
      setError('Gagal terhubung ke endpoint /api/admin-users.');
    } finally {
      setLoading(false);
    }
  }, [getToken, isConfigured, isPreviewMode, user?.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Auto-suggest username dari nama saat create modal terbuka
  useEffect(() => {
    if (!createOpen || createUsernameTouched) return;
    const generated = slugifyUsername(createName);
    setCreateUsername(generated);
    setCreateUsernameStatus({ checking: false, available: null, message: null });
  }, [createName, createOpen, createUsernameTouched]);

  const checkCreateUsername = useCallback(async () => {
    const normalized = normalizeUsername(createUsername);
    if (!normalized) {
      setCreateUsernameStatus({ checking: false, available: null, message: null });
      return;
    }
    if (!USERNAME_RE.test(normalized)) {
      setCreateUsernameStatus({
        checking: false,
        available: false,
        message: 'Minimal 3 karakter (huruf kecil, angka, titik, strip, atau garis bawah).',
      });
      return;
    }
    setCreateUsernameStatus({ checking: true, available: null, message: 'Memeriksa...' });
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'check_username',
          username: normalized,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        available?: boolean;
        suggestion?: string;
        error?: string;
      };
      if (data.available) {
        setCreateUsernameStatus({
          checking: false,
          available: true,
          message: 'Username tersedia.',
        });
      } else {
        setCreateUsernameStatus({
          checking: false,
          available: false,
          message:
            data.error ||
            (data.suggestion
              ? `Sudah dipakai. Saran: ${data.suggestion}`
              : 'Username sudah digunakan.'),
          suggestion: data.suggestion,
        });
      }
    } catch {
      setCreateUsernameStatus({ checking: false, available: null, message: null });
    }
  }, [createUsername, getToken]);

  const selfId = currentUserId ?? user?.id ?? null;

  // Tampilkan staff (superadmin, dispatch, leader) secara default pada tab staff, namun filter juga mendukung installer bila ingin melihat/kelola
  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((member) => {
      if (roleFilter === 'STAFF_ONLY' && member.role === 'installer') return false;
      if (roleFilter !== 'ALL' && roleFilter !== 'STAFF_ONLY' && member.role !== roleFilter) {
        return false;
      }
      if (statusFilter === 'ACTIVE' && !member.active) return false;
      if (statusFilter === 'INACTIVE' && member.active) return false;
      if (q) {
        const hay =
          `${member.fullName ?? ''} ${member.username ?? ''} ${member.email} ${member.altEmail ?? ''} ${member.phone ?? ''} ${member.contractorName ?? ''} ${member.area ?? ''} ${member.role}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [roleFilter, search, staff, statusFilter]);

  const selectableFilteredIds = useMemo(
    () => filteredStaff.filter((m) => m.id !== selfId).map((m) => m.id),
    [filteredStaff, selfId],
  );

  const allVisibleSelected =
    selectableFilteredIds.length > 0 &&
    selectableFilteredIds.every((id) => selectedIds.has(id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const next = new Set(selectedIds);
      for (const id of selectableFilteredIds) next.delete(id);
      setSelectedIds(next);
    } else {
      const next = new Set(selectedIds);
      for (const id of selectableFilteredIds) next.add(id);
      setSelectedIds(next);
    }
  };

  const toggleSelectOne = (id: string) => {
    if (id === selfId) return;
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const resetCreateForm = () => {
    setCreateName('');
    setCreateUsername('');
    setCreateUsernameTouched(false);
    setCreateUsernameStatus({ checking: false, available: null, message: null });
    setCreateEmail('');
    setCreateAltEmail('');
    setCreatePhone('');
    setCreateRole('dispatch');
    setCreateContractorId('');
    setCreateAreas([]);
    setCreateQuota('');
    setCreateActive(true);
    setCreateMustChange(true);
    setCreatePassword('');
    setCreateConfirmPassword('');
    setCreateError(null);
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const normalizedUsername = normalizeUsername(createUsername || slugifyUsername(createName));
    if (!createName.trim()) {
      setCreateError('Nama lengkap wajib diisi.');
      return;
    }
    if (!USERNAME_RE.test(normalizedUsername)) {
      setCreateError('Username wajib 3-50 karakter (huruf kecil, angka, titik, strip, garis bawah).');
      return;
    }
    if (createRole === 'leader') {
      if (!createContractorId) {
        setCreateError('Kontraktor wajib dipilih untuk peran leader.');
        return;
      }
      if (createAreas.length === 0) {
        setCreateError('Pilih minimal satu area untuk peran leader.');
        return;
      }
    }
    const pwErr = validatePasswordPair(createPassword, createConfirmPassword);
    if (pwErr) {
      setCreateError(pwErr);
      return;
    }

    const areas = createRole === 'leader' ? createAreas.map((s) => s.trim()).filter(Boolean) : [];

    setCreateSaving(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'create_staff',
          fullName: createName.trim(),
          username: normalizedUsername,
          email: createEmail.trim(),
          altEmail: createAltEmail.trim(),
          phone: createPhone.trim(),
          role: createRole,
          contractorId: createRole === 'leader' ? createContractorId || null : null,
          area: areas[0] || '',
          areas,
          quota: createQuota === '' ? null : Number(createQuota),
          active: createActive,
          mustChangePassword: createMustChange,
          password: createPassword,
          confirmPassword: createConfirmPassword,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        user?: { email?: string; username?: string };
      };
      if (!res.ok) {
        setCreateError(payload.error || 'Gagal membuat akun staff.');
        return;
      }

      setCreateOpen(false);
      resetCreateForm();
      setNotice(
        `Akun staff ${payload.user?.username || normalizedUsername} (${payload.user?.email || ''}) berhasil dibuat dengan status ${createActive ? 'Aktif' : 'Nonaktif'}.`,
      );
      await loadData();
    } catch {
      setCreateError('Tidak dapat terhubung ke server.');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditModal = (member: StaffMember) => {
    setEditingMember(member);
    setEditName(member.fullName ?? '');
    setEditUsername(member.username ?? '');
    setEditEmail(member.email ?? '');
    setEditAltEmail(member.altEmail ?? '');
    setEditPhone(member.phone ?? '');
    setEditRole(member.role);

    const grouped = new Map<string, string[]>();
    for (const scope of member.leaderScopes ?? []) {
      const existing = grouped.get(scope.contractorId) ?? [];
      if (!existing.some((a) => a.toLowerCase() === scope.area.trim().toLowerCase())) {
        existing.push(scope.area.trim());
      }
      grouped.set(scope.contractorId, existing);
    }
    if (grouped.size > 0) {
      setEditScopeGroups(
        Array.from(grouped.entries()).map(([contractorId, areas], idx) => ({
          key: `scope-${idx}-${contractorId}`,
          contractorId,
          areas,
        })),
      );
    } else if (member.contractorId || member.area) {
      const fallbackAreas = (member.area ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      setEditScopeGroups([
        {
          key: `scope-0-${member.contractorId || 'new'}`,
          contractorId: member.contractorId ?? '',
          areas: fallbackAreas,
        },
      ]);
    } else {
      setEditScopeGroups([
        {
          key: `scope-${Date.now()}`,
          contractorId: '',
          areas: [],
        },
      ]);
    }

    setEditQuota(member.quota !== null ? String(member.quota) : '');
    setEditActive(member.active);
    setEditMustChange(member.mustChangePassword);
    setEditError(null);
  };

  const addEditScopeGroup = () => {
    setEditScopeGroups((prev) => [
      ...prev,
      {
        key: `scope-${Date.now()}-${prev.length}`,
        contractorId: '',
        areas: [],
      },
    ]);
  };

  const updateEditScopeGroup = (key: string, patch: Partial<Pick<EditScopeGroup, 'contractorId' | 'areas'>>) => {
    setEditScopeGroups((prev) =>
      prev.map((group) => (group.key === key ? { ...group, ...patch } : group)),
    );
  };

  const removeEditScopeGroup = (key: string) => {
    setEditScopeGroups((prev) => prev.filter((group) => group.key !== key));
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setEditError(null);

    const normalizedUsername = normalizeUsername(editUsername);
    if (editUsername.trim() && !USERNAME_RE.test(normalizedUsername)) {
      setEditError('Username wajib 3-50 karakter (huruf kecil, angka, titik, strip, garis bawah).');
      return;
    }

    const requestBody: Record<string, unknown> = {
      action: 'update_user',
      userId: editingMember.id,
      fullName: editName.trim(),
      username: normalizedUsername,
      email: editEmail.trim(),
      altEmail: editAltEmail.trim(),
      phone: editPhone.trim(),
      role: editRole,
      quota: editQuota === '' ? null : Number(editQuota),
      active: editActive,
      mustChangePassword: editMustChange,
    };

    if (editRole === 'leader') {
      const flattened: Array<{ contractorId: string; area: string }> = [];
      const seen = new Set<string>();
      for (const group of editScopeGroups) {
        if (!group.contractorId) {
          setEditError('Pilih kontraktor untuk setiap cakupan leader.');
          return;
        }
        if (group.areas.length === 0) {
          setEditError('Pilih minimal satu area untuk setiap kontraktor leader.');
          return;
        }
        for (const area of group.areas) {
          const clean = area.trim();
          if (!clean) continue;
          const k = `${group.contractorId}::${clean.toLowerCase()}`;
          if (seen.has(k)) continue;
          seen.add(k);
          flattened.push({ contractorId: group.contractorId, area: clean });
        }
      }
      if (flattened.length === 0) {
        setEditError('Minimal satu kombinasi kontraktor dan area wajib dipilih untuk peran leader.');
        return;
      }
      requestBody.leaderScopes = flattened;
    } else if (editingMember.role !== 'installer') {
      requestBody.contractorId = null;
      requestBody.area = '';
    }

    setEditSaving(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify(requestBody),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(payload.error || 'Gagal memperbarui data akun.');
        return;
      }

      setEditingMember(null);
      setNotice('Perubahan data akun tersimpan.');
      await loadData();
    } catch {
      setEditError('Tidak dapat terhubung ke server.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleActive = async (member: StaffMember) => {
    if (member.id === selfId && member.active) return;
    setBusyUserId(member.id);
    setError(null);
    setNotice(null);

    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'set_active',
          userId: member.id,
          active: !member.active,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(payload.error || 'Gagal mengubah status aktif.');
        return;
      }
      setNotice(
        `Akun ${member.fullName || member.username || member.email} berhasil ${!member.active ? 'diaktifkan' : 'dinonaktifkan & sesinya diakhiri'}.`,
      );
      await loadData();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleEndSessions = async (member: StaffMember) => {
    setBusyUserId(member.id);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'end_sessions',
          userId: member.id,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(payload.error || 'Gagal mengakhiri sesi.');
        return;
      }
      setNotice(`Semua sesi aktif untuk ${member.fullName || member.username || member.email} telah diakhiri.`);
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetGenerated = async () => {
    if (!resetTarget) return;
    setResetBusy(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'reset_password',
          userId: resetTarget.id,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        credential?: TemporaryCredential;
      };
      if (!res.ok) {
        setError(payload.error || 'Gagal mereset kata sandi.');
        return;
      }
      setResetTarget(null);
      if (payload.credential) {
        setOnceTitle('Kata Sandi Sementara — Reset Satuan');
        setOnceCredentials([payload.credential]);
        setOnceFailed([]);
      }
      await loadData();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleResetManual = async (password: string, confirmPassword: string): Promise<string | null> => {
    if (!resetTarget) return 'Akun tidak dipilih.';
    setResetBusy(true);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'reset_password',
          userId: resetTarget.id,
          newPassword: password,
          confirmPassword,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        return payload.error || 'Gagal memperbarui kata sandi.';
      }
      setNotice(`Kata sandi untuk ${resetTarget.fullName || resetTarget.email} berhasil direset.`);
      setResetTarget(null);
      await loadData();
      return null;
    } catch {
      return 'Gagal terhubung ke server.';
    } finally {
      setResetBusy(false);
    }
  };

  const handleResetToken = async () => {
    if (!resetTarget) return;
    setResetBusy(true);
    setError(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'generate_reset_token',
          userId: resetTarget.id,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        recoveryToken?: RecoveryTokenOnce;
      };
      if (!res.ok || !payload.recoveryToken) {
        setError(payload.error || 'Gagal membuat token reset sekali pakai.');
        return;
      }
      setResetTarget(null);
      setOnceTokenTitle('Token Reset Sekali Pakai');
      setOnceRecoveryToken(payload.recoveryToken);
      await loadData();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setError(null);
    setNotice(null);
    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'delete_user',
          userId: deleteTarget.id,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setError(payload.error || 'Gagal memproses penghapusan akun.');
        return;
      }
      setDeleteTarget(null);
      setNotice(payload.message || 'Proses akun selesai.');
      await loadData();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleBulkReset = async () => {
    if (!isSuperadmin) return;
    const ids = Array.from(selectedIds).filter((id) => id !== selfId);
    if (ids.length === 0) return;

    setBulkSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'bulk_reset_passwords',
          userIds: ids,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        credentials?: TemporaryCredential[];
        failed?: Array<{ email: string; reason: string }>;
      };
      if (!res.ok) {
        setError(payload.error || 'Reset password massal gagal.');
        setBulkConfirmOpen(false);
        return;
      }
      setBulkConfirmOpen(false);
      setOnceTitle('Reset Password Massal — Unduh Sekali');
      setOnceCredentials(payload.credentials ?? []);
      setOnceFailed(payload.failed ?? []);
      setSelectedIds(new Set());
      await loadData();
    } catch {
      setError('Gagal terhubung ke server.');
      setBulkConfirmOpen(false);
    } finally {
      setBulkSubmitting(false);
    }
  };

  const openScopeModal = (member: StaffMember) => {
    setScopeLeader(member);
    setScopeDraft(
      member.leaderScopes.map((s) => ({
        key: `${s.contractorId}::${s.area}`,
        contractorId: s.contractorId,
        area: s.area,
      })),
    );
    setNewScopeContractor(contractors[0]?.id ?? '');
    setNewScopeArea('');
    setScopeConflicts(null);
    setScopeError(null);
  };

  const addScopeDraftRow = () => {
    const area = newScopeArea.trim();
    if (!newScopeContractor || !area) {
      setScopeError('Pilih kontraktor dan isi nama area.');
      return;
    }
    const key = `${newScopeContractor}::${area.toLowerCase()}`;
    if (scopeDraft.some((r) => `${r.contractorId}::${r.area.toLowerCase()}` === key)) {
      setScopeError('Kombinasi kontraktor dan area tersebut sudah ada di daftar.');
      return;
    }
    setScopeError(null);
    setScopeConflicts(null);
    setScopeDraft((prev) => [...prev, { key, contractorId: newScopeContractor, area }]);
    setNewScopeArea('');
  };

  const removeScopeDraftRow = (key: string) => {
    setScopeConflicts(null);
    setScopeDraft((prev) => prev.filter((r) => r.key !== key));
  };

  const saveScopes = async (allowReassign: boolean) => {
    if (!scopeLeader) return;
    setScopeSaving(true);
    setScopeError(null);

    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'save_leader_scopes',
          leaderId: scopeLeader.id,
          scopes: scopeDraft.map((s) => ({
            contractorId: s.contractorId,
            area: s.area,
          })),
          allowReassign,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        conflicts?: ScopeConflict[];
      };

      if (res.status === 409 && payload.conflicts) {
        setScopeConflicts(payload.conflicts);
        setScopeError(payload.error || 'Ada konflik kepemilikan leader_scopes.');
        return;
      }

      if (!res.ok) {
        setScopeError(payload.error || 'Gagal menyimpan leader_scopes.');
        return;
      }

      setScopeLeader(null);
      setScopeConflicts(null);
      setNotice('Cakupan leader_scopes berhasil disimpan.');
      await loadData();
    } catch {
      setScopeError('Gagal terhubung ke server.');
    } finally {
      setScopeSaving(false);
    }
  };

  const contractorNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contractors) map.set(c.id, c.name);
    return map;
  }, [contractors]);

  const leaderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of staff) map.set(m.id, m.fullName || m.username || m.email);
    return map;
  }, [staff]);

  const staffOnlyCount = useMemo(
    () => staff.filter((m) => m.role !== 'installer').length,
    [staff],
  );

  const previewDefaultEmail = buildDefaultEmail(
    createUsername || slugifyUsername(createName),
    'staff',
  );

  if (!isConfigured || isPreviewMode) {
    return (
      <div className="tactile-card rounded-[14px] p-5 text-[13px] text-ink-secondary">
        <h2 className="font-display text-[16px] font-semibold text-ink">
          Kelola Staff & Leader Scopes
        </h2>
        <p className="mt-1.5">
          Fitur ini memerlukan koneksi Supabase aktif dan kunci server{' '}
          <span className="font-code">SUPABASE_SERVICE_ROLE_KEY</span> pada endpoint{' '}
          <span className="font-code">/api/admin-users</span>. Tidak ada data dummy yang
          ditampilkan.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-secondary border border-border rounded-[10px]">
          <button
            type="button"
            onClick={() => setActiveTab('staff')}
            className={`h-8 px-3 rounded-[8px] text-[13px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'staff'
                ? 'bg-surface text-primary border border-border'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Daftar Akun ({staffOnlyCount} staff / {staff.length} total)
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scopes')}
            className={`h-8 px-3 rounded-[8px] text-[13px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'scopes'
                ? 'bg-surface text-primary border border-border'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Leader Scopes ({allScopes.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredStaff.length === 0}
            onClick={() =>
              exportAccountsToExcel(filteredStaff, {
                sheetName: 'Akun Staff',
                filenamePrefix: 'MoraJaws_KelolaStaff',
                includeAltEmail: true,
                includeScopes: true,
              })
            }
            className="h-9 px-3 tactile-control disabled:opacity-50 rounded-[10px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>Muat ulang</span>
          </button>
          <button
            type="button"
            onClick={() => {
              resetCreateForm();
              setCreateOpen(true);
            }}
            className="h-9 px-3.5 bg-primary hover:bg-primary-hover text-white rounded-[10px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" strokeWidth={1.75} />
            <span>Buat Staff</span>
          </button>
        </div>
      </div>

      {/* Info redirect installer */}
      <div className="bg-secondary/70 border border-border rounded-[12px] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[12.5px] text-ink-secondary">
        <span>
          Pendaftaran <strong>staff</strong> hanya untuk peran <span className="font-code">superadmin</span>,{' '}
          <span className="font-code">dispatch</span>, dan <span className="font-code">leader</span>. Akun{' '}
          <strong>installer</strong> hanya dibuat oleh leader di menu <strong>Management Installer</strong>.
        </span>
        {onNavigateInstallers && (
          <button
            type="button"
            onClick={onNavigateInstallers}
            className="text-primary hover:text-primary-hover font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
          >
            <span>Buka Management Installer</span>
            <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
          </button>
        )}
      </div>

      {error && (
        <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3.5 py-2.5 text-[13px]">
          {error}
        </div>
      )}

      {notice && (
        <div className="border border-status-done-border bg-status-done-bg text-status-done rounded-[10px] px-3.5 py-2.5 text-[13px]">
          {notice}
        </div>
      )}

      {activeTab === 'staff' ? (
        <section className="wo-table-shell neu-mobile-seamless overflow-hidden">
          <div className="p-3 border-b-[1.5px] border-[var(--neu-border)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="mj-search-morph mj-search-morph-wrap relative">
                <Search
                  className="mj-search-morph-icon w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama, username, email, WA..."
                  className="h-9 w-64 pl-8 pr-3 text-[13px] bg-surface border border-border rounded-[10px] text-ink placeholder:text-ink-muted"
                />
              </div>

              <select
                aria-label="Filter peran"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px] text-ink"
              >
                <option value="ALL">Semua peran</option>
                <option value="STAFF_ONLY">Hanya Staff (non-installer)</option>
                {ALL_ROLES.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>

              <select
                aria-label="Filter status aktif"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'ACTIVE' | 'INACTIVE')}
                className="h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px] text-ink"
              >
                <option value="ALL">Semua status</option>
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Nonaktif</option>
              </select>
            </div>

            {isSuperadmin && selectedIds.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-ink-secondary tabular-nums">
                  {selectedIds.size} dipilih
                </span>
                <button
                  type="button"
                  onClick={() => setBulkConfirmOpen(true)}
                  className="h-9 px-3 border border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel rounded-[10px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Reset Password Massal</span>
                </button>
              </div>
            )}
          </div>

          <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
            {isSuperadmin && filteredStaff.length > 0 && (
              <div className="px-3.5 py-2.5 rounded-[14px] border-[1.5px] border-[var(--neu-border)] bg-[var(--neu-surface)] flex items-center justify-between gap-2 text-[12px]">
                <label className="inline-flex items-center gap-2 cursor-pointer text-ink-secondary font-medium">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua akun selain diri sendiri"
                    checked={allVisibleSelected}
                    onChange={toggleSelectAll}
                    className="rounded border-border"
                  />
                  <span>Pilih semua ({filteredStaff.filter((m) => m.id !== selfId).length})</span>
                </label>
                {selectedIds.size > 0 && (
                  <span className="font-semibold text-primary tabular-nums">{selectedIds.size} dipilih</span>
                )}
              </div>
            )}
            {loading && staff.length === 0 ? (
              <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
                Memuat daftar akun...
              </div>
            ) : filteredStaff.length === 0 ? (
              <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
                Tidak ada akun yang sesuai filter.
              </div>
            ) : (
              filteredStaff.map((member) => {
                const isSelf = member.id === selfId;
                const busy = busyUserId === member.id;
                const isSelected = selectedIds.has(member.id);
                return (
                  <article
                    key={member.id}
                    data-selected={isSelected ? 'true' : undefined}
                    className={`neu-card space-y-3 ${isSelected ? 'neu-card-selected' : ''}`}
                  >
                    <div className="neu-card-header">
                      <div className="flex items-start gap-2.5 min-w-0">
                        {isSuperadmin && (
                          <input
                            type="checkbox"
                            disabled={isSelf}
                            aria-label={`Pilih ${member.email}`}
                            checked={isSelected}
                            onChange={() => toggleSelectOne(member.id)}
                            className="mt-0.5 rounded border-border disabled:opacity-40 shrink-0"
                          />
                        )}
                        <div className="min-w-0">
                          <div className="text-[13.5px] font-bold text-ink truncate">
                            {member.fullName || '—'}
                            {isSelf && (
                              <span className="ml-1 text-[11px] font-normal text-ink-muted">(Anda)</span>
                            )}
                          </div>
                          <div className="text-[12px] text-ink-secondary truncate">
                            {ROLE_LABELS[member.role]}
                            {member.role === 'leader' ? ` · ${member.leaderScopes.length} scope` : ''}
                          </div>
                        </div>
                      </div>
                      <span className="neu-inset-badge shrink-0">
                        <Badge variant={member.active ? 'neon-success' : 'neon-neutral'} size="compact">
                          {member.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </span>
                    </div>
                    <div className="text-[12px] text-ink-secondary truncate">
                      {member.contractorName || member.contractorId || '—'}
                      {member.role === 'leader' && member.leaderScopes.length > 0
                        ? ` · ${member.leaderScopes.map((s) => s.area).join(', ')}`
                        : member.area
                          ? ` · ${member.area}`
                          : ''}
                    </div>
                    <MobileCardDetails>
                      <MobileDetailRow label="Username" value={<span className="font-code">{member.username || '—'}</span>} />
                      <MobileDetailRow label="Email" value={member.email} />
                      {member.altEmail && <MobileDetailRow label="Email Alt" value={member.altEmail} />}
                      <MobileDetailRow label="Telepon" value={<span className="tabular-nums">{member.phone || '—'}</span>} />
                      <MobileDetailRow
                        label="Flag Sandi"
                        value={member.mustChangePassword ? 'Wajib ganti' : 'Normal'}
                      />
                    </MobileCardDetails>
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => openEditModal(member)}
                        className="min-h-[36px] px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                      >
                        Edit
                      </button>
                      {member.role === 'leader' && (
                        <button
                          type="button"
                          onClick={() => openScopeModal(member)}
                          className="min-h-[36px] px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-primary cursor-pointer"
                        >
                          Scope
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setResetTarget(member)}
                        className="min-h-[36px] px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                      >
                        Reset / Token
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleEndSessions(member)}
                        className="min-h-[36px] px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Sesi</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy || (isSelf && member.active)}
                        onClick={() => void handleToggleActive(member)}
                        className={`min-h-[36px] px-2.5 border rounded-[8px] text-[12px] font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                          member.active
                            ? 'border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel'
                            : 'border-status-done-border bg-surface hover:bg-status-done-bg text-status-done'
                        }`}
                      >
                        {member.active ? 'Nonaktif' : 'Aktif'}
                      </button>
                      {!isSelf && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setDeleteTarget(member)}
                          aria-label={`Hapus ${member.fullName || member.email}`}
                          className="min-h-[36px] w-9 border border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel rounded-[8px] inline-flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
          <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
            <table className="w-full text-left text-[13px] border-collapse">
              <thead className="wo-table-thead text-[12px] text-ink-secondary">
                <tr>
                  <th className="py-2.5 px-3 w-10">
                    {isSuperadmin && (
                      <input
                        type="checkbox"
                        aria-label="Pilih semua akun selain diri sendiri"
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
                        className="rounded border-border"
                      />
                    )}
                  </th>
                  <th className="py-2.5 px-3 font-medium">Nama / Username / Email</th>
                  <th className="py-2.5 px-3 font-medium">Telepon</th>
                  <th className="py-2.5 px-3 font-medium">Peran</th>
                  <th className="py-2.5 px-3 font-medium">Kontraktor / Area</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Flag Sandi</th>
                  <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading && staff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-ink-muted">
                      Memuat daftar akun...
                    </td>
                  </tr>
                ) : filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-ink-muted">
                      Tidak ada akun yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((member) => {
                    const isSelf = member.id === selfId;
                    const busy = busyUserId === member.id;
                    return (
                      <tr key={member.id} className="wo-table-row">
                        <td className="py-2.5 px-3">
                          {isSuperadmin && (
                            <input
                              type="checkbox"
                              disabled={isSelf}
                              aria-label={`Pilih ${member.email}`}
                              checked={selectedIds.has(member.id)}
                              onChange={() => toggleSelectOne(member.id)}
                              className="rounded border-border disabled:opacity-40"
                            />
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-ink">
                            {member.fullName || '—'}
                            {isSelf && (
                              <span className="ml-1.5 text-[11.5px] font-normal text-ink-muted">
                                (Anda)
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-ink-secondary font-code">
                            {member.username || '—'}
                          </div>
                          <div className="text-[12px] text-ink-muted">{member.email}</div>
                          {member.altEmail && (
                            <div className="text-[11.5px] text-ink-muted">
                              Alt: {member.altEmail}
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-ink-secondary tabular-nums whitespace-nowrap">
                          {member.phone || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                          <div className="font-medium text-ink">{ROLE_LABELS[member.role]}</div>
                          {member.role === 'leader' && (
                            <div className="text-[11.5px] text-ink-muted tabular-nums">
                              {member.leaderScopes.length} scope
                            </div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-ink-secondary">
                          <div>{member.contractorName || member.contractorId || '—'}</div>
                          {member.role === 'leader' && member.leaderScopes.length > 0 ? (
                            <div className="text-ink-muted">
                              {member.leaderScopes.map((s) => s.area).join(', ')}
                            </div>
                          ) : member.area ? (
                            <div className="text-ink-muted">{member.area}</div>
                          ) : null}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <Badge
                            variant={member.active ? 'neon-success' : 'neon-neutral'}
                            size="compact"
                          >
                            {member.active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-[12px]">
                          {member.mustChangePassword ? (
                            <Badge variant="neon-pending" size="compact">
                              Wajib ganti
                            </Badge>
                          ) : (
                            <Badge variant="neon-neutral" size="compact">
                              Normal
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(member)}
                              className="h-7 px-2 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                            >
                              Edit
                            </button>
                            {member.role === 'leader' && (
                              <button
                                type="button"
                                onClick={() => openScopeModal(member)}
                                className="h-7 px-2 tactile-control rounded-[8px] text-[12px] font-medium text-primary cursor-pointer"
                              >
                                Scope
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setResetTarget(member)}
                              className="h-7 px-2 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                            >
                              Reset / Token
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleEndSessions(member)}
                              title="Akhiri semua sesi aktif (end_sessions)"
                              className="h-7 px-2 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                            >
                              <LogOut className="w-3 h-3" strokeWidth={1.75} />
                              <span>Sesi</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy || (isSelf && member.active)}
                              onClick={() => void handleToggleActive(member)}
                              className={`h-7 px-2 border rounded-[8px] text-[12px] font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                                member.active
                                  ? 'border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel'
                                  : 'border-status-done-border bg-surface hover:bg-status-done-bg text-status-done'
                              }`}
                            >
                              {member.active ? 'Nonaktif' : 'Aktif'}
                            </button>
                            {!isSelf && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => setDeleteTarget(member)}
                                title="Hapus akun (jika punya riwayat akan dinonaktifkan)"
                                className="h-7 w-7 border border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel rounded-[8px] inline-flex items-center justify-center cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      ) : (
        <section className="wo-table-shell neu-mobile-seamless overflow-hidden">
          <div className="p-4 border-b-[1.5px] border-[var(--neu-border)] flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-[14px] font-semibold text-ink">
                Ringkasan leader_scopes
              </h2>
              <p className="text-[12px] text-ink-muted mt-0.5">
                Primary key (contractor_id, area): satu leader per kontraktor per area.
              </p>
            </div>
          </div>
          <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
            {allScopes.length === 0 ? (
              <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
                Belum ada cakupan leader_scopes yang diatur.
              </div>
            ) : (
              allScopes.map((scope) => {
                const leaderObj = staff.find((s) => s.id === scope.leaderId);
                return (
                  <article key={`${scope.contractorId}-${scope.area}`} className="neu-card flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13.5px] font-bold text-ink truncate">
                        {scope.contractorName || contractorNameById.get(scope.contractorId) || scope.contractorId}
                      </div>
                      <div className="text-[12px] text-ink-secondary truncate">
                        {scope.area} · {leaderNameById.get(scope.leaderId) || scope.leaderId}
                      </div>
                    </div>
                    {leaderObj && (
                      <button
                        type="button"
                        onClick={() => openScopeModal(leaderObj)}
                        className="shrink-0 min-h-[36px] px-3 tactile-control rounded-[8px] text-[12px] font-medium text-primary cursor-pointer"
                      >
                        Atur Scope
                      </button>
                    )}
                  </article>
                );
              })
            )}
          </div>
          <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
            <table className="w-full text-left text-[13px] border-collapse">
              <thead className="wo-table-thead text-[12px] text-ink-secondary">
                <tr>
                  <th className="py-2.5 px-4 font-medium">Kontraktor</th>
                  <th className="py-2.5 px-4 font-medium">Area</th>
                  <th className="py-2.5 px-4 font-medium">Leader</th>
                  <th className="py-2.5 px-4 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {allScopes.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-8 px-4 text-center text-ink-muted">
                      Belum ada cakupan leader_scopes yang diatur.
                    </td>
                  </tr>
                ) : (
                  allScopes.map((scope) => {
                    const leaderObj = staff.find((s) => s.id === scope.leaderId);
                    return (
                      <tr key={`${scope.contractorId}-${scope.area}`} className="wo-table-row">
                        <td className="py-2.5 px-4 text-ink">
                          {scope.contractorName ||
                            contractorNameById.get(scope.contractorId) ||
                            scope.contractorId}
                        </td>
                        <td className="py-2.5 px-4 text-ink-secondary">{scope.area}</td>
                        <td className="py-2.5 px-4 text-ink-secondary">
                          {leaderNameById.get(scope.leaderId) || scope.leaderId}
                        </td>
                        <td className="py-2.5 px-4 text-right">
                          {leaderObj && (
                            <button
                              type="button"
                              onClick={() => openScopeModal(leaderObj)}
                              className="h-7 px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-primary cursor-pointer"
                            >
                              Atur Scope
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Modal: Buat Staff Baru (superadmin only, no installer) */}
      {createOpen && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
          <div className="w-full max-w-[540px] tactile-menu rounded-[18px] p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="font-display text-[15px] font-semibold text-ink">
                  Buat Akun Staff Baru
                </h3>
                <p className="text-[12px] text-ink-muted mt-0.5">
                  Superadmin, Dispatch, atau Leader. Installer dibuat oleh leader di Management Installer.
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="pt-4 space-y-3" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Nama lengkap *
                  </label>
                  <input
                    type="text"
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="Contoh: Budi Santoso"
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Username * (huruf kecil, unik)
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={createUsername}
                      onChange={(e) => {
                        setCreateUsernameTouched(true);
                        setCreateUsername(normalizeUsername(e.target.value));
                        setCreateUsernameStatus({ checking: false, available: null, message: null });
                      }}
                      onBlur={() => void checkCreateUsername()}
                      placeholder="budi.santoso"
                      className="flex-1 min-w-0 h-9 px-3 text-[13px] font-code bg-surface border border-border rounded-[10px]"
                    />
                    <button
                      type="button"
                      onClick={() => void checkCreateUsername()}
                      className="h-9 px-2.5 tactile-control rounded-[10px] text-[12px] text-ink-secondary whitespace-nowrap cursor-pointer"
                    >
                      Cek
                    </button>
                  </div>
                  {createUsernameStatus.message && (
                    <div
                      className={`mt-1 text-[11.5px] ${
                        createUsernameStatus.available === true
                          ? 'text-status-done'
                          : createUsernameStatus.available === false
                            ? 'text-status-cancel'
                            : 'text-ink-muted'
                      }`}
                    >
                      {createUsernameStatus.message}
                      {createUsernameStatus.suggestion && (
                        <button
                          type="button"
                          onClick={() => {
                            setCreateUsername(createUsernameStatus.suggestion!);
                            setCreateUsernameStatus({
                              checking: false,
                              available: true,
                              message: 'Username saran diterapkan.',
                            });
                          }}
                          className="ml-1.5 underline font-medium text-primary cursor-pointer"
                        >
                          Pakai
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Email * (kosong = {previewDefaultEmail || 'username@morajaws.id'})
                  </label>
                  <input
                    type="email"
                    value={createEmail}
                    onChange={(e) => setCreateEmail(e.target.value)}
                    placeholder={previewDefaultEmail || 'username@morajaws.id'}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Email alternatif (opsional)
                  </label>
                  <input
                    type="email"
                    value={createAltEmail}
                    onChange={(e) => setCreateAltEmail(e.target.value)}
                    placeholder="pribadi@email.com"
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary mb-1.5">
                  Peran *
                </label>
                <RoleCardSelector
                  roles={STAFF_CREATE_ROLES}
                  value={createRole}
                  onChange={(nextRole) => {
                    setCreateRole(nextRole);
                    setCreateError(null);
                    if (nextRole !== 'leader') {
                      setCreateContractorId('');
                      setCreateAreas([]);
                    }
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Telepon (opsional)
                  </label>
                  <input
                    type="text"
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    placeholder="08xxxxxxxxxx"
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Status akun *
                  </label>
                  <select
                    value={createActive ? 'active' : 'inactive'}
                    onChange={(e) => setCreateActive(e.target.value === 'active')}
                    className="w-full h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px]"
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                  </select>
                </div>
              </div>

              {createRole === 'leader' && (
                <div className="rounded-[12px] border border-border bg-secondary/40 p-3 space-y-3">
                  <div>
                    <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                      Kontraktor *
                    </label>
                    <SearchableContractorSelect
                      contractors={contractors}
                      value={createContractorId}
                      onChange={setCreateContractorId}
                    />
                  </div>
                  <div>
                    <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                      Area * (multi-pilih, masuk leader_scopes)
                    </label>
                    <SearchableMultiAreaSelect
                      options={areaOptions}
                      selected={createAreas}
                      onChange={setCreateAreas}
                    />
                    <p className="mt-1 text-[11.5px] text-ink-muted">
                      Minimal 1 area. Tiap area menjadi satu baris leader_scopes. Jika ada area yang
                      sudah dipegang leader lain, seluruh penyimpanan ditolak.
                    </p>
                  </div>
                </div>
              )}

              <PasswordPairFields
                idPrefix="create-staff"
                password={createPassword}
                confirmPassword={createConfirmPassword}
                onPasswordChange={setCreatePassword}
                onConfirmPasswordChange={setCreateConfirmPassword}
                passwordLabel="Kata sandi * (min. 8 karakter, tanpa spasi)"
                confirmLabel="Konfirmasi kata sandi *"
              />

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-[12.5px] text-ink-secondary cursor-pointer">
                  <input
                    type="checkbox"
                    checked={createMustChange}
                    onChange={(e) => setCreateMustChange(e.target.checked)}
                    className="rounded border-border"
                  />
                  <span>Wajib ganti password saat login pertama</span>
                </label>
                <div className="flex items-center gap-2">
                  <label className="text-[12px] text-ink-secondary">Kuota:</label>
                  <input
                    type="number"
                    min={0}
                    value={createQuota}
                    onChange={(e) => setCreateQuota(e.target.value)}
                    placeholder="Opsional"
                    className="w-24 h-8 px-2.5 text-[12.5px] bg-surface border border-border rounded-[8px] tabular-nums"
                  />
                </div>
              </div>

              {createError && (
                <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[12.5px]">
                  {createError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={createSaving || !isPasswordPairValid(createPassword, createConfirmPassword)}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
                >
                  {createSaving ? 'Membuat...' : 'Buat Akun Staff'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Akun */}
      {editingMember && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
          <div className="w-full max-w-[520px] tactile-menu rounded-[18px] p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-display text-[15px] font-semibold text-ink">Edit Data Akun</h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setEditingMember(null)}
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="pt-4 space-y-3" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Nama lengkap
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Username
                  </label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(normalizeUsername(e.target.value))}
                    className="w-full h-9 px-3 text-[13px] font-code bg-surface border border-border rounded-[10px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Email utama
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Email alternatif
                  </label>
                  <input
                    type="email"
                    value={editAltEmail}
                    onChange={(e) => setEditAltEmail(e.target.value)}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[12.5px] font-medium text-ink-secondary mb-1.5">
                  Peran
                </label>
                <RoleCardSelector
                  roles={editingMember.role === 'installer' ? ALL_ROLES : STAFF_CREATE_ROLES}
                  value={editRole}
                  disabled={editingMember.id === selfId || editingMember.role === 'installer'}
                  onChange={(nextRole) => {
                    setEditRole(nextRole);
                    setEditError(null);
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Telepon / WA
                  </label>
                  <input
                    type="text"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Status
                  </label>
                  <select
                    value={editActive ? 'active' : 'inactive'}
                    disabled={editingMember.id === selfId}
                    onChange={(e) => setEditActive(e.target.value === 'active')}
                    className="w-full h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px] disabled:bg-hover"
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Kuota harian
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editQuota}
                    onChange={(e) => setEditQuota(e.target.value)}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px] tabular-nums"
                  />
                </div>
              </div>

              {editRole === 'leader' && (
                <div className="rounded-[12px] border border-border bg-secondary/40 p-3 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[12.5px] font-medium text-ink">
                        Cakupan Kontraktor &amp; Area (leader_scopes)
                      </div>
                      <p className="text-[11.5px] text-ink-muted">
                        Hak akses leader mengacu pada daftar ini. Anda dapat menambah kontraktor lain.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={addEditScopeGroup}
                      className="h-7 px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-primary inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Tambah Kontraktor</span>
                    </button>
                  </div>

                  <div className="space-y-3">
                    {editScopeGroups.map((group, idx) => (
                      <div
                        key={group.key}
                        className="rounded-[10px] border border-border bg-surface p-2.5 space-y-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11.5px] font-medium text-ink-secondary">
                            Cakupan #{idx + 1}
                          </span>
                          {editScopeGroups.length > 1 && (
                            <button
                              type="button"
                              aria-label={`Hapus cakupan ${idx + 1}`}
                              onClick={() => removeEditScopeGroup(group.key)}
                              className="text-[11.5px] text-status-cancel hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" strokeWidth={1.75} />
                              <span>Hapus</span>
                            </button>
                          )}
                        </div>
                        <div>
                          <label className="block text-[12px] font-medium text-ink-secondary mb-1">
                            Kontraktor *
                          </label>
                          <SearchableContractorSelect
                            contractors={contractors}
                            value={group.contractorId}
                            onChange={(cid) => updateEditScopeGroup(group.key, { contractorId: cid })}
                          />
                        </div>
                        <div>
                          <label className="block text-[12px] font-medium text-ink-secondary mb-1">
                            Area * (multi-pilih)
                          </label>
                          <SearchableMultiAreaSelect
                            options={areaOptions}
                            selected={group.areas}
                            onChange={(areas) => updateEditScopeGroup(group.key, { areas })}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-[12.5px] text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={editMustChange}
                  onChange={(e) => setEditMustChange(e.target.checked)}
                  className="rounded border-border"
                />
                <span>Wajib ganti password saat login berikutnya (app_metadata)</span>
              </label>

              {editError && (
                <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[12.5px]">
                  {editError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2 border-t border-border">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
                >
                  {editSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Reset Password / Token */}
      {resetTarget && (
        <ResetPasswordModal
          member={resetTarget}
          submitting={resetBusy}
          onClose={() => setResetTarget(null)}
          onSubmitGenerated={handleResetGenerated}
          onSubmitManual={handleResetManual}
          onSubmitToken={handleResetToken}
        />
      )}

      {/* Modal: Hapus / Nonaktifkan Akun */}
      {deleteTarget && (
        <DeleteAccountConfirmModal
          member={deleteTarget}
          submitting={deleteBusy}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {/* Modal: Konfirmasi Reset Massal */}
      {isSuperadmin && bulkConfirmOpen && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
          <div className="w-full max-w-[420px] tactile-menu rounded-[18px] p-5 space-y-4">
            <h3 className="font-display text-[15px] font-semibold text-ink">
              Konfirmasi Reset Password Massal
            </h3>
            <p className="text-[13px] text-ink-secondary leading-5">
              Sistem akan membuat password acak baru (16 karakter, unik per akun) untuk{' '}
              <span className="font-semibold text-ink tabular-nums">
                {Array.from(selectedIds).filter((id) => id !== selfId).length} akun
              </span>
              , mengakhiri sesi aktifnya, dan memicu wajib ganti password pada login berikutnya.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={bulkSubmitting}
                onClick={() => setBulkConfirmOpen(false)}
                className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkSubmitting}
                onClick={() => void handleBulkReset()}
                className="h-9 px-4 bg-status-cancel hover:opacity-90 disabled:opacity-60 text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
              >
                {bulkSubmitting ? 'Memproses...' : 'Ya, Reset Password'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Tampil Sekali Kata Sandi Sementara */}
      {onceCredentials && (
        <OnceCredentialsModal
          title={onceTitle}
          credentials={onceCredentials}
          failed={onceFailed}
          onClose={() => {
            setOnceCredentials(null);
            setOnceFailed([]);
          }}
        />
      )}

      {/* Modal: Tampil Sekali Token Reset */}
      {onceRecoveryToken && (
        <OnceRecoveryTokenModal
          title={onceTokenTitle}
          token={onceRecoveryToken}
          onClose={() => setOnceRecoveryToken(null)}
        />
      )}

      {/* Modal: Atur leader_scopes */}
      {scopeLeader && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
          <div className="w-full max-w-[560px] tactile-menu rounded-[18px] p-5 space-y-4 max-h-[85dvh] flex flex-col">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-border">
              <div>
                <h3 className="font-display text-[15px] font-semibold text-ink">
                  Atur Leader Scopes
                </h3>
                <p className="text-[12px] text-ink-muted mt-0.5">
                  {scopeLeader.fullName || scopeLeader.email} · PK (contractor_id, area)
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setScopeLeader(null)}
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="flex flex-wrap items-end gap-2">
              <div className="flex-1 min-w-[160px]">
                <label className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Kontraktor
                </label>
                <select
                  value={newScopeContractor}
                  onChange={(e) => setNewScopeContractor(e.target.value)}
                  className="w-full h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px]"
                >
                  <option value="">Pilih kontraktor</option>
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex-1 min-w-[160px]">
                <label className="block text-[12px] font-medium text-ink-secondary mb-1">Area</label>
                <input
                  type="text"
                  value={newScopeArea}
                  onChange={(e) => setNewScopeArea(e.target.value)}
                  placeholder="Contoh: Jakarta Selatan"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      addScopeDraftRow();
                    }
                  }}
                  className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                />
              </div>
              <button
                type="button"
                onClick={addScopeDraftRow}
                className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Tambah</span>
              </button>
            </div>

            <div className={`${TABLE_MOBILE_BLOCK} divide-y divide-border border border-border rounded-[12px] overflow-y-auto min-h-[80px]`}>
              {scopeDraft.length === 0 ? (
                <div className="py-6 px-3 text-center text-[13px] text-ink-muted">
                  Belum ada scope dalam daftar ini.
                </div>
              ) : (
                scopeDraft.map((row) => (
                  <div key={row.key} className="p-3 bg-white flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-ink truncate">
                        {contractorNameById.get(row.contractorId) || row.contractorId}
                      </div>
                      <div className="text-[12px] text-ink-secondary truncate">{row.area}</div>
                    </div>
                    <button
                      type="button"
                      aria-label={`Hapus scope ${row.area}`}
                      onClick={() => removeScopeDraftRow(row.key)}
                      className="shrink-0 p-2 text-ink-muted hover:text-status-cancel cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                    </button>
                  </div>
                ))
              )}
            </div>
            <div className={`${TABLE_DESKTOP_BLOCK} neu-modal-table-wrap overflow-y-auto min-h-[120px]`}>
              <table className="w-full text-left text-[13px] border-collapse">
                <thead className="text-ink-secondary">
                  <tr>
                    <th className="py-2 px-3 font-medium">Kontraktor</th>
                    <th className="py-2 px-3 font-medium">Area</th>
                    <th className="py-2 px-3 w-14 text-right font-medium">Hapus</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {scopeDraft.length === 0 ? (
                    <tr>
                      <td colSpan={3} className="py-6 px-3 text-center text-ink-muted">
                        Belum ada scope dalam daftar ini.
                      </td>
                    </tr>
                  ) : (
                    scopeDraft.map((row) => (
                      <tr key={row.key}>
                        <td className="py-2 px-3 text-ink">
                          {contractorNameById.get(row.contractorId) || row.contractorId}
                        </td>
                        <td className="py-2 px-3 text-ink-secondary">{row.area}</td>
                        <td className="py-2 px-3 text-right">
                          <button
                            type="button"
                            aria-label={`Hapus scope ${row.area}`}
                            onClick={() => removeScopeDraftRow(row.key)}
                            className="p-1 text-ink-muted hover:text-status-cancel cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {scopeConflicts && scopeConflicts.length > 0 && (
              <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[10px] p-3 text-[12px] space-y-1.5">
                <div className="font-semibold">
                  Konflik kepemilikan kombinasi (contractor_id, area):
                </div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {scopeConflicts.map((c) => (
                    <li key={`${c.contractorId}-${c.area}`}>
                      {c.contractorName} · {c.area} saat ini dipegang oleh{' '}
                      <span className="font-medium">{c.currentLeaderName}</span>
                    </li>
                  ))}
                </ul>
                <p>Klik &quot;Pindahkan &amp; Simpan&quot; untuk mengalihkan ke leader ini.</p>
              </div>
            )}

            {scopeError && !scopeConflicts && (
              <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[10px] px-3 py-2 text-[12.5px]">
                {scopeError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setScopeLeader(null)}
                className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary cursor-pointer"
              >
                Batal
              </button>
              {scopeConflicts && scopeConflicts.length > 0 ? (
                <button
                  type="button"
                  disabled={scopeSaving}
                  onClick={() => void saveScopes(true)}
                  className="h-9 px-4 bg-status-pending hover:opacity-90 disabled:opacity-60 text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
                >
                  {scopeSaving ? 'Memindahkan...' : 'Pindahkan & Simpan'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={scopeSaving}
                  onClick={() => void saveScopes(false)}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
                >
                  {scopeSaving ? 'Menyimpan...' : 'Simpan Scope'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
