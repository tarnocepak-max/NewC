import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Copy,
  Download,
  KeyRound,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS } from '../config/navigation';
import { getSupabaseClient } from '../lib/supabase';
import { downloadCsvFile } from '../lib/csv';
import type {
  AppRole,
  ContractorRecord,
  LeaderScopeRecord,
  StaffMember,
  TemporaryCredential,
} from '../types/app';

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

export function StaffManagementPage() {
  const { user, isConfigured, isPreviewMode } = useAuth();
  const [activeTab, setActiveTab] = useState<'staff' | 'scopes'>('staff');
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [allScopes, setAllScopes] = useState<LeaderScopeRecord[]>([]);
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

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createEmail, setCreateEmail] = useState('');
  const [createName, setCreateName] = useState('');
  const [createRole, setCreateRole] = useState<AppRole>('installer');
  const [createContractorId, setCreateContractorId] = useState('');
  const [createQuota, setCreateQuota] = useState('');
  const [createSaving, setCreateSaving] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit modal
  const [editingMember, setEditingMember] = useState<StaffMember | null>(null);
  const [editName, setEditName] = useState('');
  const [editRole, setEditRole] = useState<AppRole>('installer');
  const [editContractorId, setEditContractorId] = useState('');
  const [editQuota, setEditQuota] = useState('');
  const [editSaving, setEditSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Single credential / bulk credential one-time modal
  const [onceCredentials, setOnceCredentials] = useState<TemporaryCredential[] | null>(null);
  const [onceTitle, setOnceTitle] = useState('');
  const [onceFailed, setOnceFailed] = useState<Array<{ email: string; reason: string }>>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Action busy state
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

  const selfId = currentUserId ?? user?.id ?? null;

  const filteredStaff = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staff.filter((member) => {
      if (roleFilter !== 'ALL' && member.role !== roleFilter) return false;
      if (statusFilter === 'ACTIVE' && !member.active) return false;
      if (statusFilter === 'INACTIVE' && member.active) return false;
      if (q) {
        const hay = `${member.fullName ?? ''} ${member.email} ${member.contractorName ?? ''} ${member.role}`.toLowerCase();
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

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(key);
      window.setTimeout(() => setCopiedId((prev) => (prev === key ? null : prev)), 2000);
    } catch {
      // Abaikan jika clipboard ditolak iframe
    }
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setCreateError(null);

    if (!createEmail.trim() || !createName.trim()) {
      setCreateError('Email dan nama lengkap wajib diisi.');
      return;
    }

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
          action: 'create_user',
          email: createEmail.trim(),
          fullName: createName.trim(),
          role: createRole,
          contractorId: createContractorId || null,
          quota: createQuota === '' ? null : Number(createQuota),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        credential?: TemporaryCredential;
      };
      if (!res.ok) {
        setCreateError(payload.error || 'Gagal membuat akun baru.');
        return;
      }

      setCreateOpen(false);
      setCreateEmail('');
      setCreateName('');
      setCreateRole('installer');
      setCreateContractorId('');
      setCreateQuota('');

      if (payload.credential) {
        setOnceTitle('Akun Baru Dibuat — Kata Sandi Sementara');
        setOnceCredentials([payload.credential]);
        setOnceFailed([]);
      }
      setNotice('Akun staff berhasil dibuat dan diaktifkan.');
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
    setEditRole(member.role);
    setEditContractorId(member.contractorId ?? '');
    setEditQuota(member.quota !== null ? String(member.quota) : '');
    setEditError(null);
  };

  const handleEditSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setEditError(null);
    setEditSaving(true);

    try {
      const token = await getToken();
      const res = await fetch('/api/admin-users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token ?? ''}`,
        },
        body: JSON.stringify({
          action: 'update_user',
          userId: editingMember.id,
          fullName: editName.trim(),
          role: editRole,
          contractorId: editContractorId || null,
          quota: editQuota === '' ? null : Number(editQuota),
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setEditError(payload.error || 'Gagal memperbarui data staff.');
        return;
      }

      setEditingMember(null);
      setNotice('Perubahan data staff tersimpan.');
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
        `Akun ${member.fullName || member.email} berhasil ${!member.active ? 'diaktifkan' : 'dinonaktifkan'}.`,
      );
      await loadData();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleSingleReset = async (member: StaffMember) => {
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
          action: 'reset_password',
          userId: member.id,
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
      if (payload.credential) {
        setOnceTitle('Kata Sandi Sementara — Reset Satuan');
        setOnceCredentials([payload.credential]);
        setOnceFailed([]);
      }
      await loadData();
    } catch {
      setError('Gagal terhubung ke server.');
    } finally {
      setBusyUserId(null);
    }
  };

  const handleBulkReset = async () => {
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

  const handleDownloadCredentialsCsv = () => {
    if (!onceCredentials || onceCredentials.length === 0) return;
    downloadCsvFile(
      ['Nama', 'Email', 'Peran', 'Password Sementara'],
      onceCredentials.map((c) => [
        c.fullName || '',
        c.email,
        ROLE_LABELS[c.role],
        c.temporaryPassword,
      ]),
      'MoraJaws_PasswordSementara',
    );
  };

  const contractorNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of contractors) map.set(c.id, c.name);
    return map;
  }, [contractors]);

  const leaderNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of staff) map.set(m.id, m.fullName || m.email);
    return map;
  }, [staff]);

  if (!isConfigured || isPreviewMode) {
    return (
      <div className="bg-white border border-border rounded-[6px] p-5 text-[13px] text-ink-secondary">
        <h2 className="text-[16px] font-semibold text-ink">Kelola Staff & Leader Scopes</h2>
        <p className="mt-1.5">
          Fitur ini memerlukan koneksi Supabase aktif dan kunci server{' '}
          <span className="font-mono">SUPABASE_SERVICE_ROLE_KEY</span> pada endpoint{' '}
          <span className="font-mono">/api/admin-users</span>. Tidak ada data dummy yang
          ditampilkan.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-border/60 rounded-[6px]">
          <button
            type="button"
            onClick={() => setActiveTab('staff')}
            className={`h-8 px-3 rounded-[4px] text-[13px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'staff'
                ? 'bg-white text-ink'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Daftar Staff ({staff.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('scopes')}
            className={`h-8 px-3 rounded-[4px] text-[13px] font-medium whitespace-nowrap cursor-pointer ${
              activeTab === 'scopes'
                ? 'bg-white text-ink'
                : 'text-ink-secondary hover:text-ink'
            }`}
          >
            Leader Scopes ({allScopes.length})
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadData()}
            className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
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
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="h-9 px-3.5 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <UserPlus className="w-4 h-4" strokeWidth={1.75} />
            <span>Buat Akun</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px]">
          {error}
        </div>
      )}

      {notice && (
        <div className="border border-status-done-border bg-status-done-bg text-status-done rounded-[6px] px-3 py-2 text-[13px]">
          {notice}
        </div>
      )}

      {activeTab === 'staff' ? (
        <section className="bg-white border border-border rounded-[6px]">
          {/* Filter bar */}
          <div className="p-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search
                  className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2"
                  strokeWidth={1.75}
                />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Cari nama, email, kontraktor..."
                  className="h-9 w-64 pl-8 pr-3 text-[13px] bg-white border border-border rounded-[6px] text-ink placeholder:text-ink-muted"
                />
              </div>

              <select
                aria-label="Filter peran"
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink"
              >
                <option value="ALL">Semua peran</option>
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
                className="h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink"
              >
                <option value="ALL">Semua status</option>
                <option value="ACTIVE">Aktif</option>
                <option value="INACTIVE">Menunggu aktivasi / Nonaktif</option>
              </select>
            </div>

            {selectedIds.size > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-[13px] text-ink-secondary tabular-nums">
                  {selectedIds.size} dipilih
                </span>
                <button
                  type="button"
                  onClick={() => setBulkConfirmOpen(true)}
                  className="h-9 px-3 border border-status-cancel bg-white hover:bg-status-cancel-bg text-status-cancel rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Reset Password Massal</span>
                </button>
              </div>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse">
              <thead className="bg-secondary border-b border-border text-ink-secondary">
                <tr>
                  <th className="py-2.5 px-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Pilih semua staff selain diri sendiri"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAll}
                      className="rounded border-border"
                    />
                  </th>
                  <th className="py-2.5 px-3 font-medium">Nama / Email</th>
                  <th className="py-2.5 px-3 font-medium">Peran</th>
                  <th className="py-2.5 px-3 font-medium">Kontraktor</th>
                  <th className="py-2.5 px-3 font-medium text-right">Kuota</th>
                  <th className="py-2.5 px-3 font-medium">Status</th>
                  <th className="py-2.5 px-3 font-medium">Flag Sandi</th>
                  <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {loading && staff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-ink-muted">
                      Memuat daftar staff...
                    </td>
                  </tr>
                ) : filteredStaff.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-8 px-4 text-center text-ink-muted">
                      Tidak ada staff yang sesuai filter.
                    </td>
                  </tr>
                ) : (
                  filteredStaff.map((member) => {
                    const isSelf = member.id === selfId;
                    const busy = busyUserId === member.id;
                    return (
                      <tr key={member.id} className="hover:bg-hover">
                        <td className="py-2.5 px-3">
                          <input
                            type="checkbox"
                            disabled={isSelf}
                            aria-label={`Pilih ${member.email}`}
                            checked={selectedIds.has(member.id)}
                            onChange={() => toggleSelectOne(member.id)}
                            className="rounded border-border disabled:opacity-40"
                          />
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-ink">
                            {member.fullName || '—'}
                            {isSelf && (
                              <span className="ml-1.5 text-[12px] font-normal text-ink-muted">
                                (Anda)
                              </span>
                            )}
                          </div>
                          <div className="text-[12px] text-ink-muted">{member.email}</div>
                        </td>
                        <td className="py-2.5 px-3 text-ink-secondary whitespace-nowrap">
                          {ROLE_LABELS[member.role]}
                          {member.role === 'leader' && member.leaderScopes.length > 0 && (
                            <span className="text-[12px] text-ink-muted tabular-nums">
                              {' '}
                              · {member.leaderScopes.length} scope
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-ink-secondary">
                          {member.contractorName || member.contractorId || '—'}
                        </td>
                        <td className="py-2.5 px-3 text-right text-ink-secondary tabular-nums">
                          {member.quota !== null ? member.quota : '—'}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={`font-medium ${
                              member.active ? 'text-status-done' : 'text-status-pending'
                            }`}
                          >
                            {member.active ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap text-[12px]">
                          {member.mustChangePassword ? (
                            <span className="text-status-pending font-medium">Wajib ganti</span>
                          ) : (
                            <span className="text-ink-muted">Normal</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openEditModal(member)}
                              className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[4px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                            >
                              Ubah
                            </button>
                            {member.role === 'leader' && (
                              <button
                                type="button"
                                onClick={() => openScopeModal(member)}
                                className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[4px] text-[12px] font-medium text-primary cursor-pointer"
                              >
                                Scope
                              </button>
                            )}
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleSingleReset(member)}
                              className="h-7 px-2.5 border border-border bg-white hover:bg-hover disabled:opacity-50 rounded-[4px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                            >
                              Reset Sandi
                            </button>
                            <button
                              type="button"
                              disabled={busy || (isSelf && member.active)}
                              onClick={() => void handleToggleActive(member)}
                              className={`h-7 px-2.5 border rounded-[4px] text-[12px] font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer ${
                                member.active
                                  ? 'border-status-cancel-border bg-white hover:bg-status-cancel-bg text-status-cancel'
                                  : 'border-status-done-border bg-white hover:bg-status-done-bg text-status-done'
                              }`}
                            >
                              {member.active ? 'Nonaktifkan' : 'Aktifkan'}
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
        </section>
      ) : (
        <section className="bg-white border border-border rounded-[6px]">
          <div className="p-4 border-b border-border flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[14px] font-semibold text-ink">
                Ringkasan leader_scopes
              </h2>
              <p className="text-[12px] text-ink-muted mt-0.5">
                Primary key (contractor_id, area): satu leader per kontraktor per area. Satu leader
                boleh memiliki banyak scope.
              </p>
            </div>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse">
              <thead className="bg-secondary border-b border-border text-ink-secondary">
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
                      Belum ada cakupan leader_scopes yang diatur. Buka tab Daftar Staff dan klik
                      tombol Scope pada akun leader.
                    </td>
                  </tr>
                ) : (
                  allScopes.map((scope) => {
                    const leaderObj = staff.find((s) => s.id === scope.leaderId);
                    return (
                      <tr key={`${scope.contractorId}-${scope.area}`} className="hover:bg-hover">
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
                              className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[4px] text-[12px] font-medium text-primary cursor-pointer"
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

      {/* Modal: Buat Akun Baru */}
      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-[460px] bg-white border border-border rounded-[6px] p-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-[15px] font-semibold text-ink">Buat Akun Staff Baru</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleCreateSubmit} className="pt-4 space-y-3" noValidate>
              <div>
                <label className="block text-[13px] font-medium text-ink-secondary mb-1">Email</label>
                <input
                  type="email"
                  value={createEmail}
                  onChange={(e) => setCreateEmail(e.target.value)}
                  placeholder="staff@perusahaan.co.id"
                  className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px]"
                />
              </div>
              <div>
                <label className="block text-[13px] font-medium text-ink-secondary mb-1">
                  Nama lengkap
                </label>
                <input
                  type="text"
                  value={createName}
                  onChange={(e) => setCreateName(e.target.value)}
                  placeholder="Nama lengkap staff"
                  className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-ink-secondary mb-1">Peran</label>
                  <select
                    value={createRole}
                    onChange={(e) => setCreateRole(e.target.value as AppRole)}
                    className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px]"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-ink-secondary mb-1">
                    Kuota harian (opsional)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={createQuota}
                    onChange={(e) => setCreateQuota(e.target.value)}
                    placeholder="Kosongkan bila tidak ada"
                    className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px] tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-ink-secondary mb-1">
                  Kontraktor (opsional)
                </label>
                <select
                  value={createContractorId}
                  onChange={(e) => setCreateContractorId(e.target.value)}
                  className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px]"
                >
                  <option value="">— Tanpa kontraktor —</option>
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <p className="text-[12px] text-ink-muted leading-5">
                Akun baru otomatis aktif (<span className="font-mono">active = true</span>) dengan
                password acak 14 karakter dan wajib ganti password pada login pertama.
              </p>

              {createError && (
                <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px]">
                  {createError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={createSaving}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
                >
                  {createSaving ? 'Membuat...' : 'Buat Akun'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Ubah Staff */}
      {editingMember && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-[460px] bg-white border border-border rounded-[6px] p-5">
            <div className="flex items-center justify-between pb-3 border-b border-border">
              <h3 className="text-[15px] font-semibold text-ink">Ubah Data Staff</h3>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="pt-4 space-y-3" noValidate>
              <div className="text-[12px] text-ink-muted">{editingMember.email}</div>
              <div>
                <label className="block text-[13px] font-medium text-ink-secondary mb-1">
                  Nama lengkap
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[13px] font-medium text-ink-secondary mb-1">Peran</label>
                  <select
                    value={editRole}
                    disabled={editingMember.id === selfId}
                    onChange={(e) => setEditRole(e.target.value as AppRole)}
                    className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] disabled:bg-hover"
                  >
                    {ALL_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_LABELS[r]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[13px] font-medium text-ink-secondary mb-1">
                    Kuota harian
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={editQuota}
                    onChange={(e) => setEditQuota(e.target.value)}
                    placeholder="Kosongkan bila tidak ada"
                    className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px] tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="block text-[13px] font-medium text-ink-secondary mb-1">
                  Kontraktor
                </label>
                <select
                  value={editContractorId}
                  onChange={(e) => setEditContractorId(e.target.value)}
                  className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px]"
                >
                  <option value="">— Tanpa kontraktor —</option>
                  {contractors.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              {editError && (
                <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px]">
                  {editError}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={editSaving}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
                >
                  {editSaving ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Konfirmasi Reset Massal */}
      {bulkConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-[420px] bg-white border border-border rounded-[6px] p-5 space-y-4">
            <h3 className="text-[15px] font-semibold text-ink">
              Konfirmasi Reset Password Massal
            </h3>
            <p className="text-[13px] text-ink-secondary leading-5">
              Sistem akan membuat password acak baru (14 karakter, unik per akun) untuk{' '}
              <span className="font-semibold text-ink tabular-nums">
                {Array.from(selectedIds).filter((id) => id !== selfId).length} akun staff
              </span>{' '}
              dan memicu wajib ganti password pada login berikutnya. Akun Anda sendiri tidak
              disertakan.
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={bulkSubmitting}
                onClick={() => setBulkConfirmOpen(false)}
                className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={bulkSubmitting}
                onClick={() => void handleBulkReset()}
                className="h-9 px-4 bg-status-cancel hover:bg-status-cancel disabled:opacity-60 text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
              >
                {bulkSubmitting ? 'Memproses...' : 'Ya, Reset Password'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Tampil Sekali Kata Sandi Sementara */}
      {onceCredentials && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-[680px] bg-white border border-border rounded-[6px] p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-[15px] font-semibold text-ink">{onceTitle}</h3>
                <p className="mt-1 text-[13px] text-status-pending">
                  Kata sandi ini hanya ditampilkan sekali dan tidak disimpan di database atau log.
                  Salin atau unduh CSV sebelum menutup jendela ini.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setOnceCredentials(null);
                  setOnceFailed([]);
                }}
                className="p-1 text-ink-muted hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="overflow-y-auto border border-border rounded-[6px]">
              <table className="w-full text-left text-[13px] border-collapse">
                <thead className="bg-secondary border-b border-border text-ink-secondary">
                  <tr>
                    <th className="py-2 px-3 font-medium">Email</th>
                    <th className="py-2 px-3 font-medium">Peran</th>
                    <th className="py-2 px-3 font-medium">Password Sementara</th>
                    <th className="py-2 px-3 w-20 text-right font-medium">Salin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {onceCredentials.map((cred) => (
                    <tr key={cred.userId}>
                      <td className="py-2 px-3">
                        <div className="font-medium text-ink">{cred.fullName || '—'}</div>
                        <div className="text-[12px] text-ink-muted">{cred.email}</div>
                      </td>
                      <td className="py-2 px-3 text-ink-secondary whitespace-nowrap">
                        {ROLE_LABELS[cred.role]}
                      </td>
                      <td className="py-2 px-3 font-mono text-[13px] text-ink select-all">
                        {cred.temporaryPassword}
                      </td>
                      <td className="py-2 px-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleCopy(cred.temporaryPassword, cred.userId)}
                          className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[4px] inline-flex items-center gap-1 text-[12px] text-ink-secondary cursor-pointer"
                        >
                          {copiedId === cred.userId ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-status-done" strokeWidth={1.75} />
                              <span>Ok</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                              <span>Salin</span>
                            </>
                          )}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {onceFailed.length > 0 && (
              <div className="border border-status-cancel-border bg-status-cancel-bg rounded-[6px] p-3 text-[12px] text-status-cancel">
                <div className="font-medium mb-1">Sebagian akun gagal direset ({onceFailed.length}):</div>
                <ul className="list-disc pl-4 space-y-0.5">
                  {onceFailed.map((f, idx) => (
                    <li key={`${f.email}-${idx}`}>
                      {f.email || 'Akun'}: {f.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={handleDownloadCredentialsCsv}
                className="h-9 px-3.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" strokeWidth={1.75} />
                <span>Unduh CSV (Sekali)</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setOnceCredentials(null);
                  setOnceFailed([]);
                }}
                className="h-9 px-4 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
              >
                Saya Sudah Menyimpan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Atur leader_scopes */}
      {scopeLeader && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-4">
          <div className="w-full max-w-[560px] bg-white border border-border rounded-[6px] p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-border">
              <div>
                <h3 className="text-[15px] font-semibold text-ink">
                  Atur Leader Scopes
                </h3>
                <p className="text-[12px] text-ink-muted mt-0.5">
                  {scopeLeader.fullName || scopeLeader.email} · PK (contractor_id, area)
                </p>
              </div>
              <button
                type="button"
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
                  className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px]"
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
                  className="w-full h-9 px-3 text-[13px] bg-white border border-border rounded-[6px]"
                />
              </div>
              <button
                type="button"
                onClick={addScopeDraftRow}
                className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" strokeWidth={1.75} />
                <span>Tambah</span>
              </button>
            </div>

            <div className="overflow-y-auto border border-border rounded-[6px] min-h-[120px]">
              <table className="w-full text-left text-[13px] border-collapse">
                <thead className="bg-secondary border-b border-border text-ink-secondary">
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
              <div className="border border-status-pending-border bg-status-pending-bg text-status-pending rounded-[6px] p-3 text-[12px] space-y-1.5">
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
                <p>Klik &quot;Pindahkan & Simpan&quot; untuk mengalihkan kepemilikan ke leader ini.</p>
              </div>
            )}

            {scopeError && !scopeConflicts && (
              <div className="border border-status-cancel-border bg-status-cancel-bg text-status-cancel rounded-[6px] px-3 py-2 text-[13px]">
                {scopeError}
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setScopeLeader(null)}
                className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary cursor-pointer"
              >
                Batal
              </button>
              {scopeConflicts && scopeConflicts.length > 0 ? (
                <button
                  type="button"
                  disabled={scopeSaving}
                  onClick={() => void saveScopes(true)}
                  className="h-9 px-4 bg-status-pending hover:bg-status-pending disabled:opacity-60 text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
                >
                  {scopeSaving ? 'Memindahkan...' : 'Pindahkan & Simpan'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={scopeSaving}
                  onClick={() => void saveScopes(false)}
                  className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white rounded-[6px] text-[13px] font-medium cursor-pointer"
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
