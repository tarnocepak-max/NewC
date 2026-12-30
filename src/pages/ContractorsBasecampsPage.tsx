import { useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { ExternalLink, MapPin, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { BasecampMapPicker } from '../components/BasecampMapPicker';
import { Badge } from '../components/ui';
import { MobileCardDetails, MobileDetailRow } from '../components/ui/ResponsiveTable';
import { buildGoogleMapsUrl, formatCoords } from '../lib/geo';
import {
  createContractor,
  deleteBasecamp,
  deleteContractor,
  fetchAllStaffDirectory,
  fetchBasecamps,
  saveBasecamp,
  updateContractor,
} from '../lib/opsPrompt6';
import type { BasecampRecord, ContractorRecord, StaffDirectoryRecord } from '../types/app';

interface ContractorsBasecampsPageProps {
  basecampOnly?: boolean;
  onNavigateMap?: () => void;
}

interface BasecampFormState {
  id: string | null;
  name: string;
  contractorId: string;
  area: string;
  address: string;
  lat: string;
  lng: string;
  phone: string;
  notes: string;
  active: boolean;
}

const EMPTY_BC_FORM: BasecampFormState = {
  id: null,
  name: '',
  contractorId: '',
  area: '',
  address: '',
  lat: '',
  lng: '',
  phone: '',
  notes: '',
  active: true,
};

export function ContractorsBasecampsPage({
  basecampOnly = false,
  onNavigateMap,
}: ContractorsBasecampsPageProps) {
  const { user, accessToken, isPreviewMode } = useAuth();
  const canEditContractors = user?.role === 'superadmin';
  const canEditBasecamps = user?.role === 'superadmin' || user?.role === 'dispatch';

  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [basecamps, setBasecamps] = useState<BasecampRecord[]>([]);
  const [staffList, setStaffList] = useState<StaffDirectoryRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [contractorFilter, setContractorFilter] = useState('');
  const [search, setSearch] = useState('');

  // Contractor form
  const [newContractorName, setNewContractorName] = useState('');
  const [editingContractor, setEditingContractor] = useState<{ id: string; name: string } | null>(null);
  const [contractorBusy, setContractorBusy] = useState(false);

  // Basecamp form modal
  const [bcModalOpen, setBcModalOpen] = useState(false);
  const [bcForm, setBcForm] = useState<BasecampFormState>(EMPTY_BC_FORM);
  const [bcBusy, setBcBusy] = useState(false);

  const loadData = useCallback(async () => {
    if (!user || isPreviewMode) return;
    setLoading(true);
    setError(null);
    try {
      const [bcRes, staffRes] = await Promise.all([
        fetchBasecamps(user),
        fetchAllStaffDirectory(user, accessToken),
      ]);
      setBasecamps(bcRes.basecamps);
      setContractors(bcRes.contractors.length > 0 ? bcRes.contractors : staffRes.contractors);
      setStaffList(staffRes.staff);

      if (bcRes.error) {
        setError(
          /relation .*basecamps|does not exist/i.test(bcRes.error)
            ? `Tabel basecamps belum tersedia di Supabase: ${bcRes.error}`
            : bcRes.error,
        );
      } else if (staffRes.error) {
        setError(staffRes.error);
      }
    } finally {
      setLoading(false);
    }
  }, [accessToken, isPreviewMode, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const statsByContractor = useMemo(() => {
    const installersCount = new Map<string, number>();
    const basecampCount = new Map<string, number>();

    for (const s of staffList) {
      if (s.role === 'installer' && s.active && s.contractorId) {
        installersCount.set(s.contractorId, (installersCount.get(s.contractorId) ?? 0) + 1);
      }
    }
    for (const bc of basecamps) {
      if (bc.contractorId) {
        basecampCount.set(bc.contractorId, (basecampCount.get(bc.contractorId) ?? 0) + 1);
      }
    }
    return { installersCount, basecampCount };
  }, [basecamps, staffList]);

  const filteredBasecamps = useMemo(() => {
    const q = search.trim().toLowerCase();
    return basecamps.filter((bc) => {
      if (contractorFilter && bc.contractorId !== contractorFilter) return false;
      if (q) {
        const hay = `${bc.name} ${bc.contractorName ?? ''} ${bc.area} ${bc.address} ${bc.phone}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [basecamps, contractorFilter, search]);

  const handleAddContractor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditContractors || !newContractorName.trim()) return;
    setContractorBusy(true);
    setError(null);
    setFeedback(null);
    const res = await createContractor(newContractorName);
    setContractorBusy(false);
    if (!res.ok) {
      setError(res.error || 'Gagal menambah kontraktor.');
      return;
    }
    setNewContractorName('');
    setFeedback(`Kontraktor "${res.contractor?.name ?? ''}" ditambahkan.`);
    void loadData();
  };

  const handleSaveContractorEdit = async () => {
    if (!editingContractor || !editingContractor.name.trim()) return;
    setContractorBusy(true);
    setError(null);
    const res = await updateContractor(editingContractor.id, editingContractor.name);
    setContractorBusy(false);
    if (!res.ok) {
      setError(res.error || 'Gagal memperbarui kontraktor.');
      return;
    }
    setEditingContractor(null);
    setFeedback('Nama kontraktor diperbarui.');
    void loadData();
  };

  const handleDeleteContractor = async (ct: ContractorRecord) => {
    setContractorBusy(true);
    setError(null);
    const res = await deleteContractor(ct.id);
    setContractorBusy(false);
    if (!res.ok) {
      setError(res.error || `Gagal menghapus kontraktor "${ct.name}". Pastikan tidak ada relasi aktif.`);
      return;
    }
    setFeedback(`Kontraktor "${ct.name}" dihapus.`);
    void loadData();
  };

  const openCreateBasecamp = () => {
    setBcForm(EMPTY_BC_FORM);
    setBcModalOpen(true);
    setError(null);
    setFeedback(null);
  };

  const openEditBasecamp = (bc: BasecampRecord) => {
    setBcForm({
      id: bc.id,
      name: bc.name,
      contractorId: bc.contractorId ?? '',
      area: bc.area,
      address: bc.address,
      lat: bc.lat !== null ? String(bc.lat) : '',
      lng: bc.lng !== null ? String(bc.lng) : '',
      phone: bc.phone,
      notes: bc.notes,
      active: bc.active,
    });
    setBcModalOpen(true);
    setError(null);
    setFeedback(null);
  };

  const handleSaveBasecamp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canEditBasecamps) return;
    const latVal = bcForm.lat.trim() === '' ? null : Number(bcForm.lat);
    const lngVal = bcForm.lng.trim() === '' ? null : Number(bcForm.lng);

    if (latVal !== null && !Number.isFinite(latVal)) {
      setError('Latitude harus berupa angka valid.');
      return;
    }
    if (lngVal !== null && !Number.isFinite(lngVal)) {
      setError('Longitude harus berupa angka valid.');
      return;
    }

    setBcBusy(true);
    setError(null);
    const res = await saveBasecamp({
      id: bcForm.id,
      name: bcForm.name,
      contractorId: bcForm.contractorId || null,
      area: bcForm.area,
      address: bcForm.address,
      lat: latVal,
      lng: lngVal,
      phone: bcForm.phone,
      notes: bcForm.notes,
      active: bcForm.active,
    });
    setBcBusy(false);
    if (!res.ok) {
      setError(res.error || 'Gagal menyimpan data basecamp.');
      return;
    }
    setBcModalOpen(false);
    setFeedback(bcForm.id ? 'Basecamp berhasil diperbarui.' : 'Basecamp baru berhasil ditambahkan.');
    void loadData();
  };

  const handleDeleteBasecamp = async (bc: BasecampRecord) => {
    setError(null);
    const res = await deleteBasecamp(bc.id);
    if (!res.ok) {
      setError(res.error || `Gagal menghapus basecamp "${bc.name}".`);
      return;
    }
    setFeedback(`Basecamp "${bc.name}" dihapus.`);
    void loadData();
  };

  const parsedFormLat =
    bcForm.lat.trim() !== '' && Number.isFinite(Number(bcForm.lat)) ? Number(bcForm.lat) : null;
  const parsedFormLng =
    bcForm.lng.trim() !== '' && Number.isFinite(Number(bcForm.lng)) ? Number(bcForm.lng) : null;

  return (
    <div className="space-y-4">
      {error && (
        <div className="bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-4 py-2.5 text-[12px] text-status-cancel">
          {error}
        </div>
      )}
      {feedback && (
        <div className="bg-status-done-bg border border-status-done-border rounded-[6px] px-4 py-2.5 text-[12px] text-status-done">
          {feedback}
        </div>
      )}

      {/* Bagian Kontraktor */}
      {!basecampOnly && (
        <section className="neu-table-panel neu-mobile-seamless overflow-hidden">
          <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-[13px] font-semibold text-ink">Mitra Kontraktor</h2>
              <p className="text-[12px] text-ink-muted">
                {contractors.length} kontraktor terdaftar · relasi langsung dengan tabel contractors
              </p>
            </div>
            {canEditContractors && (
              <form onSubmit={(e) => void handleAddContractor(e)} className="flex items-center gap-2">
                <input
                  type="text"
                  value={newContractorName}
                  onChange={(e) => setNewContractorName(e.target.value)}
                  placeholder="Nama kontraktor baru..."
                  className="h-8 px-3 text-[12px] border border-border rounded-[6px] bg-white w-[200px]"
                />
                <button
                  type="submit"
                  disabled={contractorBusy || !newContractorName.trim() || isPreviewMode}
                  className="h-8 px-3 rounded-[6px] bg-primary hover:bg-primary-hover disabled:bg-ink-muted dark:disabled:text-[#111A33] text-white text-[12px] font-medium inline-flex items-center gap-1 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
                >
                  <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tambah</span>
                </button>
              </form>
            )}
          </div>

          <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
            {contractors.length === 0 ? (
              <div className="neu-card px-4 py-6 text-center text-[12px] text-ink-muted">
                {isPreviewMode
                  ? 'Mode pratinjau: hubungkan Supabase untuk mengelola kontraktor.'
                  : 'Belum ada data kontraktor.'}
              </div>
            ) : (
              contractors.map((ct) => {
                const isEditing = editingContractor?.id === ct.id;
                return (
                  <article key={ct.id} className="neu-card space-y-3">
                    {isEditing ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          value={editingContractor.name}
                          onChange={(e) =>
                            setEditingContractor({ ...editingContractor, name: e.target.value })
                          }
                          className="h-9 flex-1 min-w-[160px] px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveContractorEdit()}
                          className="h-9 px-3 rounded-[6px] bg-primary text-white text-[12px] font-medium cursor-pointer"
                        >
                          Simpan
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingContractor(null)}
                          className="h-9 px-2.5 text-[12px] text-ink-secondary cursor-pointer"
                        >
                          Batal
                        </button>
                      </div>
                    ) : (
                      <>
                        <div className="neu-card-header">
                          <div className="text-[13.5px] font-bold text-ink truncate">{ct.name}</div>
                          {canEditContractors && (
                            <div className="shrink-0 inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingContractor({ id: ct.id, name: ct.name })}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] border border-[var(--neu-border)] bg-[var(--neu-surface)] text-ink-secondary hover:text-primary cursor-pointer"
                                aria-label={`Ubah ${ct.name}`}
                              >
                                <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteContractor(ct)}
                                className="w-8 h-8 inline-flex items-center justify-center rounded-[8px] border border-[var(--neu-border)] bg-[var(--neu-surface)] text-ink-muted hover:text-status-cancel cursor-pointer"
                                aria-label={`Hapus ${ct.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                            </div>
                          )}
                        </div>
                        <div className="neu-summary-box neu-summary-box-grid-2 text-[12px] tabular-nums">
                          <div className="neu-summary-cell">
                            <div className="text-[10.5px] font-medium text-ink-muted truncate">Installer Aktif</div>
                            <div className="mt-0.5 font-bold text-ink">{statsByContractor.installersCount.get(ct.id) ?? 0}</div>
                          </div>
                          <div className="neu-summary-cell">
                            <div className="text-[10.5px] font-medium text-ink-muted truncate">Basecamp</div>
                            <div className="mt-0.5 font-bold text-ink">{statsByContractor.basecampCount.get(ct.id) ?? 0}</div>
                          </div>
                        </div>
                      </>
                    )}
                  </article>
                );
              })
            )}
          </div>
          <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="bg-secondary border-b border-border text-ink-muted">
                  <th className="px-4 py-2 font-medium">Nama Kontraktor</th>
                  <th className="px-3 py-2 font-medium text-right">Installer Aktif</th>
                  <th className="px-3 py-2 font-medium text-right">Basecamp</th>
                  {canEditContractors && <th className="px-4 py-2 font-medium text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {contractors.length === 0 ? (
                  <tr>
                    <td
                      colSpan={canEditContractors ? 4 : 3}
                      className="px-4 py-6 text-center text-ink-muted"
                    >
                      {isPreviewMode
                        ? 'Mode pratinjau: hubungkan Supabase untuk mengelola kontraktor.'
                        : 'Belum ada data kontraktor.'}
                    </td>
                  </tr>
                ) : (
                  contractors.map((ct) => {
                    const isEditing = editingContractor?.id === ct.id;
                    return (
                      <tr key={ct.id} className="table-row-hover">
                        <td className="px-4 py-2 font-medium text-ink">
                          {isEditing ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={editingContractor.name}
                                onChange={(e) =>
                                  setEditingContractor({ ...editingContractor, name: e.target.value })
                                }
                                className="h-7 px-2 text-[12px] border border-border rounded-[4px] bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => void handleSaveContractorEdit()}
                                className="h-7 px-2.5 rounded-[4px] bg-primary text-white text-[11px] font-medium cursor-pointer"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingContractor(null)}
                                className="h-7 px-2 text-[11px] text-ink-secondary cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          ) : (
                            ct.name
                          )}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                          {statsByContractor.installersCount.get(ct.id) ?? 0}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums text-ink-secondary">
                          {statsByContractor.basecampCount.get(ct.id) ?? 0}
                        </td>
                        {canEditContractors && (
                          <td className="px-4 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setEditingContractor({ id: ct.id, name: ct.name })}
                                className="text-ink-secondary hover:text-primary cursor-pointer"
                                aria-label={`Ubah ${ct.name}`}
                              >
                                <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleDeleteContractor(ct)}
                                className="text-ink-muted hover:text-status-cancel cursor-pointer"
                                aria-label={`Hapus ${ct.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                              </button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Bagian Basecamp */}
      <section className="neu-table-panel neu-mobile-seamless overflow-hidden">
        <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[13px] font-semibold text-ink">
              Daftar Basecamp (tabel basecamps)
            </h2>
            <p className="text-[12px] text-ink-muted">
              Titik koordinat basecamp akan otomatis tampil sebagai layer di halaman Peta.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {onNavigateMap && (
              <button
                type="button"
                onClick={onNavigateMap}
                className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <MapPin className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Lihat di Peta</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void loadData()}
              disabled={loading}
              className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
              <span>Segarkan</span>
            </button>
            {canEditBasecamps && (
              <button
                type="button"
                disabled={isPreviewMode}
                onClick={openCreateBasecamp}
                className="h-8 px-3 rounded-[6px] bg-primary hover:bg-primary-hover disabled:bg-ink-muted dark:disabled:text-[#111A33] text-white text-[12px] font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:cursor-not-allowed"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Tambah Basecamp</span>
              </button>
            )}
          </div>
        </div>

        <div className="px-4 py-2.5 border-b border-border flex flex-wrap items-center gap-2 bg-secondary">
          <select
            aria-label="Filter kontraktor basecamp"
            value={contractorFilter}
            onChange={(e) => setContractorFilter(e.target.value)}
            className="h-8 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
          >
            <option value="">Semua Kontraktor</option>
            {contractors.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama basecamp, area, alamat..."
            className="mj-search-morph h-8 px-3 text-[12px] border border-border rounded-[6px] bg-white flex-1 min-w-[200px]"
          />
        </div>

        <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
          {loading && filteredBasecamps.length === 0 ? (
            <div className="neu-card px-4 py-8 text-center text-[12px] text-ink-muted">
              Memuat data basecamp...
            </div>
          ) : filteredBasecamps.length === 0 ? (
            <div className="neu-card px-4 py-8 text-center text-[12px] text-ink-muted">
              {isPreviewMode
                ? 'Mode pratinjau: hubungkan Supabase untuk mengelola titik basecamp.'
                : 'Belum ada data basecamp tercatat.'}
            </div>
          ) : (
            filteredBasecamps.map((bc) => (
              <article key={bc.id} className="neu-card space-y-3">
                <div className="neu-card-header">
                  <div className="min-w-0">
                    <div className="text-[13.5px] font-bold text-ink truncate">{bc.name}</div>
                    <div className="text-[12px] text-ink-secondary truncate">
                      {bc.contractorName || 'Umum'} · {bc.area || '—'}
                    </div>
                  </div>
                  <span className="neu-inset-badge shrink-0">
                    <Badge variant={bc.active ? 'neon-success' : 'neon-neutral'} size="compact">
                      {bc.active ? 'Aktif' : 'Nonaktif'}
                    </Badge>
                  </span>
                </div>
                <div className="text-[12px] text-ink-secondary break-words">
                  {bc.address || '—'}
                </div>
                <div className="text-[12px] tabular-nums">
                  {bc.lat !== null && bc.lng !== null ? (
                    <a
                      href={buildGoogleMapsUrl({ lat: bc.lat, lng: bc.lng })}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline inline-flex items-center gap-1"
                    >
                      <span>{formatCoords(bc.lat, bc.lng)}</span>
                      <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                    </a>
                  ) : (
                    <span className="text-ink-muted">Belum dipetakan</span>
                  )}
                </div>
                {(bc.notes || bc.phone) && (
                  <MobileCardDetails>
                    {bc.phone && <MobileDetailRow label="Telepon" value={<span className="tabular-nums">{bc.phone}</span>} />}
                    {bc.notes && <MobileDetailRow label="Catatan" value={bc.notes} />}
                  </MobileCardDetails>
                )}
                {canEditBasecamps && (
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => openEditBasecamp(bc)}
                      className="flex-1 min-h-[38px] px-3 rounded-[8px] border border-border bg-white hover:bg-hover text-[12px] font-medium text-ink inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Ubah</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteBasecamp(bc)}
                      className="flex-1 min-h-[38px] px-3 rounded-[8px] border border-border bg-white hover:bg-hover text-[12px] font-medium text-status-cancel inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>Hapus</span>
                    </button>
                  </div>
                )}
              </article>
            ))
          )}
        </div>
        <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
          <table className="w-full text-left border-collapse text-[12px]">
            <thead>
              <tr className="bg-secondary border-b border-border text-ink-muted">
                <th className="px-4 py-2 font-medium">Basecamp</th>
                <th className="px-3 py-2 font-medium">Kontraktor / Area</th>
                <th className="px-3 py-2 font-medium">Alamat & Kontak</th>
                <th className="px-3 py-2 font-medium">Koordinat</th>
                <th className="px-3 py-2 font-medium">Status</th>
                {canEditBasecamps && <th className="px-4 py-2 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading && filteredBasecamps.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEditBasecamps ? 6 : 5}
                    className="px-4 py-8 text-center text-ink-muted"
                  >
                    Memuat data basecamp...
                  </td>
                </tr>
              ) : filteredBasecamps.length === 0 ? (
                <tr>
                  <td
                    colSpan={canEditBasecamps ? 6 : 5}
                    className="px-4 py-8 text-center text-ink-muted"
                  >
                    {isPreviewMode
                      ? 'Mode pratinjau: hubungkan Supabase untuk mengelola titik basecamp.'
                      : 'Belum ada data basecamp tercatat.'}
                  </td>
                </tr>
              ) : (
                filteredBasecamps.map((bc) => (
                  <tr key={bc.id} className="table-row-hover">
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-ink">{bc.name}</div>
                      {bc.notes && <div className="text-[11px] text-ink-muted">{bc.notes}</div>}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="text-ink">{bc.contractorName || 'Umum'}</div>
                      <div className="text-[11px] text-ink-muted">{bc.area || '—'}</div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="text-ink-secondary">{bc.address || '—'}</div>
                      {bc.phone && (
                        <div className="text-[11px] text-ink-muted tabular-nums">{bc.phone}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap tabular-nums">
                      {bc.lat !== null && bc.lng !== null ? (
                        <a
                          href={buildGoogleMapsUrl({ lat: bc.lat, lng: bc.lng })}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary hover:underline inline-flex items-center gap-1"
                        >
                          <span>{formatCoords(bc.lat, bc.lng)}</span>
                          <ExternalLink className="w-3 h-3" strokeWidth={1.75} />
                        </a>
                      ) : (
                        <span className="text-ink-muted">Belum dipetakan</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <Badge
                        variant={bc.active ? 'neon-success' : 'neon-neutral'}
                        size="compact"
                      >
                        {bc.active ? 'Aktif' : 'Nonaktif'}
                      </Badge>
                    </td>
                    {canEditBasecamps && (
                      <td className="px-4 py-2.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => openEditBasecamp(bc)}
                            className="text-ink-secondary hover:text-primary cursor-pointer"
                            aria-label={`Ubah ${bc.name}`}
                          >
                            <Pencil className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteBasecamp(bc)}
                            className="text-ink-muted hover:text-status-cancel cursor-pointer"
                            aria-label={`Hapus ${bc.name}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Modal Tambah / Ubah Basecamp */}
      {bcModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={bcForm.id ? 'Ubah Basecamp' : 'Tambah Basecamp'}
          className="fixed inset-0 z-modal flex items-center justify-center bg-black/50 p-4"
          onClick={() => setBcModalOpen(false)}
        >
          <form
            onSubmit={(e) => void handleSaveBasecamp(e)}
            onClick={(e) => e.stopPropagation()}
            className="bg-white border border-border rounded-[6px] w-full max-w-xl max-h-[92dvh] flex flex-col overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between shrink-0">
              <h3 className="text-[14px] font-semibold text-ink">
                {bcForm.id ? 'Ubah Basecamp' : 'Tambah Basecamp Baru'}
              </h3>
              <button
                type="button"
                onClick={() => setBcModalOpen(false)}
                aria-label="Tutup form"
                className="p-1 text-ink-secondary hover:text-ink cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[12px] text-ink-secondary">Nama Basecamp *</span>
                  <input
                    type="text"
                    required
                    value={bcForm.name}
                    onChange={(e) => setBcForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Contoh: BC Bekasi Timur"
                    className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-[12px] text-ink-secondary">Kontraktor</span>
                  <select
                    value={bcForm.contractorId}
                    onChange={(e) => setBcForm((p) => ({ ...p, contractorId: e.target.value }))}
                    className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
                  >
                    <option value="">Umum / Tanpa Kontraktor</option>
                    {contractors.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[12px] text-ink-secondary">Area Cakupan</span>
                  <input
                    type="text"
                    value={bcForm.area}
                    onChange={(e) => setBcForm((p) => ({ ...p, area: e.target.value }))}
                    placeholder="Contoh: Bekasi Timur"
                    className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
                  />
                </label>

                <label className="space-y-1 block">
                  <span className="text-[12px] text-ink-secondary">Telepon PIC</span>
                  <input
                    type="text"
                    value={bcForm.phone}
                    onChange={(e) => setBcForm((p) => ({ ...p, phone: e.target.value }))}
                    placeholder="08xx..."
                    className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                  />
                </label>
              </div>

              <label className="space-y-1 block">
                <span className="text-[12px] text-ink-secondary">Alamat Lengkap</span>
                <textarea
                  rows={2}
                  value={bcForm.address}
                  onChange={(e) => setBcForm((p) => ({ ...p, address: e.target.value }))}
                  className="w-full px-2.5 py-2 text-[12px] border border-border rounded-[6px] bg-white resize-none"
                />
              </label>

              <div className="grid grid-cols-2 gap-3">
                <label className="space-y-1 block">
                  <span className="text-[12px] text-ink-secondary">Latitude</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={bcForm.lat}
                    onChange={(e) => setBcForm((p) => ({ ...p, lat: e.target.value }))}
                    placeholder="-6.208800"
                    className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="text-[12px] text-ink-secondary">Longitude</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    value={bcForm.lng}
                    onChange={(e) => setBcForm((p) => ({ ...p, lng: e.target.value }))}
                    placeholder="106.845600"
                    className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white tabular-nums"
                  />
                </label>
              </div>

              <BasecampMapPicker
                lat={parsedFormLat}
                lng={parsedFormLng}
                onChange={(nextLat, nextLng) =>
                  setBcForm((p) => ({ ...p, lat: String(nextLat), lng: String(nextLng) }))
                }
              />

              <label className="space-y-1 block">
                <span className="text-[12px] text-ink-secondary">Catatan Operasional</span>
                <input
                  type="text"
                  value={bcForm.notes}
                  onChange={(e) => setBcForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Jam operasional atau petunjuk akses..."
                  className="w-full h-9 px-2.5 text-[12px] border border-border rounded-[6px] bg-white"
                />
              </label>

              <label className="inline-flex items-center gap-2 text-[12px] text-ink-secondary cursor-pointer">
                <input
                  type="checkbox"
                  checked={bcForm.active}
                  onChange={(e) => setBcForm((p) => ({ ...p, active: e.target.checked }))}
                />
                <span>Basecamp aktif ditampilkan di peta</span>
              </label>
            </div>

            <div className="px-4 py-3 border-t border-border bg-secondary flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setBcModalOpen(false)}
                className="h-9 px-3.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={bcBusy}
                className="h-9 px-4 rounded-[6px] bg-primary hover:bg-primary-hover disabled:bg-ink-muted dark:disabled:text-[#111A33] text-white text-[12px] font-medium cursor-pointer"
              >
                {bcBusy ? 'Menyimpan...' : 'Simpan Basecamp'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
