import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import {
  Download,
  LogOut,
  MessageCircle,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Badge } from '../components/ui';
import { KpiLiftBox } from '../components/kpi/KpiLiftBox';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { formatDateTimeWIB, getTodayIsoWIB } from '../lib/date';
import {
  buildInstallerProgressRows,
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchAttendanceByDate,
  fetchInstallersDirectory,
  fetchLeavesOverlapping,
  fetchWorkOrdersForRange,
} from '../lib/leaderOps';
import { buildTaskListWhatsAppMessage, buildWhatsAppUrl } from '../lib/whatsapp';
import {
  USERNAME_RE,
  buildDefaultEmail,
  exportAccountsToExcel,
  isPasswordPairValid,
  normalizeUsername,
  slugifyUsername,
  validatePasswordPair,
} from '../lib/accountUtils';
import { PasswordPairFields } from '../components/AccountFormControls';
import { InstallerDetailPanel } from '../components/InstallerDetailPanel';
import {
  DeleteAccountConfirmModal,
  OnceCredentialsModal,
  OnceRecoveryTokenModal,
  ResetPasswordModal,
} from '../components/AccountActionModals';
import type {
  AttendanceRecord,
  ContractorRecord,
  InstallerDirectoryItem,
  InstallerProgressRow,
  LeaderScopeRecord,
  LeaveRecord,
  RecoveryTokenOnce,
  StaffMember,
  TemporaryCredential,
  WaTemplateItem,
  WorkOrderRow,
} from '../types/app';

export function InstallersPage() {
  const { user, accessToken, isConfigured } = useAuth();
  const isLeader = user?.role === 'leader';

  const [activeTab, setActiveTab] = useState<'accounts' | 'ops'>('accounts');
  const [selectedDate, setSelectedDate] = useState(() => getTodayIsoWIB());
  const [contractorFilter, setContractorFilter] = useState('');
  const [areaFilter, setAreaFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'active' | 'inactive' | 'leave' | 'present' | 'absent'
  >('all');
  const [search, setSearch] = useState('');

  // Account management state (via /api/admin-users?scope=installers)
  const [accounts, setAccounts] = useState<StaffMember[]>([]);
  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [leaderScopes, setLeaderScopes] = useState<LeaderScopeRecord[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accountError, setAccountError] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  // Ops monitoring state
  const [installers, setInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceRecord[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [defaultQuota, setDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [waTemplates, setWaTemplates] = useState<Array<string | WaTemplateItem>>([]);
  const [opsLoading, setOpsLoading] = useState(true);
  const [opsError, setOpsError] = useState<string | null>(null);
  const [detailRow, setDetailRow] = useState<InstallerProgressRow | null>(null);

  // Create Installer Modal (Leader ONLY)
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
  const [createPhone, setCreatePhone] = useState('');
  const [createEmail, setCreateEmail] = useState('');
  const [createScopeKey, setCreateScopeKey] = useState('');
  const [createActive, setCreateActive] = useState(true);
  const [createQuota, setCreateQuota] = useState('');
  const [createMethod, setCreateMethod] = useState<'token' | 'password'>('token');
  const [createPassword, setCreatePassword] = useState('');
  const [createConfirmPassword, setCreateConfirmPassword] = useState('');
  const [createMustChange, setCreateMustChange] = useState(true);
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Installer Modal
  const [editingAccount, setEditingAccount] = useState<StaffMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editContractorId, setEditContractorId] = useState('');
  const [editArea, setEditArea] = useState('');
  const [editScopeKey, setEditScopeKey] = useState('');
  const [editQuota, setEditQuota] = useState('');
  const [editActive, setEditActive] = useState(true);
  const [editMustChange, setEditMustChange] = useState(false);
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Action Modals
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<StaffMember | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [onceCredentials, setOnceCredentials] = useState<TemporaryCredential[] | null>(null);
  const [onceCredTitle, setOnceCredTitle] = useState('');
  const [onceRecoveryToken, setOnceRecoveryToken] = useState<RecoveryTokenOnce | null>(null);
  const [onceTokenTitle, setOnceTokenTitle] = useState('');

  const loadAccounts = useCallback(async () => {
    if (!isConfigured || !accessToken) return;
    setAccountsLoading(true);
    setAccountError(null);
    try {
      const res = await fetch('/api/admin-users?scope=installers', {
        method: 'GET',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        users?: StaffMember[];
        contractors?: ContractorRecord[];
        leaderScopes?: LeaderScopeRecord[];
      };
      if (!res.ok) {
        setAccountError(payload.error || 'Gagal memuat akun installer.');
        setAccountsLoading(false);
        return;
      }
      setAccounts(payload.users ?? []);
      setContractors(payload.contractors ?? []);
      setLeaderScopes(payload.leaderScopes ?? []);
      if (isLeader && payload.leaderScopes && payload.leaderScopes.length > 0) {
        setCreateScopeKey((prev) =>
          prev || `${payload.leaderScopes![0].contractorId}::${payload.leaderScopes![0].area}`,
        );
      }
    } catch {
      setAccountError('Tidak dapat terhubung ke endpoint /api/admin-users.');
    } finally {
      setAccountsLoading(false);
    }
  }, [accessToken, isConfigured, isLeader]);

  const loadOpsData = useCallback(async () => {
    if (!isConfigured) {
      setOpsLoading(false);
      setOpsError('Supabase belum dikonfigurasi.');
      return;
    }

    setOpsLoading(true);
    setOpsError(null);

    const [settingsRes, installersRes, wosRes, attRes, leavesRes] = await Promise.all([
      fetchAppSettings(),
      fetchInstallersDirectory(accessToken, user),
      fetchWorkOrdersForRange({
        dateFrom: selectedDate,
        dateTo: selectedDate,
        limit: 2000,
      }),
      fetchAttendanceByDate(selectedDate),
      fetchLeavesOverlapping(selectedDate, selectedDate),
    ]);

    setDefaultQuota(settingsRes.settings.defaultQuota);
    setWaTemplates(settingsRes.settings.waTemplates);
    setInstallers(installersRes.installers);
    setWorkOrders(wosRes.rows);
    setAttendance(attRes.records);
    setLeaves(leavesRes.leaves);

    const firstError =
      installersRes.error ||
      wosRes.error ||
      attRes.error ||
      leavesRes.error ||
      (wosRes.truncated
        ? 'Sebagian WO tidak termuat karena melebihi batas 2.000 baris per tanggal.'
        : null);
    if (firstError) setOpsError(firstError);
    setOpsLoading(false);
  }, [accessToken, isConfigured, selectedDate, user]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    void loadOpsData();
  }, [loadOpsData]);

  // Auto-generate username from name
  useEffect(() => {
    if (!createOpen || createUsernameTouched) return;
    setCreateUsername(slugifyUsername(createName));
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
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({ action: 'check_username', username: normalized }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        available?: boolean;
        suggestion?: string;
        error?: string;
      };
      if (data.available) {
        setCreateUsernameStatus({ checking: false, available: true, message: 'Username tersedia.' });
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
  }, [accessToken, createUsername]);

  const rows = useMemo(
    () =>
      buildInstallerProgressRows({
        installers,
        workOrders,
        attendance,
        leaves,
        defaultQuota,
        targetDate: selectedDate,
      }),
    [attendance, defaultQuota, installers, leaves, selectedDate, workOrders],
  );

  const contractorOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of accounts) if (a.contractorName) set.add(a.contractorName);
    for (const inst of installers) if (inst.contractorName) set.add(inst.contractorName);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [accounts, installers]);

  const areaOptions = useMemo(() => {
    const set = new Set<string>();
    for (const a of accounts) if (a.area) set.add(a.area);
    for (const s of leaderScopes) if (s.area) set.add(s.area);
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [accounts, leaderScopes]);

  const filteredAccounts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (contractorFilter && acc.contractorName !== contractorFilter) return false;
      if (areaFilter && (acc.area || '').toLowerCase() !== areaFilter.toLowerCase()) return false;
      if (statusFilter === 'active' && !acc.active) return false;
      if (statusFilter === 'inactive' && acc.active) return false;
      if (q) {
        const hay =
          `${acc.fullName ?? ''} ${acc.username ?? ''} ${acc.email} ${acc.phone ?? ''} ${acc.contractorName ?? ''} ${acc.area ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [accounts, areaFilter, contractorFilter, search, statusFilter]);

  const filteredOpsRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      if (contractorFilter && row.installer.contractorName !== contractorFilter) return false;
      if (statusFilter === 'active' && !row.installer.active) return false;
      if (statusFilter === 'inactive' && row.installer.active) return false;
      if (statusFilter === 'leave' && !row.activeLeave) return false;
      if (statusFilter === 'present' && !row.attendance?.inAt) return false;
      if (statusFilter === 'absent' && (row.attendance?.inAt || row.activeLeave)) return false;
      if (q) {
        const hay =
          `${row.installer.fullName ?? ''} ${row.installer.username ?? ''} ${row.installer.email} ${row.installer.contractorName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, rows, search, statusFilter]);

  const kpi = useMemo(() => {
    let active = 0;
    let present = 0;
    let onLeave = 0;
    let fullQuota = 0;
    for (const r of rows) {
      if (r.installer.active) active += 1;
      if (r.attendance?.inAt) present += 1;
      if (r.activeLeave) onLeave += 1;
      if (r.installer.active && r.remainingQuota <= 0) fullQuota += 1;
    }
    return { total: accounts.length || rows.length, active, present, onLeave, fullQuota };
  }, [accounts.length, rows]);

  const resetCreateForm = () => {
    setCreateName('');
    setCreateUsername('');
    setCreateUsernameTouched(false);
    setCreateUsernameStatus({ checking: false, available: null, message: null });
    setCreatePhone('');
    setCreateEmail('');
    setCreateScopeKey(
      leaderScopes[0] ? `${leaderScopes[0].contractorId}::${leaderScopes[0].area}` : '',
    );
    setCreateActive(true);
    setCreateQuota('');
    setCreateMethod('token');
    setCreatePassword('');
    setCreateConfirmPassword('');
    setCreateMustChange(true);
    setCreateError(null);
  };

  const handleCreateInstaller = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    const normalizedUsername = normalizeUsername(createUsername || slugifyUsername(createName));
    if (!createName.trim()) {
      setCreateError('Nama lengkap installer wajib diisi.');
      return;
    }
    if (!USERNAME_RE.test(normalizedUsername)) {
      setCreateError('Username wajib 3-50 karakter (huruf kecil, angka, titik, strip, garis bawah).');
      return;
    }
    if (!createPhone.trim()) {
      setCreateError('Nomor WhatsApp wajib diisi.');
      return;
    }
    const selectedScope = leaderScopes.find(
      (s) => `${s.contractorId}::${s.area}` === createScopeKey,
    );
    if (!selectedScope) {
      setCreateError('Pilih kontraktor dan area dari leader_scopes Anda.');
      return;
    }
    if (createMethod === 'password') {
      const pwErr = validatePasswordPair(createPassword, createConfirmPassword);
      if (pwErr) {
        setCreateError(pwErr);
        return;
      }
    }

    setCreateSaving(true);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({
          action: 'create_installer',
          fullName: createName.trim(),
          username: normalizedUsername,
          phone: createPhone.trim(),
          email: createEmail.trim(),
          contractorId: selectedScope.contractorId,
          area: selectedScope.area,
          active: createActive,
          quota: createQuota === '' ? null : Number(createQuota),
          method: createMethod,
          password: createMethod === 'password' ? createPassword : '',
          confirmPassword: createMethod === 'password' ? createConfirmPassword : '',
          mustChangePassword: createMethod === 'token' ? true : createMustChange,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        user?: { email?: string; username?: string };
        recoveryToken?: RecoveryTokenOnce | null;
      };
      if (!res.ok) {
        setCreateError(payload.error || 'Gagal membuat akun installer.');
        return;
      }

      setCreateOpen(false);
      resetCreateForm();

      if (payload.recoveryToken) {
        setOnceTokenTitle('Akun Installer Dibuat — Token Aktivasi Sekali Pakai');
        setOnceRecoveryToken(payload.recoveryToken);
      }

      setAccountNotice(
        `Akun installer ${payload.user?.username || normalizedUsername} (${payload.user?.email || ''}) berhasil dibuat.`,
      );
      await Promise.all([loadAccounts(), loadOpsData()]);
    } catch {
      setCreateError('Tidak dapat terhubung ke server.');
    } finally {
      setCreateSaving(false);
    }
  };

  const openEditModal = (acc: StaffMember) => {
    setEditingAccount(acc);
    setEditName(acc.fullName ?? '');
    setEditUsername(acc.username ?? '');
    setEditPhone(acc.phone ?? '');
    setEditEmail(acc.email ?? '');
    setEditContractorId(acc.contractorId ?? '');
    setEditArea(acc.area ?? '');
    const matchedScope = leaderScopes.find(
      (s) =>
        s.contractorId === acc.contractorId &&
        s.area.trim().toLowerCase() === (acc.area || '').trim().toLowerCase(),
    );
    setEditScopeKey(matchedScope ? `${matchedScope.contractorId}::${matchedScope.area}` : '');
    setEditQuota(acc.quota !== null ? String(acc.quota) : '');
    setEditActive(acc.active);
    setEditMustChange(acc.mustChangePassword);
    setEditError(null);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingAccount) return;
    setEditError(null);

    const normalizedUsername = normalizeUsername(editUsername);
    if (editUsername.trim() && !USERNAME_RE.test(normalizedUsername)) {
      setEditError('Username wajib 3-50 karakter (huruf kecil, angka, titik, strip, garis bawah).');
      return;
    }
    if (!editPhone.trim()) {
      setEditError('Nomor WhatsApp wajib diisi.');
      return;
    }

    let finalContractorId = editContractorId || null;
    let finalArea = editArea.trim();
    if (isLeader) {
      const selectedScope = leaderScopes.find(
        (s) => `${s.contractorId}::${s.area}` === editScopeKey,
      );
      if (!selectedScope) {
        setEditError('Pilih kontraktor dan area dari leader_scopes Anda.');
        return;
      }
      finalContractorId = selectedScope.contractorId;
      finalArea = selectedScope.area;
    }

    setEditSaving(true);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({
          action: 'update_user',
          userId: editingAccount.id,
          fullName: editName.trim(),
          username: normalizedUsername,
          phone: editPhone.trim(),
          email: editEmail.trim(),
          contractorId: finalContractorId,
          area: finalArea,
          quota: editQuota === '' ? null : Number(editQuota),
          active: editActive,
          mustChangePassword: editMustChange,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(payload.error || 'Gagal memperbarui akun installer.');
        return;
      }

      setEditingAccount(null);
      setAccountNotice('Data akun installer berhasil diperbarui.');
      await Promise.all([loadAccounts(), loadOpsData()]);
    } catch {
      setEditError('Tidak dapat terhubung ke server.');
    } finally {
      setEditSaving(false);
    }
  };

  const handleToggleActive = async (acc: StaffMember) => {
    setBusyUserId(acc.id);
    setAccountError(null);
    setAccountNotice(null);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({
          action: 'set_active',
          userId: acc.id,
          active: !acc.active,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setAccountError(payload.error || 'Gagal mengubah status installer.');
        return;
      }
      setAccountNotice(
        `Installer ${acc.fullName || acc.username || acc.email} berhasil ${!acc.active ? 'diaktifkan' : 'dinonaktifkan & sesinya diakhiri'}.`,
      );
      await Promise.all([loadAccounts(), loadOpsData()]);
    } catch {
      setAccountError('Tidak dapat terhubung ke server.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleEndSessions = async (acc: StaffMember) => {
    setBusyUserId(acc.id);
    setAccountError(null);
    setAccountNotice(null);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({ action: 'end_sessions', userId: acc.id }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setAccountError(payload.error || 'Gagal mengakhiri sesi installer.');
        return;
      }
      setAccountNotice(`Sesi aktif ${acc.fullName || acc.username || acc.email} telah diakhiri.`);
    } catch {
      setAccountError('Tidak dapat terhubung ke server.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResetGenerated = async () => {
    if (!resetTarget) return;
    setResetBusy(true);
    setAccountError(null);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({ action: 'reset_password', userId: resetTarget.id }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        credential?: TemporaryCredential;
      };
      if (!res.ok) {
        setAccountError(payload.error || 'Gagal mereset password installer.');
        return;
      }
      setResetTarget(null);
      if (payload.credential) {
        setOnceCredTitle('Kata Sandi Sementara Installer');
        setOnceCredentials([payload.credential]);
      }
      await loadAccounts();
    } catch {
      setAccountError('Tidak dapat terhubung ke server.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleResetManual = async (
    password: string,
    confirmPassword: string,
  ): Promise<string | null> => {
    if (!resetTarget) return 'Akun tidak dipilih.';
    setResetBusy(true);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({
          action: 'reset_password',
          userId: resetTarget.id,
          newPassword: password,
          confirmPassword,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) return payload.error || 'Gagal menyimpan password baru.';
      setAccountNotice(`Kata sandi installer ${resetTarget.fullName || resetTarget.email} berhasil direset.`);
      setResetTarget(null);
      await loadAccounts();
      return null;
    } catch {
      return 'Tidak dapat terhubung ke server.';
    } finally {
      setResetBusy(false);
    }
  };

  const handleResetToken = async () => {
    if (!resetTarget) return;
    setResetBusy(true);
    setAccountError(null);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({ action: 'generate_reset_token', userId: resetTarget.id }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        recoveryToken?: RecoveryTokenOnce;
      };
      if (!res.ok || !payload.recoveryToken) {
        setAccountError(payload.error || 'Gagal membuat token reset.');
        return;
      }
      setResetTarget(null);
      setOnceTokenTitle('Token Reset Sekali Pakai — Installer');
      setOnceRecoveryToken(payload.recoveryToken);
      await loadAccounts();
    } catch {
      setAccountError('Tidak dapat terhubung ke server.');
    } finally {
      setResetBusy(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleteBusy(true);
    setAccountError(null);
    setAccountNotice(null);
    try {
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken ?? ''}`,
        },
        body: JSON.stringify({ action: 'delete_user', userId: deleteTarget.id }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        message?: string;
      };
      if (!res.ok) {
        setAccountError(payload.error || 'Gagal memproses penghapusan akun.');
        return;
      }
      setDeleteTarget(null);
      setAccountNotice(payload.message || 'Proses akun selesai.');
      await Promise.all([loadAccounts(), loadOpsData()]);
    } catch {
      setAccountError('Tidak dapat terhubung ke server.');
    } finally {
      setDeleteBusy(false);
    }
  };

  const previewDefaultEmail = buildDefaultEmail(
    createUsername || slugifyUsername(createName),
    'installer',
  );

  return (
    <div className="space-y-4">
      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {[
          { label: 'Total Installer', value: kpi.total, tone: 'text-ink' },
          { label: 'Aktif', value: kpi.active, tone: 'text-status-done' },
          { label: 'Hadir Hari Ini', value: kpi.present, tone: 'text-primary' },
          { label: 'Cuti Approved', value: kpi.onLeave, tone: 'text-status-pending' },
          {
            label: 'Kuota Penuh',
            value: kpi.fullQuota,
            tone: kpi.fullQuota > 0 ? 'text-status-cancel' : 'text-ink',
          },
        ].map((item) => (
          <KpiLiftBox key={item.label} tone="surface" className="tactile-card rounded-[14px] px-3.5 py-2.5">
            <div className="text-[12px] text-ink-muted">{item.label}</div>
            <div className={`text-[20px] font-semibold tabular-nums mt-0.5 ${item.tone}`}>
              {item.value}
            </div>
          </KpiLiftBox>
        ))}
      </div>

      {/* Tabs + Primary Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-secondary border border-border rounded-[10px]">
          <button
            type="button"
            onClick={() => setActiveTab('accounts')}
            className={`h-8 px-3 rounded-[8px] text-[13px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'accounts'
                ? 'bg-surface text-primary border border-border'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Akun Installer ({accounts.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ops')}
            className={`h-8 px-3 rounded-[8px] text-[13px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'ops'
                ? 'bg-surface text-primary border border-border'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Absensi &amp; Beban ({rows.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={filteredAccounts.length === 0}
            onClick={() =>
              exportAccountsToExcel(filteredAccounts, {
                sheetName: 'Installer',
                filenamePrefix: 'MoraJaws_Installer',
                includeAltEmail: false,
                includeScopes: false,
              })
            }
            className="h-9 px-3 tactile-control disabled:opacity-50 rounded-[10px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Export Excel</span>
          </button>
          <button
            type="button"
            disabled={accountsLoading || opsLoading}
            onClick={() => {
              void loadAccounts();
              void loadOpsData();
            }}
            className="h-9 px-3 tactile-control rounded-[10px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${accountsLoading || opsLoading ? 'animate-spin' : ''}`}
              strokeWidth={1.75}
            />
            <span>Muat Ulang</span>
          </button>
          {isLeader && (
            <button
              type="button"
              disabled={leaderScopes.length === 0}
              onClick={() => {
                resetCreateForm();
                setCreateOpen(true);
              }}
              className="h-9 px-3.5 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white rounded-[10px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <UserPlus className="w-4 h-4" strokeWidth={1.75} />
              <span>Tambah Installer</span>
            </button>
          )}
        </div>
      </div>

      {/* Role/Scope Info Banner */}
      <div className="bg-secondary/70 border border-border rounded-[12px] px-3.5 py-2.5 text-[12.5px] text-ink-secondary">
        {isLeader ? (
          leaderScopes.length > 0 ? (
            <span>
              Scope Anda:{' '}
              <strong className="text-ink">
                {leaderScopes.map((s) => `${s.contractorName || s.contractorId} (${s.area})`).join(' · ')}
              </strong>
              . Anda hanya dapat membuat dan mengelola installer dalam cakupan ini.
            </span>
          ) : (
            <span className="text-status-pending">
              Anda belum memiliki leader_scopes. Hubungi superadmin agar dapat menambahkan installer.
            </span>
          )
        ) : (
          <span>
            Superadmin dapat <strong>melihat, edit, reset/token, akhiri sesi, nonaktifkan, dan hapus</strong>{' '}
            semua installer, tetapi <strong>tidak membuat akun installer baru</strong> (khusus role leader).
          </span>
        )}
      </div>

      {accountError && (
        <div className="px-3.5 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[10px] text-[13px] text-status-cancel">
          {accountError}
        </div>
      )}
      {accountNotice && (
        <div className="px-3.5 py-2.5 bg-status-done-bg border border-status-done-border rounded-[10px] text-[13px] text-status-done">
          {accountNotice}
        </div>
      )}
      {activeTab === 'ops' && opsError && (
        <div className="px-3.5 py-2.5 bg-status-cancel-bg border border-status-cancel-border rounded-[10px] text-[13px] text-status-cancel">
          {opsError}
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="tactile-card rounded-[14px] p-3 flex flex-wrap items-end gap-2.5">
        {activeTab === 'ops' && (
          <div>
            <label
              htmlFor="inst-date"
              className="block text-[12px] font-medium text-ink-secondary mb-1"
            >
              Tanggal (WIB)
            </label>
            <input
              id="inst-date"
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="h-9 px-2.5 border border-border bg-surface rounded-[10px] text-[13px] tabular-nums text-ink"
            />
          </div>
        )}

        <div>
          <label
            htmlFor="inst-contractor"
            className="block text-[12px] font-medium text-ink-secondary mb-1"
          >
            Kontraktor
          </label>
          <select
            id="inst-contractor"
            value={contractorFilter}
            onChange={(e) => setContractorFilter(e.target.value)}
            className="h-9 min-w-[140px] px-2.5 border border-border bg-surface rounded-[10px] text-[13px] text-ink"
          >
            <option value="">Semua</option>
            {contractorOptions.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {activeTab === 'accounts' && (
          <div>
            <label
              htmlFor="inst-area"
              className="block text-[12px] font-medium text-ink-secondary mb-1"
            >
              Area
            </label>
            <select
              id="inst-area"
              value={areaFilter}
              onChange={(e) => setAreaFilter(e.target.value)}
              className="h-9 min-w-[140px] px-2.5 border border-border bg-surface rounded-[10px] text-[13px] text-ink"
            >
              <option value="">Semua Area</option>
              {areaOptions.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label
            htmlFor="inst-status"
            className="block text-[12px] font-medium text-ink-secondary mb-1"
          >
            Status
          </label>
          <select
            id="inst-status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
            className="h-9 min-w-[140px] px-2.5 border border-border bg-surface rounded-[10px] text-[13px] text-ink"
          >
            <option value="all">Semua</option>
            <option value="active">Aktif</option>
            <option value="inactive">Nonaktif</option>
            {activeTab === 'ops' && (
              <>
                <option value="present">Hadir</option>
                <option value="leave">Sedang Cuti</option>
                <option value="absent">Belum Absen</option>
              </>
            )}
          </select>
        </div>

        <div className="flex-1 min-w-[180px]">
          <label
            htmlFor="inst-search"
            className="block text-[12px] font-medium text-ink-secondary mb-1"
          >
            Cari Installer
          </label>
          <div className="relative">
            <Search
              className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2"
              strokeWidth={1.75}
            />
            <input
              id="inst-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nama, username, WA, email..."
              className="w-full h-9 pl-8 pr-3 border border-border bg-surface rounded-[10px] text-[13px] text-ink"
            />
          </div>
        </div>
      </div>

      {activeTab === 'accounts' ? (
        <div className="wo-table-shell neu-mobile-seamless overflow-hidden">
          <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
            {accountsLoading && accounts.length === 0 ? (
              <div className="neu-card py-10 px-4 text-center text-[13px] text-ink-muted">
                Memuat daftar akun installer...
              </div>
            ) : filteredAccounts.length === 0 ? (
              <div className="neu-card py-10 px-4 text-center text-[13px] text-ink-muted">
                Belum ada installer dalam cakupan atau tidak sesuai filter.
              </div>
            ) : (
              filteredAccounts.map((acc) => {
                const busy = busyUserId === acc.id;
                const waUrl = acc.phone ? buildWhatsAppUrl(acc.phone, '') : '';
                return (
                  <article key={acc.id} className="neu-card space-y-3">
                    <div className="neu-card-header">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-bold text-ink truncate">{acc.fullName || '—'}</div>
                        <div className="text-[12px] text-ink-secondary font-code truncate">{acc.username || '—'}</div>
                      </div>
                      <span className="neu-inset-badge shrink-0">
                        <Badge variant={acc.active ? 'neon-success' : 'neon-neutral'} size="compact">
                          {acc.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </span>
                    </div>
                    <div className="neu-summary-box neu-summary-box-grid-2 text-[12px]">
                      <div className="neu-summary-cell min-w-0">
                        <div className="text-[10.5px] font-medium text-ink-muted truncate">Kontraktor / Area</div>
                        <div className="mt-0.5 font-semibold text-ink truncate">{acc.contractorName || '—'}</div>
                        <div className="text-[11px] text-ink-muted truncate">{acc.area || '—'}</div>
                      </div>
                      <div className="neu-summary-cell min-w-0">
                        <div className="text-[10.5px] font-medium text-ink-muted truncate">Kuota & Sandi</div>
                        <div className="mt-0.5 font-semibold text-ink tabular-nums">Kuota: {acc.quota !== null && acc.quota !== undefined ? acc.quota : '—'}</div>
                        <div className="text-[11px] text-ink-muted truncate">{acc.mustChangePassword ? 'Wajib ganti sandi' : 'Normal'}</div>
                      </div>
                    </div>
                    <MobileCardDetails>
                      <MobileDetailRow label="Email" value={acc.email || '—'} />
                      <MobileDetailRow
                        label="WhatsApp"
                        value={
                          acc.phone ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-status-done hover:underline inline-flex items-center gap-1 tabular-nums"
                            >
                              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>{acc.phone}</span>
                            </a>
                          ) : (
                            '—'
                          )
                        }
                      />
                    </MobileCardDetails>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(acc)}
                        className="min-h-[36px] px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setResetTarget(acc)}
                        className="min-h-[36px] px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                      >
                        Reset / Token
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleEndSessions(acc)}
                        title="Akhiri semua sesi aktif (end_sessions)"
                        className="min-h-[36px] px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                      >
                        <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Sesi</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleActive(acc)}
                        className={`min-h-[36px] px-2.5 border rounded-[8px] text-[12px] font-medium disabled:opacity-40 cursor-pointer ${
                          acc.active
                            ? 'border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel'
                            : 'border-status-done-border bg-surface hover:bg-status-done-bg text-status-done'
                        }`}
                      >
                        {acc.active ? 'Nonaktif' : 'Aktif'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleteTarget(acc)}
                        aria-label={`Hapus ${acc.fullName || acc.username || acc.id}`}
                        className="min-h-[36px] w-9 border border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel rounded-[8px] inline-flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
          <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="wo-table-thead text-[12px] text-ink-secondary">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Nama / Username / Email</th>
                  <th className="py-2.5 px-3 font-medium">WhatsApp</th>
                  <th className="py-2.5 px-3 font-medium">Kontraktor / Area</th>
                  <th className="py-2.5 px-3 font-medium text-right">Kuota</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Flag Sandi</th>
                  <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {accountsLoading && accounts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-ink-muted">
                      Memuat daftar akun installer...
                    </td>
                  </tr>
                ) : filteredAccounts.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-ink-muted">
                      Belum ada installer dalam cakupan atau tidak sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredAccounts.map((acc) => {
                    const busy = busyUserId === acc.id;
                    const waUrl = acc.phone ? buildWhatsAppUrl(acc.phone, '') : '';
                    return (
                      <tr key={acc.id} className="wo-table-row">
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-ink">{acc.fullName || '—'}</div>
                          <div className="text-[12px] text-ink-secondary font-code">
                            {acc.username || '—'}
                          </div>
                          <div className="text-[12px] text-ink-muted">{acc.email || '—'}</div>
                        </td>
                        <td className="py-2.5 px-3 text-[12px] tabular-nums whitespace-nowrap">
                          {acc.phone ? (
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-status-done hover:underline inline-flex items-center gap-1"
                            >
                              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>{acc.phone}</span>
                            </a>
                          ) : (
                            <span className="text-ink-muted">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-ink-secondary">
                          <div className="text-ink">{acc.contractorName || '—'}</div>
                          <div className="text-ink-muted">{acc.area || '—'}</div>
                        </td>
                        <td className="py-2.5 px-3 text-right text-[12px] text-ink-secondary tabular-nums">
                          {acc.quota !== null && acc.quota !== undefined ? acc.quota : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[12px] whitespace-nowrap">
                          <Badge
                            variant={acc.active ? 'neon-success' : 'neon-neutral'}
                            size="compact"
                          >
                            {acc.active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-[12px] whitespace-nowrap">
                          {acc.mustChangePassword ? (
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
                              onClick={() => openEditModal(acc)}
                              className="h-7 px-2 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setResetTarget(acc)}
                              className="h-7 px-2 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                            >
                              Reset / Token
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleEndSessions(acc)}
                              title="Akhiri semua sesi aktif (end_sessions)"
                              className="h-7 px-2 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                            >
                              <LogOut className="w-3 h-3" strokeWidth={1.75} />
                              <span>Sesi</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleToggleActive(acc)}
                              className={`h-7 px-2 border rounded-[8px] text-[12px] font-medium disabled:opacity-40 cursor-pointer ${
                                acc.active
                                  ? 'border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel'
                                  : 'border-status-done-border bg-surface hover:bg-status-done-bg text-status-done'
                              }`}
                            >
                              {acc.active ? 'Nonaktif' : 'Aktif'}
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => setDeleteTarget(acc)}
                              title="Hapus akun (jika punya riwayat akan dinonaktifkan)"
                              className="h-7 w-7 border border-status-cancel-border bg-surface hover:bg-status-cancel-bg text-status-cancel rounded-[8px] inline-flex items-center justify-center cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="wo-table-shell neu-mobile-seamless overflow-hidden">
          <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
            {opsLoading ? (
              <div className="neu-card py-10 px-4 text-center text-[13px] text-ink-muted">
                Memuat daftar installer dan catatan absensi...
              </div>
            ) : filteredOpsRows.length === 0 ? (
              <div className="neu-card py-10 px-4 text-center text-[13px] text-ink-muted">
                Tidak ada installer yang sesuai filter.
              </div>
            ) : (
              filteredOpsRows.map((row) => {
                const full = row.remainingQuota <= 0;
                const low = row.remainingQuota === 1;
                const waMessage = buildTaskListWhatsAppMessage({
                  installer: row.installer,
                  workOrders: row.workOrders,
                  targetDate: selectedDate,
                  templates: waTemplates,
                });
                const waUrl = buildWhatsAppUrl(row.installer.phone, waMessage);
                return (
                  <article
                    key={row.installer.id}
                    onClick={() => setDetailRow(row)}
                    className="neu-card neu-card-interactive space-y-3"
                  >
                    <div className="neu-card-header">
                      <div className="min-w-0">
                        <div className="text-[13.5px] font-bold text-ink truncate">
                          {row.installer.fullName || row.installer.email || row.installer.id}
                        </div>
                        <div className="text-[12px] text-ink-secondary truncate">
                          {row.installer.contractorName || '—'}
                        </div>
                      </div>
                      <span className="neu-inset-badge shrink-0">
                        <Badge variant={row.installer.active ? 'neon-success' : 'neon-neutral'} size="compact">
                          {row.installer.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </span>
                    </div>
                    <div className="neu-summary-box neu-summary-box-grid-3 text-[12px]">
                      <div className="neu-summary-cell">
                        <div className="text-[10.5px] font-medium text-ink-muted truncate">Beban</div>
                        <div className="mt-0.5 font-bold text-ink tabular-nums">{row.loadToday} / {row.effectiveQuota}</div>
                        <div className={`text-[11px] tabular-nums ${full ? 'text-status-cancel' : low ? 'text-status-pending' : 'text-status-done'}`}>
                          Sisa {Math.max(0, row.remainingQuota)}
                        </div>
                      </div>
                      <div className="neu-summary-cell">
                        <div className="text-[10.5px] font-medium text-ink-muted truncate">Selesai</div>
                        <div className="mt-0.5 font-bold text-ink tabular-nums">
                          {row.selesai} / {Math.max(0, row.totalWo - row.batal)}
                        </div>
                        {row.overdue > 0 && (
                          <div className="text-[11px] text-status-cancel font-semibold">{row.overdue} overdue</div>
                        )}
                      </div>
                      <div className="neu-summary-cell min-w-0">
                        <div className="text-[10.5px] font-medium text-ink-muted truncate">Absensi</div>
                        <div className="mt-0.5 text-[11.5px] font-semibold text-ink truncate">
                          {row.activeLeave
                            ? `Cuti (${row.activeLeave.kind})`
                            : row.attendance?.inAt
                              ? row.attendance.outAt
                                ? 'Sudah Pulang'
                                : 'Hadir'
                              : 'Belum Absen'}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-0.5" onClick={(e) => e.stopPropagation()}>
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex-1 min-h-[38px] px-3 border border-status-done-border bg-status-done-bg text-status-done rounded-[8px] text-[12px] font-medium inline-flex items-center justify-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                        <span>Kirim WA</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => setDetailRow(row)}
                        className="flex-1 min-h-[38px] px-3 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                      >
                        Detail
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
          <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
            <table className="w-full text-left border-collapse text-[13px]">
              <thead className="wo-table-thead text-[12px] text-ink-secondary">
                <tr>
                  <th className="py-2.5 px-3 font-medium">Installer</th>
                  <th className="py-2.5 px-3 font-medium">Kontraktor</th>
                  <th className="py-2.5 px-3 font-medium">Status Akun</th>
                  <th className="py-2.5 px-3 font-medium">Absensi / Cuti</th>
                  <th className="py-2.5 px-3 font-medium text-right">Beban / Kuota</th>
                  <th className="py-2.5 px-3 font-medium text-right">Selesai / Total</th>
                  <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {opsLoading ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-ink-muted">
                      Memuat daftar installer dan catatan absensi...
                    </td>
                  </tr>
                ) : filteredOpsRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 px-4 text-center text-ink-muted">
                      Tidak ada installer yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredOpsRows.map((row) => {
                    const full = row.remainingQuota <= 0;
                    const low = row.remainingQuota === 1;
                    const waMessage = buildTaskListWhatsAppMessage({
                      installer: row.installer,
                      workOrders: row.workOrders,
                      targetDate: selectedDate,
                      templates: waTemplates,
                    });
                    const waUrl = buildWhatsAppUrl(row.installer.phone, waMessage);
                    return (
                      <tr
                        key={row.installer.id}
                        onClick={() => setDetailRow(row)}
                        className="wo-table-row cursor-pointer"
                      >
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-ink">
                            {row.installer.fullName || row.installer.email || row.installer.id}
                          </div>
                          <div className="text-[12px] text-ink-muted">
                            {row.installer.username ? `${row.installer.username} · ` : ''}
                            {row.installer.email || '—'}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-ink-secondary whitespace-nowrap">
                          {row.installer.contractorName || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-[12px] whitespace-nowrap">
                          <Badge
                            variant={row.installer.active ? 'neon-success' : 'neon-neutral'}
                            size="compact"
                          >
                            {row.installer.active ? 'Aktif' : 'Nonaktif'}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-[12px]">
                          {row.activeLeave ? (
                            <div className="space-y-0.5">
                              <Badge variant="neon-info" size="compact">
                                Cuti ({row.activeLeave.kind})
                              </Badge>
                              <div className="font-normal text-ink-muted tabular-nums">
                                {row.activeLeave.dateFrom} s.d. {row.activeLeave.dateTo}
                              </div>
                            </div>
                          ) : row.attendance?.inAt ? (
                            <div className="space-y-0.5">
                              <Badge
                                variant={row.attendance.outAt ? 'neon-neutral' : 'neon-success'}
                                dot={!row.attendance.outAt}
                                size="compact"
                              >
                                {row.attendance.outAt ? 'Sudah Pulang' : 'Hadir'}
                              </Badge>
                              <div className="text-ink-muted tabular-nums">
                                In: {formatDateTimeWIB(row.attendance.inAt)}
                              </div>
                            </div>
                          ) : (
                            <Badge variant="neon-pending" size="compact">
                              Belum Absen
                            </Badge>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-[12px]">
                          <div className="font-medium text-ink">
                            {row.loadToday} / {row.effectiveQuota}
                          </div>
                          <div
                            className={
                              full
                                ? 'text-status-cancel'
                                : low
                                  ? 'text-status-pending'
                                  : 'text-status-done'
                            }
                          >
                            Sisa {Math.max(0, row.remainingQuota)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap text-[12px] text-ink-secondary">
                          {row.selesai} / {Math.max(0, row.totalWo - row.batal)}
                          {row.overdue > 0 && (
                            <div className="mt-1">
                              <Badge variant="neon-danger" size="compact">
                                {row.overdue} overdue
                              </Badge>
                            </div>
                          )}
                        </td>
                        <td
                          className="py-2.5 px-3 text-right whitespace-nowrap"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <div className="inline-flex items-center gap-1.5">
                            <a
                              href={waUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="h-7 px-2.5 border border-status-done-border bg-status-done-bg text-status-done rounded-[8px] text-[12px] font-medium inline-flex items-center gap-1"
                              title="Kirim daftar tugas via WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>WA</span>
                            </a>
                            <button
                              type="button"
                              onClick={() => setDetailRow(row)}
                              className="h-7 px-2.5 tactile-control rounded-[8px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                            >
                              Detail
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal: Buat Installer Baru (Leader ONLY) */}
      {isLeader && createOpen && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
          <div className="w-full max-w-[540px] tactile-menu rounded-[18px] p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <div>
                <h3 className="font-display text-[15px] font-semibold text-ink">
                  Tambah Installer Baru
                </h3>
                <p className="text-[12px] text-ink-muted mt-0.5">
                  Kontraktor dan area otomatis mengikuti leader_scopes milik Anda.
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

            <form onSubmit={handleCreateInstaller} className="pt-4 space-y-3" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Nama lengkap *
                  </label>
                  <input
                    type="text"
                    value={createName}
                    onChange={(e) => setCreateName(e.target.value)}
                    placeholder="Contoh: Andi Pratama"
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
                      placeholder="andi.pratama"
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
                    WhatsApp *
                  </label>
                  <input
                    type="text"
                    value={createPhone}
                    onChange={(e) => setCreatePhone(e.target.value)}
                    placeholder="628xxxxxxxxxx"
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Email (kosong = {previewDefaultEmail || 'username@installer.morajaws.net'})
                  </label>
                  <input
                    type="email"
                    value={createEmail}
                    onChange={(e) => setCreateEmail(e.target.value)}
                    placeholder={previewDefaultEmail || 'username@installer.morajaws.net'}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Kontraktor &amp; Area (leader_scopes) *
                  </label>
                  <select
                    value={createScopeKey}
                    onChange={(e) => setCreateScopeKey(e.target.value)}
                    className="w-full h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px]"
                  >
                    <option value="">— Pilih scope —</option>
                    {leaderScopes.map((s) => (
                      <option
                        key={`${s.contractorId}::${s.area}`}
                        value={`${s.contractorId}::${s.area}`}
                      >
                        {s.contractorName || s.contractorId} · {s.area}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Status *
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

              {/* Metode Aktivasi */}
              <div className="space-y-2 pt-1">
                <label className="block text-[12.5px] font-medium text-ink-secondary">
                  Metode Aktivasi / Kata Sandi *
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 p-1 bg-secondary rounded-[10px]">
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMethod('token');
                      setCreateError(null);
                    }}
                    className={`h-auto min-h-8 py-1.5 px-2 rounded-[8px] text-[12.5px] font-medium cursor-pointer ${
                      createMethod === 'token'
                        ? 'bg-surface text-primary border border-border'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Token Aktivasi (Direkomendasikan)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCreateMethod('password');
                      setCreateError(null);
                    }}
                    className={`h-auto min-h-8 py-1.5 px-2 rounded-[8px] text-[12.5px] font-medium cursor-pointer ${
                      createMethod === 'password'
                        ? 'bg-surface text-primary border border-border'
                        : 'text-ink-secondary hover:text-ink'
                    }`}
                  >
                    Password Manual + Konfirmasi
                  </button>
                </div>

                {createMethod === 'token' ? (
                  <p className="text-[12px] text-ink-secondary leading-5 pt-1">
                    Direkomendasikan: server membuat tautan &amp; token aktivasi sekali pakai
                    melalui <span className="font-code">generateLink (recovery)</span> yang{' '}
                    <strong className="text-ink">berlaku 24 jam</strong>. Token hanya tampil sekali
                    untuk dikirim ke installer dan digunakan di halaman{' '}
                    <span className="font-code">/atur-password</span>.
                  </p>
                ) : (
                  <div className="pt-1">
                    <PasswordPairFields
                      idPrefix="create-installer"
                      password={createPassword}
                      confirmPassword={createConfirmPassword}
                      onPasswordChange={setCreatePassword}
                      onConfirmPasswordChange={setCreateConfirmPassword}
                      passwordLabel="Kata sandi * (min. 8 karakter, tanpa spasi)"
                      confirmLabel="Konfirmasi kata sandi *"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                {createMethod === 'password' ? (
                  <label className="inline-flex items-center gap-2 text-[12.5px] text-ink-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createMustChange}
                      onChange={(e) => setCreateMustChange(e.target.checked)}
                      className="rounded border-border"
                    />
                    <span>Wajib ganti password saat login pertama</span>
                  </label>
                ) : (
                  <span className="text-[12px] text-ink-muted">
                    Otomatis wajib atur password lewat token aktivasi (berlaku 24 jam).
                  </span>
                )}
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
                  disabled={
                    createSaving ||
                    (createMethod === 'password' &&
                      !isPasswordPairValid(createPassword, createConfirmPassword))
                  }
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac disabled:cursor-not-allowed text-white rounded-[10px] text-[13px] font-medium cursor-pointer"
                >
                  {createSaving ? 'Membuat...' : 'Buat Akun Installer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Edit Installer */}
      {editingAccount && (
        <div className="fixed inset-0 z-modal flex items-center justify-center bg-deep/40 p-4">
          <div className="w-full max-w-[500px] tactile-menu rounded-[18px] p-5 max-h-[90dvh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="font-display text-[15px] font-semibold text-ink">
                Edit Akun Installer
              </h3>
              <button
                type="button"
                aria-label="Tutup"
                onClick={() => setEditingAccount(null)}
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
                    WhatsApp *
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
                    Email
                  </label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                  />
                </div>
              </div>

              {isLeader ? (
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Kontraktor &amp; Area (leader_scopes) *
                  </label>
                  <select
                    value={editScopeKey}
                    onChange={(e) => setEditScopeKey(e.target.value)}
                    className="w-full h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px]"
                  >
                    <option value="">— Pilih scope —</option>
                    {leaderScopes.map((s) => (
                      <option
                        key={`${s.contractorId}::${s.area}`}
                        value={`${s.contractorId}::${s.area}`}
                      >
                        {s.contractorName || s.contractorId} · {s.area}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                      Kontraktor
                    </label>
                    <select
                      value={editContractorId}
                      onChange={(e) => setEditContractorId(e.target.value)}
                      className="w-full h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px]"
                    >
                      <option value="">— Tanpa kontraktor —</option>
                      {contractors.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                      Area
                    </label>
                    <input
                      type="text"
                      value={editArea}
                      onChange={(e) => setEditArea(e.target.value)}
                      className="w-full h-9 px-3 text-[13px] bg-surface border border-border rounded-[10px]"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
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
                <div>
                  <label className="block text-[12.5px] font-medium text-ink-secondary mb-1">
                    Status
                  </label>
                  <select
                    value={editActive ? 'active' : 'inactive'}
                    onChange={(e) => setEditActive(e.target.value === 'active')}
                    className="w-full h-9 px-2.5 text-[13px] bg-surface border border-border rounded-[10px]"
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                  </select>
                </div>
              </div>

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
                  onClick={() => setEditingAccount(null)}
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

      {deleteTarget && (
        <DeleteAccountConfirmModal
          member={deleteTarget}
          submitting={deleteBusy}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleConfirmDelete}
        />
      )}

      {onceCredentials && (
        <OnceCredentialsModal
          title={onceCredTitle}
          credentials={onceCredentials}
          onClose={() => setOnceCredentials(null)}
        />
      )}

      {onceRecoveryToken && (
        <OnceRecoveryTokenModal
          title={onceTokenTitle}
          token={onceRecoveryToken}
          onClose={() => setOnceRecoveryToken(null)}
        />
      )}

      <InstallerDetailPanel
        row={detailRow}
        targetDate={selectedDate}
        waTemplates={waTemplates}
        onClose={() => setDetailRow(null)}
      />
    </div>
  );
}
