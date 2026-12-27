import { useCallback, useEffect, useMemo, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { RefreshCw, Save, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getTodayIsoWIB } from '../lib/date';
import {
  buildInstallerLoadKey,
  computeInstallerLoadMap,
  DEFAULT_QUOTA_FALLBACK,
  fetchAppSettings,
  fetchInstallersDirectory,
  fetchLeavesOverlapping,
  fetchWorkOrdersForRange,
  findApprovedLeaveForDate,
  getEffectiveQuota,
  updateDefaultQuotaSetting,
  updateInstallerDailyQuota,
} from '../lib/leaderOps';
import type {
  InstallerDirectoryItem,
  LeaveRecord,
  WorkOrderRow,
} from '../types/app';

export function QuotaPage() {
  const { user, accessToken, isConfigured } = useAuth();
  const isSuperadmin = user?.role === 'superadmin';

  const [selectedDate, setSelectedDate] = useState(() => getTodayIsoWIB());
  const [contractorFilter, setContractorFilter] = useState('');
  const [search, setSearch] = useState('');

  const [defaultQuota, setDefaultQuota] = useState(DEFAULT_QUOTA_FALLBACK);
  const [defaultQuotaDraft, setDefaultQuotaDraft] = useState(String(DEFAULT_QUOTA_FALLBACK));
  const [savingDefault, setSavingDefault] = useState(false);

  const [installers, setInstallers] = useState<InstallerDirectoryItem[]>([]);
  const [workOrders, setWorkOrders] = useState<WorkOrderRow[]>([]);
  const [leaves, setLeaves] = useState<LeaveRecord[]>([]);
  const [quotaDrafts, setQuotaDrafts] = useState<Record<string, string>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const loadData = useCallback(async () => {
    if (!isConfigured) {
      setLoading(false);
      setFeedback({ kind: 'err', text: 'Supabase belum dikonfigurasi.' });
      return;
    }

    setLoading(true);
    const [settingsRes, installersRes, wosRes, leavesRes] = await Promise.all([
      fetchAppSettings(),
      fetchInstallersDirectory(accessToken, user),
      fetchWorkOrdersForRange({
        dateFrom: selectedDate,
        dateTo: selectedDate,
        limit: 2000,
      }),
      fetchLeavesOverlapping(selectedDate, selectedDate),
    ]);

    setDefaultQuota(settingsRes.settings.defaultQuota);
    setDefaultQuotaDraft(String(settingsRes.settings.defaultQuota));
    setInstallers(installersRes.installers);
    setWorkOrders(wosRes.rows);
    setLeaves(leavesRes.leaves);

    const drafts: Record<string, string> = {};
    for (const inst of installersRes.installers) {
      drafts[inst.id] = inst.dailyQuota === null ? '' : String(inst.dailyQuota);
    }
    setQuotaDrafts(drafts);

    const firstError =
      settingsRes.error ||
      installersRes.error ||
      wosRes.error ||
      (wosRes.truncated
        ? 'Sebagian WO tidak termuat karena melebihi batas 2.000 baris pada tanggal ini.'
        : null);
    if (firstError) {
      setFeedback({ kind: 'err', text: firstError });
    }
    setLoading(false);
  }, [accessToken, isConfigured, selectedDate, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadMap = useMemo(
    () => computeInstallerLoadMap(workOrders, installers),
    [installers, workOrders],
  );

  const contractors = useMemo(() => {
    const set = new Set<string>();
    for (const i of installers) {
      if (i.contractorName) set.add(i.contractorName);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'id'));
  }, [installers]);

  const filteredInstallers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return installers.filter((inst) => {
      if (contractorFilter && inst.contractorName !== contractorFilter) return false;
      if (q) {
        const hay = `${inst.fullName ?? ''} ${inst.email} ${inst.contractorName ?? ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [contractorFilter, installers, search]);

  const handleSaveDefaultQuota = async () => {
    if (!isSuperadmin) return;
    const parsed = Number(defaultQuotaDraft);
    if (!Number.isInteger(parsed) || parsed < 0) {
      setFeedback({ kind: 'err', text: 'Kuota default harus bilangan bulat ≥ 0.' });
      return;
    }
    setSavingDefault(true);
    setFeedback(null);
    const res = await updateDefaultQuotaSetting(parsed);
    setSavingDefault(false);
    if (!res.ok) {
      setFeedback({ kind: 'err', text: `Gagal menyimpan settings.default_quota: ${res.error}` });
      return;
    }
    setDefaultQuota(parsed);
    setFeedback({ kind: 'ok', text: `Kuota default berhasil diubah menjadi ${parsed}/hari.` });
  };

  const handleSaveInstallerQuota = async (inst: InstallerDirectoryItem, resetToNull = false) => {
    if (!isSuperadmin) return;
    const raw = (quotaDrafts[inst.id] ?? '').trim();
    const parsed: number | null = resetToNull || raw === '' ? null : Number(raw);
    if (parsed !== null && (!Number.isInteger(parsed) || parsed < 0)) {
      setFeedback({
        kind: 'err',
        text: `Kuota untuk ${inst.fullName || inst.email} harus bilangan bulat ≥ 0 atau kosong.`,
      });
      return;
    }

    setSavingId(inst.id);
    setFeedback(null);
    const res = await updateInstallerDailyQuota(inst.id, parsed);
    setSavingId(null);

    if (!res.ok) {
      setFeedback({ kind: 'err', text: `Gagal menyimpan kuota installer: ${res.error}` });
      return;
    }

    setInstallers((prev) =>
      prev.map((item) => (item.id === inst.id ? { ...item, dailyQuota: parsed } : item)),
    );
    setQuotaDrafts((prev) => ({
      ...prev,
      [inst.id]: parsed === null ? '' : String(parsed),
    }));
    setFeedback({
      kind: 'ok',
      text:
        parsed === null
          ? `Kuota ${inst.fullName || inst.email} dikembalikan ke default (${defaultQuota}).`
          : `Kuota ${inst.fullName || inst.email} disimpan menjadi ${parsed}/hari.`,
    });
  };

  return (
    <div className="space-y-4">
      {!isSuperadmin && (
        <div className="px-4 py-2.5 bg-secondary border border-lilac-soft rounded-[6px] text-[13px] text-primary">
          Mode baca-saja untuk Leader. Hanya Superadmin yang dapat mengubah{' '}
          <span className="font-mono">settings.default_quota</span> dan{' '}
          <span className="font-mono">profiles.daily_quota</span>.
        </div>
      )}

      {feedback && (
        <div
          className={`px-4 py-2.5 rounded-[6px] border text-[13px] ${
            feedback.kind === 'ok'
              ? 'bg-status-done-bg border-status-done-border text-status-done'
              : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Default Quota Card */}
      <div className="bg-white border border-border rounded-[6px] p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-[14px] font-semibold text-ink">
            Kuota Default Harian
          </h2>
          <p className="text-[12px] text-ink-muted mt-0.5">
            Digunakan apabila <span className="font-mono">profiles.daily_quota</span> bernilai kosong (null).
            Sumber: <span className="font-mono">settings.default_quota</span>.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {isSuperadmin ? (
            <>
              <input
                type="number"
                min={0}
                step={1}
                aria-label="Kuota default harian"
                value={defaultQuotaDraft}
                onChange={(e) => setDefaultQuotaDraft(e.target.value)}
                className="w-24 h-9 px-2.5 border border-border bg-white rounded-[6px] text-[14px] font-semibold tabular-nums text-right text-ink"
              />
              <button
                type="button"
                onClick={() => void handleSaveDefaultQuota()}
                disabled={savingDefault}
                className="h-9 px-3.5 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>{savingDefault ? 'Menyimpan...' : 'Simpan Default'}</span>
              </button>
            </>
          ) : (
            <div className="text-[20px] font-semibold tabular-nums text-ink">
              {defaultQuota} WO / hari
            </div>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-border rounded-[6px] p-3 flex flex-wrap items-end gap-2.5">
        <div>
          <label htmlFor="quota-date" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Tanggal Beban (WIB)
          </label>
          <input
            id="quota-date"
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="h-9 px-2.5 border border-border bg-white rounded-[6px] text-[13px] tabular-nums text-ink"
          />
        </div>

        <div>
          <label htmlFor="quota-contractor" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Kontraktor
          </label>
          <select
            id="quota-contractor"
            value={contractorFilter}
            onChange={(e) => setContractorFilter(e.target.value)}
            className="h-9 min-w-[140px] px-2.5 border border-border bg-white rounded-[6px] text-[13px] text-ink"
          >
            <option value="">Semua</option>
            {contractors.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex-1 min-w-[180px]">
          <label htmlFor="quota-search" className="block text-[12px] font-medium text-ink-secondary mb-1">
            Cari Installer
          </label>
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              id="quota-search"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Nama, email, kontraktor..."
              className="w-full h-9 pl-8 pr-3 border border-border bg-white rounded-[6px] text-[13px] text-ink"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} strokeWidth={1.75} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Table */}
      <div className="neu-table-panel neu-mobile-seamless overflow-hidden">
        {/* Mobile Cards (<768px) */}
        <div className={`${TABLE_MOBILE_BLOCK} py-2 px-0.5 neu-card-list`}>
          {loading ? (
            <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
              Memuat data kuota installer...
            </div>
          ) : filteredInstallers.length === 0 ? (
            <div className="neu-card py-8 px-4 text-center text-[13px] text-ink-muted">
              Tidak ada installer ditemukan.
            </div>
          ) : (
            filteredInstallers.map((inst) => {
              const effQuota = getEffectiveQuota(inst, defaultQuota);
              const load = loadMap.get(buildInstallerLoadKey(inst.id, selectedDate)) ?? 0;
              const remaining = effQuota - load;
              const leave = findApprovedLeaveForDate(inst.id, selectedDate, leaves);
              const draft = quotaDrafts[inst.id] ?? '';
              const isDirty =
                (inst.dailyQuota === null ? '' : String(inst.dailyQuota)) !== draft.trim();
              return (
                <article
                  key={inst.id}
                  className="neu-card space-y-3 text-[12px]"
                >
                  <div className="neu-card-header">
                    <div className="min-w-0">
                      <p className="font-bold text-[13.5px] text-ink truncate">
                        {inst.fullName || inst.email || inst.id}
                      </p>
                      <p className="text-[11.5px] text-ink-muted truncate">{inst.contractorName || '—'}</p>
                    </div>
                    <span className={`neu-inset-badge shrink-0 text-[11px] font-bold ${inst.active ? 'text-status-done' : 'text-ink-muted'}`}>
                      {inst.active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                  <div className="neu-summary-box neu-summary-box-grid-3 tabular-nums text-[12px]">
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Efektif</div>
                      <div className="mt-0.5 font-bold text-ink">{effQuota}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Beban</div>
                      <div className="mt-0.5 font-bold text-ink">{load}</div>
                    </div>
                    <div className="neu-summary-cell">
                      <div className="text-[10.5px] font-medium text-ink-muted truncate">Sisa</div>
                      <div
                        className={`mt-0.5 font-bold ${
                          remaining <= 0
                            ? 'text-status-cancel'
                            : remaining === 1
                              ? 'text-status-pending'
                              : 'text-status-done'
                        }`}
                      >
                        {Math.max(0, remaining)}
                        {remaining < 0 ? ` (+${Math.abs(remaining)})` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
                    <p className="text-ink-muted truncate">{inst.email || '—'}</p>
                    {leave && <span className="text-status-pending font-semibold">Cuti ({leave.kind})</span>}
                  </div>
                  {isSuperadmin && (
                    <div className="pt-2 flex flex-wrap items-center gap-2 border-t-[1.5px] border-[var(--neu-border)]">
                      <input
                        type="number"
                        min={0}
                        step={1}
                        aria-label={`Kuota khusus ${inst.fullName || inst.email || inst.id}`}
                        placeholder={`Default (${defaultQuota})`}
                        value={draft}
                        onChange={(e) =>
                          setQuotaDrafts((prev) => ({
                            ...prev,
                            [inst.id]: e.target.value,
                          }))
                        }
                        className="flex-1 min-w-[110px] h-9 px-2.5 border border-border bg-white rounded-[6px] text-[12px] text-right tabular-nums text-ink"
                      />
                      <button
                        type="button"
                        disabled={!isDirty || savingId === inst.id}
                        onClick={() => void handleSaveInstallerQuota(inst)}
                        className="h-9 px-3.5 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[12px] font-medium disabled:opacity-40 cursor-pointer"
                      >
                        {savingId === inst.id ? '...' : 'Simpan'}
                      </button>
                      {inst.dailyQuota !== null && (
                        <button
                          type="button"
                          disabled={savingId === inst.id}
                          onClick={() => void handleSaveInstallerQuota(inst, true)}
                          className="h-9 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary cursor-pointer"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </div>

        <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
          <table className="w-full text-left border-collapse text-[13px]">
            <thead className="bg-secondary border-b border-border text-[12px] text-ink-secondary">
              <tr>
                <th className="py-2.5 px-3 font-medium">Installer</th>
                <th className="py-2.5 px-3 font-medium">Kontraktor</th>
                <th className="py-2.5 px-3 font-medium">Status</th>
                <th className="py-2.5 px-3 font-medium text-right">Kuota Khusus</th>
                <th className="py-2.5 px-3 font-medium text-right">Kuota Efektif</th>
                <th className="py-2.5 px-3 font-medium text-right">Beban</th>
                <th className="py-2.5 px-3 font-medium text-right">Sisa Kuota</th>
                {isSuperadmin && (
                  <th className="py-2.5 px-3 font-medium text-right">Aksi</th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {loading ? (
                <tr>
                  <td colSpan={isSuperadmin ? 8 : 7} className="py-10 px-4 text-center text-ink-muted">
                    Memuat data kuota installer...
                  </td>
                </tr>
              ) : filteredInstallers.length === 0 ? (
                <tr>
                  <td colSpan={isSuperadmin ? 8 : 7} className="py-10 px-4 text-center text-ink-muted">
                    Tidak ada installer ditemukan.
                  </td>
                </tr>
              ) : (
                filteredInstallers.map((inst) => {
                  const effQuota = getEffectiveQuota(inst, defaultQuota);
                  const load = loadMap.get(buildInstallerLoadKey(inst.id, selectedDate)) ?? 0;
                  const remaining = effQuota - load;
                  const leave = findApprovedLeaveForDate(inst.id, selectedDate, leaves);
                  const draft = quotaDrafts[inst.id] ?? '';
                  const isDirty =
                    (inst.dailyQuota === null ? '' : String(inst.dailyQuota)) !== draft.trim();
                  return (
                    <tr key={inst.id} className="table-row-hover">
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-ink">
                          {inst.fullName || inst.email || inst.id}
                        </div>
                        <div className="text-[12px] text-ink-muted">{inst.email || '—'}</div>
                      </td>
                      <td className="py-2.5 px-3 text-[12px] text-ink-secondary whitespace-nowrap">
                        {inst.contractorName || '—'}
                      </td>
                      <td className="py-2.5 px-3 text-[12px] whitespace-nowrap">
                        <span className={inst.active ? 'text-status-done' : 'text-ink-muted'}>
                          {inst.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                        {leave && (
                          <span className="ml-2 text-status-pending font-medium">
                            · Cuti ({leave.kind})
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums whitespace-nowrap">
                        {isSuperadmin ? (
                          <input
                            type="number"
                            min={0}
                            step={1}
                            placeholder={`Default (${defaultQuota})`}
                            value={draft}
                            onChange={(e) =>
                              setQuotaDrafts((prev) => ({
                                ...prev,
                                [inst.id]: e.target.value,
                              }))
                            }
                            className="w-28 h-8 px-2 border border-border bg-white rounded-[6px] text-[12px] text-right tabular-nums text-ink"
                          />
                        ) : (
                          <span className="text-[12px] text-ink-secondary">
                            {inst.dailyQuota === null ? `Default (${defaultQuota})` : inst.dailyQuota}
                          </span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium text-ink">
                        {effQuota}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums text-ink-secondary">
                        {load}
                      </td>
                      <td className="py-2.5 px-3 text-right tabular-nums font-medium whitespace-nowrap">
                        <span
                          className={
                            remaining <= 0
                              ? 'text-status-cancel'
                              : remaining === 1
                                ? 'text-status-pending'
                                : 'text-status-done'
                          }
                        >
                          {Math.max(0, remaining)}
                          {remaining < 0 ? ` (+${Math.abs(remaining)})` : ''}
                        </span>
                      </td>
                      {isSuperadmin && (
                        <td className="py-2.5 px-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={!isDirty || savingId === inst.id}
                              onClick={() => void handleSaveInstallerQuota(inst)}
                              className="h-7 px-2.5 bg-primary hover:bg-primary-hover text-white rounded-[6px] text-[12px] font-medium disabled:opacity-40 cursor-pointer"
                            >
                              {savingId === inst.id ? '...' : 'Simpan'}
                            </button>
                            {inst.dailyQuota !== null && (
                              <button
                                type="button"
                                disabled={savingId === inst.id}
                                onClick={() => void handleSaveInstallerQuota(inst, true)}
                                className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink-secondary cursor-pointer"
                                title="Kosongkan agar mengikuti settings.default_quota"
                              >
                                Reset
                              </button>
                            )}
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
      </div>
    </div>
  );
}
