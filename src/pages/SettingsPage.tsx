import { useCallback, useEffect, useState } from 'react';
import { TABLE_DESKTOP_BLOCK, TABLE_MOBILE_BLOCK } from '../lib/tableBreakpoint';
import { Plus, RefreshCw, Save, Send, Trash2, Volume2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { GlowButton } from '../components/ui';
import { useSettings } from '../context/SettingsContext';
import {
  createDroplistItem,
  deleteDroplistItem,
  fetchAllDroplists,
  saveWaTemplatesSetting,
  updateDroplistItem,
  upsertSettingValue,
} from '../lib/settingsOps';
import { playNotificationChime } from '../lib/sound';
import { sendWoEmailNotification } from '../lib/notifyClient';
import { MenuColumnsEditor } from '../components/settings/MenuColumnsEditor';
import { SessionPanel, SystemHealthPanel } from '../components/settings/SessionHealthPanels';
import { ThemePreferenceToggle } from '../components/ThemePreferenceToggle';
import type {
  DroplistItem,
  EmailNotifySettings,
  ManagedWaTemplate,
  NotificationSoundSettings,
  ReportResultType,
  SoundPreset,
} from '../types/app';

type SettingsTabId =
  | 'droplists'
  | 'quota_sla'
  | 'wa_email'
  | 'menu_columns'
  | 'sound'
  | 'appearance'
  | 'sessions'
  | 'health';

const RESULT_OPTIONS: Array<{ value: ReportResultType; label: string }> = [
  { value: 'done', label: 'Done' },
  { value: 'pending', label: 'Pending' },
  { value: 'reschedule', label: 'Reschedule' },
  { value: 'cancel', label: 'Cancel' },
];

export function SettingsPage() {
  const { user, accessToken, signOutAllDevices } = useAuth();
  const {
    settings,
    effectiveSound,
    hasLocalSoundOverride,
    patchSettingsLocal,
    refreshSettings,
    setLocalSoundOverride,
  } = useSettings();

  const isSuperadmin = user?.role === 'superadmin';
  const canEditOperational = user?.role === 'superadmin' || user?.role === 'dispatch';

  const [tab, setTab] = useState<SettingsTabId>('droplists');
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Tab: Droplists
  const [droplists, setDroplists] = useState<DroplistItem[]>([]);
  const [loadingDrops, setLoadingDrops] = useState(false);
  const [dropError, setDropError] = useState<string | null>(null);
  const [dropFilterResult, setDropFilterResult] = useState<string>('SEMUA');
  const [newDrop, setNewDrop] = useState<{
    result: ReportResultType;
    reason: string;
    remark: string;
    active: boolean;
  }>({ result: 'pending', reason: '', remark: '', active: true });
  const [editingDropId, setEditingDropId] = useState<string | null>(null);
  const [editingDropDraft, setEditingDropDraft] = useState<DroplistItem | null>(null);
  const [savingDrop, setSavingDrop] = useState(false);

  // Tab: Kuota & SLA
  const [quotaDraft, setQuotaDraft] = useState<string>(() => String(settings.defaultQuota));
  const [slaDraft, setSlaDraft] = useState<string>(() => String(settings.slaHours));
  const [savingQuotaSla, setSavingQuotaSla] = useState(false);

  // Tab: Template WA & Email Resend
  const [waDraft, setWaDraft] = useState<ManagedWaTemplate[]>(() => settings.waTemplates);
  const [savingWa, setSavingWa] = useState(false);
  const [emailDraft, setEmailDraft] = useState<EmailNotifySettings>(() => settings.emailNotify);
  const [savingEmail, setSavingEmail] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState<string>(() => user?.email || '');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  // Tab: Suara notifikasi
  const [soundDraft, setSoundDraft] = useState<NotificationSoundSettings>(
    () => settings.notificationSound,
  );
  const [savingSoundGlobal, setSavingSoundGlobal] = useState(false);

  useEffect(() => {
    setQuotaDraft(String(settings.defaultQuota));
    setSlaDraft(String(settings.slaHours));
    setWaDraft(settings.waTemplates);
    setEmailDraft(settings.emailNotify);
    setSoundDraft(settings.notificationSound);
  }, [settings]);

  const showFeedback = useCallback((kind: 'success' | 'error', text: string) => {
    setFeedback({ kind, text });
  }, []);

  const loadDroplists = useCallback(async () => {
    setLoadingDrops(true);
    setDropError(null);
    const res = await fetchAllDroplists();
    setDroplists(res.items);
    setDropError(res.error);
    setLoadingDrops(false);
  }, []);

  useEffect(() => {
    void loadDroplists();
  }, [loadDroplists]);

  if (!user) return null;

  const tabs: Array<{ id: SettingsTabId; label: string }> = [
    { id: 'droplists', label: 'Alasan & Remarks' },
    { id: 'quota_sla', label: 'Kuota & SLA' },
    { id: 'wa_email', label: 'Template WA & Email' },
    { id: 'menu_columns', label: 'Menu & Kolom' },
    { id: 'sound', label: 'Suara Notifikasi' },
    { id: 'appearance', label: 'Tampilan' },
    { id: 'sessions', label: 'Kelola Sesi' },
    { id: 'health', label: 'Kesehatan Sistem' },
  ];

  // Handlers: Droplists
  const handleAddDroplist = async () => {
    if (!canEditOperational || savingDrop) return;
    setSavingDrop(true);
    const res = await createDroplistItem(newDrop, user.id);
    setSavingDrop(false);
    if (!res.ok) {
      showFeedback('error', `Gagal menambah alasan: ${res.error}`);
      return;
    }
    setNewDrop({ result: newDrop.result, reason: '', remark: '', active: true });
    showFeedback('success', 'Item droplist baru berhasil ditambahkan.');
    await loadDroplists();
  };

  const handleSaveEditDrop = async () => {
    if (!canEditOperational || !editingDropDraft || savingDrop) return;
    setSavingDrop(true);
    const res = await updateDroplistItem(
      editingDropDraft.id,
      {
        result: editingDropDraft.result,
        reason: editingDropDraft.reason,
        remark: editingDropDraft.remark,
        active: editingDropDraft.active,
      },
      user.id,
    );
    setSavingDrop(false);
    if (!res.ok) {
      showFeedback('error', `Gagal memperbarui alasan: ${res.error}`);
      return;
    }
    setEditingDropId(null);
    setEditingDropDraft(null);
    showFeedback('success', 'Perubahan droplist disimpan.');
    await loadDroplists();
  };

  const handleToggleDropActive = async (item: DroplistItem) => {
    if (!canEditOperational) return;
    const res = await updateDroplistItem(
      item.id,
      {
        result: item.result,
        reason: item.reason,
        remark: item.remark,
        active: !item.active,
      },
      user.id,
    );
    if (!res.ok) {
      showFeedback('error', `Gagal mengubah status item: ${res.error}`);
      return;
    }
    await loadDroplists();
  };

  const handleDeleteDrop = async (item: DroplistItem) => {
    if (!canEditOperational) return;
    const res = await deleteDroplistItem(item.id, item.reason, user.id);
    if (!res.ok) {
      showFeedback('error', `Gagal menghapus item: ${res.error}`);
      return;
    }
    showFeedback('success', `Alasan "${item.reason}" dihapus.`);
    await loadDroplists();
  };

  // Handlers: Kuota & SLA
  const handleSaveQuotaSla = async () => {
    if (!canEditOperational || savingQuotaSla) return;
    const parsedQuota = Number(quotaDraft);
    const parsedSla = Number(slaDraft);
    if (!Number.isInteger(parsedQuota) || parsedQuota < 0) {
      showFeedback('error', 'Kuota default harus bilangan bulat ≥ 0.');
      return;
    }
    if (!Number.isInteger(parsedSla) || parsedSla < 1 || parsedSla > 720) {
      showFeedback('error', 'Ambang SLA harus bilangan bulat antara 1 sampai 720 jam.');
      return;
    }

    setSavingQuotaSla(true);
    const [qRes, sRes] = await Promise.all([
      upsertSettingValue('default_quota', parsedQuota, user.id, 'update_default_quota'),
      upsertSettingValue('sla_hours', parsedSla, user.id, 'update_sla_hours'),
    ]);
    setSavingQuotaSla(false);

    if (!qRes.ok || !sRes.ok) {
      showFeedback('error', qRes.error || sRes.error || 'Gagal menyimpan kuota & SLA.');
      return;
    }
    patchSettingsLocal({ defaultQuota: parsedQuota, slaHours: parsedSla });
    showFeedback('success', `Kuota default (${parsedQuota}) dan SLA (${parsedSla} jam) disimpan.`);
  };

  // Handlers: WA Templates & Email Notify
  const handleAddWaTemplate = () => {
    const id = `wa-${Date.now()}`;
    setWaDraft((prev) => [
      ...prev,
      {
        id,
        name: `Template ${prev.length + 1}`,
        body: 'Halo {{customer_name}}, teknisi kami akan tiba untuk WO {{wo_number}} pada {{appointment_date}}.',
        active: true,
      },
    ]);
  };

  const handleSaveWaTemplates = async () => {
    if (!canEditOperational || savingWa) return;
    const invalid = waDraft.find((t) => !t.name.trim() || !t.body.trim());
    if (invalid) {
      showFeedback('error', 'Nama dan isi setiap template WA wajib diisi.');
      return;
    }
    setSavingWa(true);
    const res = await saveWaTemplatesSetting(waDraft, user.id);
    setSavingWa(false);
    if (!res.ok) {
      showFeedback('error', `Gagal menyimpan template WA: ${res.error}`);
      return;
    }
    patchSettingsLocal({ waTemplates: waDraft });
    showFeedback('success', `${waDraft.length} template WhatsApp disimpan ke settings.`);
  };

  const handleSaveEmailNotify = async () => {
    if (!canEditOperational || savingEmail) return;
    setSavingEmail(true);
    const res = await upsertSettingValue(
      'email_notify',
      emailDraft,
      user.id,
      'update_email_notify',
    );
    setSavingEmail(false);
    if (!res.ok) {
      showFeedback('error', `Gagal menyimpan pengaturan email: ${res.error}`);
      return;
    }
    patchSettingsLocal({ emailNotify: emailDraft });
    showFeedback('success', 'Pengaturan notifikasi email Resend berhasil disimpan.');
  };

  const handleSendTestEmail = async () => {
    if (!isSuperadmin || sendingTestEmail) return;
    setSendingTestEmail(true);
    const res = await sendWoEmailNotification(accessToken, {
      event: 'test',
      recipientEmail: testEmailTo.trim() || user.email,
      recipientName: user.fullName || user.email,
      actorName: user.fullName || user.email,
    });
    setSendingTestEmail(false);
    if (res.ok && !res.skipped) {
      showFeedback('success', `Email uji berhasil dikirim ke ${res.to || testEmailTo}.`);
    } else {
      showFeedback(
        'error',
        res.reason || 'Email uji tidak terkirim. Periksa RESEND_API_KEY di server.',
      );
    }
  };

  // Handlers: Suara
  const handleSaveSoundLocal = () => {
    setLocalSoundOverride(soundDraft);
    playNotificationChime(soundDraft.preset, soundDraft.volume);
    showFeedback('success', 'Preferensi suara notifikasi disimpan khusus di perangkat ini.');
  };

  const handleSaveSoundGlobal = async () => {
    if (!canEditOperational || savingSoundGlobal) return;
    setSavingSoundGlobal(true);
    const res = await upsertSettingValue(
      'notification_sound',
      soundDraft,
      user.id,
      'update_notification_sound',
    );
    setSavingSoundGlobal(false);
    if (!res.ok) {
      showFeedback('error', `Gagal menyimpan suara default: ${res.error}`);
      return;
    }
    patchSettingsLocal({ notificationSound: soundDraft });
    showFeedback('success', 'Suara notifikasi default global disimpan ke settings.');
  };

  const filteredDroplists = droplists.filter((d) =>
    dropFilterResult === 'SEMUA' ? true : d.result === dropFilterResult,
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">Pengaturan Sistem</h2>
          <p className="text-[12px] text-ink-secondary">
            {isSuperadmin
              ? 'Kelola droplist, kuota, SLA, template WA, email Resend, tata letak menu/kolom, suara, sesi, dan kesehatan sistem.'
              : 'Kelola pengaturan operasional (alasan/remarks, kuota, SLA, template WA, email, suara, dan sesi Anda).'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void Promise.all([refreshSettings(), loadDroplists()])}
          className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Tab tersegmentasi */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-secondary border border-border rounded-[6px]">
        {tabs.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => {
              setTab(item.id);
              setFeedback(null);
            }}
            className={`px-3 py-1.5 text-[12px] font-medium rounded-[4px] whitespace-nowrap cursor-pointer ${
              tab === item.id
                ? 'bg-white text-primary border border-border'
                : 'text-ink-secondary hover:text-ink border border-transparent'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {feedback && (
        <div
          role="status"
          className={`px-4 py-2.5 rounded-[6px] border text-[13px] flex items-center justify-between gap-3 ${
            feedback.kind === 'success'
              ? 'bg-status-done-bg border-status-done-border text-status-done'
              : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-[12px] underline cursor-pointer shrink-0"
          >
            Tutup
          </button>
        </div>
      )}

      {/* TAB 1: Droplists */}
      {tab === 'droplists' && (
        <div className="space-y-4">
          {canEditOperational && (
            <section className="bg-white border border-border rounded-[6px] p-4 space-y-3">
              <h3 className="text-[14px] font-semibold text-ink">Tambah Alasan / Remark</h3>
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-2">
                  <label className="block text-[12px] text-ink-secondary mb-1">Hasil Laporan</label>
                  <select
                    value={newDrop.result}
                    onChange={(e) =>
                      setNewDrop((prev) => ({
                        ...prev,
                        result: e.target.value as ReportResultType,
                      }))
                    }
                    className="w-full h-9 px-2.5 text-[13px] border border-border rounded-[6px] bg-white text-ink"
                  >
                    {RESULT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[12px] text-ink-secondary mb-1">Alasan</label>
                  <input
                    type="text"
                    value={newDrop.reason}
                    onChange={(e) => setNewDrop((prev) => ({ ...prev, reason: e.target.value }))}
                    placeholder="Contoh: Pelanggan tidak di rumah"
                    className="w-full h-9 px-2.5 text-[13px] border border-border rounded-[6px] text-ink"
                  />
                </div>
                <div className="md:col-span-4">
                  <label className="block text-[12px] text-ink-secondary mb-1">Remark / Keterangan</label>
                  <input
                    type="text"
                    value={newDrop.remark}
                    onChange={(e) => setNewDrop((prev) => ({ ...prev, remark: e.target.value }))}
                    placeholder="Panduan singkat untuk teknisi"
                    className="w-full h-9 px-2.5 text-[13px] border border-border rounded-[6px] text-ink"
                  />
                </div>
                <div className="md:col-span-2">
                  <GlowButton
                    type="button"
                    disabled={savingDrop || !newDrop.reason.trim()}
                    loading={savingDrop}
                    loadingText="Menambah..."
                    outerGlowColor="#7135B5"
                    onClick={() => void handleAddDroplist()}
                    className="w-full h-9 px-3 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-[6px] text-[13px] font-medium inline-flex items-center justify-center whitespace-nowrap cursor-pointer"
                  >
                    <Plus className="w-4 h-4" strokeWidth={1.75} />
                    <span>Tambah</span>
                  </GlowButton>
                </div>
              </div>
            </section>
          )}

          <section className="neu-table-panel overflow-hidden">
            <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <span className="text-[12px] text-ink-secondary">Filter hasil:</span>
                {(['SEMUA', ...RESULT_OPTIONS.map((o) => o.value)] as string[]).map((key) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDropFilterResult(key)}
                    className={`h-7 px-2.5 rounded-[4px] text-[12px] font-medium cursor-pointer border ${
                      dropFilterResult === key
                        ? 'bg-primary text-white border-primary'
                        : 'bg-white text-ink-secondary border-border hover:text-ink'
                    }`}
                  >
                    {key === 'SEMUA' ? 'Semua' : key}
                  </button>
                ))}
              </div>
              <span className="text-[12px] text-ink-secondary tabular-nums">
                {filteredDroplists.length} item
              </span>
            </div>

            {dropError ? (
              <div className="p-4 text-[13px] text-status-cancel">{dropError}</div>
            ) : loadingDrops ? (
              <div className="p-6 text-center text-[13px] text-ink-secondary">Memuat droplist...</div>
            ) : filteredDroplists.length === 0 ? (
              <div className="p-6 text-center text-[13px] text-ink-secondary">
                Belum ada data droplist untuk filter ini.
              </div>
            ) : (
              <>
                <div className={`${TABLE_MOBILE_BLOCK} neu-list-light`}>
                  {filteredDroplists.map((item) => {
                    const isEditing = editingDropId === item.id && editingDropDraft;
                    return (
                      <article key={item.id} className="p-3.5 space-y-2.5">
                        {isEditing ? (
                          <div className="space-y-2">
                            <select
                              value={editingDropDraft.result}
                              onChange={(e) =>
                                setEditingDropDraft({
                                  ...editingDropDraft,
                                  result: e.target.value,
                                })
                              }
                              className="w-full h-9 px-2 border border-border rounded-[6px] bg-white text-[13px]"
                            >
                              {RESULT_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={editingDropDraft.reason}
                              onChange={(e) =>
                                setEditingDropDraft({
                                  ...editingDropDraft,
                                  reason: e.target.value,
                                })
                              }
                              className="w-full h-9 px-2.5 border border-border rounded-[6px] text-[13px]"
                            />
                            <input
                              type="text"
                              value={editingDropDraft.remark}
                              onChange={(e) =>
                                setEditingDropDraft({
                                  ...editingDropDraft,
                                  remark: e.target.value,
                                })
                              }
                              placeholder="Remark"
                              className="w-full h-9 px-2.5 border border-border rounded-[6px] text-[13px]"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => void handleSaveEditDrop()}
                                className="flex-1 min-h-[38px] px-3 bg-primary text-white rounded-[6px] text-[12px] font-medium cursor-pointer"
                              >
                                Simpan
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDropId(null);
                                  setEditingDropDraft(null);
                                }}
                                className="flex-1 min-h-[38px] px-3 border border-border bg-white rounded-[6px] text-[12px] font-medium cursor-pointer"
                              >
                                Batal
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="flex items-start justify-between gap-2 min-w-0">
                              <div className="min-w-0">
                                <div className="text-[11px] font-semibold uppercase tracking-wide text-ink-muted capitalize">
                                  {item.result}
                                </div>
                                <div className="text-[13px] font-semibold text-ink break-words">
                                  {item.reason}
                                </div>
                              </div>
                              {canEditOperational ? (
                                <button
                                  type="button"
                                  onClick={() => void handleToggleDropActive(item)}
                                  className={`shrink-0 text-[12px] font-semibold cursor-pointer hover:underline ${
                                    item.active ? 'text-status-done' : 'text-ink-secondary'
                                  }`}
                                >
                                  {item.active ? 'Aktif' : 'Nonaktif'}
                                </button>
                              ) : (
                                <span className="shrink-0 text-[12px] text-ink-secondary">
                                  {item.active ? 'Aktif' : 'Nonaktif'}
                                </span>
                              )}
                            </div>
                            {item.remark && (
                              <div className="text-[12px] text-ink-secondary break-words">{item.remark}</div>
                            )}
                            {canEditOperational && (
                              <div className="flex items-center gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingDropId(item.id);
                                    setEditingDropDraft({ ...item });
                                  }}
                                  className="flex-1 min-h-[36px] px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] text-ink cursor-pointer"
                                >
                                  Ubah
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Hapus ${item.reason}`}
                                  onClick={() => void handleDeleteDrop(item)}
                                  className="min-h-[36px] w-10 inline-flex items-center justify-center border border-border bg-white hover:border-status-cancel hover:text-status-cancel rounded-[6px] text-ink-secondary cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </article>
                    );
                  })}
                </div>
                <div className={`${TABLE_DESKTOP_BLOCK} overflow-x-auto`}>
                  <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-border bg-background text-[12px] font-semibold text-ink-secondary">
                      <th className="px-4 py-2">Hasil</th>
                      <th className="px-4 py-2">Alasan</th>
                      <th className="px-4 py-2">Remark</th>
                      <th className="px-4 py-2">Status</th>
                      {canEditOperational && <th className="px-4 py-2 text-right">Aksi</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-secondary text-[13px]">
                    {filteredDroplists.map((item) => {
                      const isEditing = editingDropId === item.id && editingDropDraft;
                      return (
                        <tr key={item.id} className="table-row-hover">
                          <td className="px-4 py-2 whitespace-nowrap">
                            {isEditing ? (
                              <select
                                value={editingDropDraft.result}
                                onChange={(e) =>
                                  setEditingDropDraft({
                                    ...editingDropDraft,
                                    result: e.target.value,
                                  })
                                }
                                className="h-8 px-2 border border-border rounded-[4px] bg-white text-[12px]"
                              >
                                {RESULT_OPTIONS.map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <span className="capitalize text-ink font-medium">
                                {item.result}
                              </span>
                            )}
                          </td>
                          <td className="px-4 py-2">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingDropDraft.reason}
                                onChange={(e) =>
                                  setEditingDropDraft({
                                    ...editingDropDraft,
                                    reason: e.target.value,
                                  })
                                }
                                className="w-full h-8 px-2 border border-border rounded-[4px] text-[13px]"
                              />
                            ) : (
                              <span className="text-ink">{item.reason}</span>
                            )}
                          </td>
                          <td className="px-4 py-2">
                            {isEditing ? (
                              <input
                                type="text"
                                value={editingDropDraft.remark}
                                onChange={(e) =>
                                  setEditingDropDraft({
                                    ...editingDropDraft,
                                    remark: e.target.value,
                                  })
                                }
                                className="w-full h-8 px-2 border border-border rounded-[4px] text-[13px]"
                              />
                            ) : (
                              <span className="text-ink-secondary">{item.remark || '—'}</span>
                            )}
                          </td>
                          <td className="px-4 py-2 whitespace-nowrap">
                            {canEditOperational ? (
                              <button
                                type="button"
                                onClick={() => void handleToggleDropActive(item)}
                                className={`text-[12px] font-medium cursor-pointer hover:underline ${
                                  item.active ? 'text-status-done' : 'text-ink-secondary'
                                }`}
                              >
                                {item.active ? 'Aktif' : 'Nonaktif'}
                              </button>
                            ) : (
                              <span className="text-[12px] text-ink-secondary">
                                {item.active ? 'Aktif' : 'Nonaktif'}
                              </span>
                            )}
                          </td>
                          {canEditOperational && (
                            <td className="px-4 py-2 text-right whitespace-nowrap">
                              {isEditing ? (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveEditDrop()}
                                    className="h-7 px-2.5 bg-primary text-white rounded-[4px] text-[12px] cursor-pointer"
                                  >
                                    Simpan
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingDropId(null);
                                      setEditingDropDraft(null);
                                    }}
                                    className="h-7 px-2 border border-border bg-white rounded-[4px] text-[12px] cursor-pointer"
                                  >
                                    Batal
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingDropId(item.id);
                                      setEditingDropDraft({ ...item });
                                    }}
                                    className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[4px] text-[12px] text-ink cursor-pointer"
                                  >
                                    Ubah
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Hapus ${item.reason}`}
                                    onClick={() => void handleDeleteDrop(item)}
                                    className="h-7 w-7 inline-flex items-center justify-center border border-border bg-white hover:border-status-cancel hover:text-status-cancel rounded-[4px] text-ink-secondary cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                                  </button>
                                </div>
                              )}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>
        </div>
      )}

      {/* TAB 2: Kuota & SLA */}
      {tab === 'quota_sla' && (
        <section className="bg-white border border-border rounded-[6px] p-5 max-w-2xl space-y-5">
          <div>
            <h3 className="text-[14px] font-semibold text-ink">
              Parameter Operasional Kuota & SLA
            </h3>
            <p className="text-[12px] text-ink-secondary">
              Nilai ini disimpan ke tabel settings (`default_quota` dan `sla_hours`) dan langsung
              digunakan oleh halaman Assign, Kuota, serta SLA.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="setting-quota" className="block text-[12px] font-medium text-ink mb-1">
                Kuota Default Harian Installer
              </label>
              <input
                id="setting-quota"
                type="number"
                min={0}
                step={1}
                disabled={!canEditOperational}
                value={quotaDraft}
                onChange={(e) => setQuotaDraft(e.target.value)}
                className="w-full h-9 px-3 border border-border rounded-[6px] text-[13px] tabular-nums text-ink"
              />
              <p className="text-[11px] text-ink-secondary mt-1">
                Berlaku bagi installer yang belum memiliki kuota khusus.
              </p>
            </div>
            <div>
              <label htmlFor="setting-sla" className="block text-[12px] font-medium text-ink mb-1">
                Batas SLA (jam sejak 00:00 WIB)
              </label>
              <input
                id="setting-sla"
                type="number"
                min={1}
                max={720}
                step={1}
                disabled={!canEditOperational}
                value={slaDraft}
                onChange={(e) => setSlaDraft(e.target.value)}
                className="w-full h-9 px-3 border border-border rounded-[6px] text-[13px] tabular-nums text-ink"
              />
              <p className="text-[11px] text-ink-secondary mt-1">
                Dipakai sebagai ambang peringatan merah/oranye di halaman SLA.
              </p>
            </div>
          </div>

          {canEditOperational && (
            <button
              type="button"
              disabled={savingQuotaSla}
              onClick={() => void handleSaveQuotaSla()}
              className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-4 h-4" strokeWidth={1.75} />
              <span>{savingQuotaSla ? 'Menyimpan...' : 'Simpan Kuota & SLA'}</span>
            </button>
          )}
        </section>
      )}

      {/* TAB 3: Template WA & Email Resend */}
      {tab === 'wa_email' && (
        <div className="space-y-4">
          {/* Email Resend */}
          <section className="bg-white border border-border rounded-[6px] p-4 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 className="text-[14px] font-semibold text-ink">
                  Notifikasi Email (/api/notify · Resend)
                </h3>
                <p className="text-[12px] text-ink-secondary">
                  Bersifat opsional dan non-blocking. Apabila gagal atau RESEND_API_KEY belum
                  diatur, transaksi Assign / Revisi tetap tersimpan.
                </p>
              </div>
              {canEditOperational && (
                <button
                  type="button"
                  disabled={savingEmail}
                  onClick={() => void handleSaveEmailNotify()}
                  className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>{savingEmail ? 'Menyimpan...' : 'Simpan Email'}</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2.5 text-[13px]">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailDraft.enabled}
                    disabled={!canEditOperational}
                    onChange={(e) =>
                      setEmailDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                    }
                    className="w-4 h-4 accent-primary"
                  />
                  <span className="font-medium text-ink">Aktifkan notifikasi email otomatis</span>
                </label>
                <label className="flex items-center gap-2.5 pl-6 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailDraft.onAssign}
                    disabled={!canEditOperational || !emailDraft.enabled}
                    onChange={(e) =>
                      setEmailDraft((prev) => ({ ...prev, onAssign: e.target.checked }))
                    }
                    className="w-4 h-4 accent-primary"
                  />
                  <span className="text-ink-secondary">Kirim saat WO di-assign / di-reassign</span>
                </label>
                <label className="flex items-center gap-2.5 pl-6 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={emailDraft.onRevision}
                    disabled={!canEditOperational || !emailDraft.enabled}
                    onChange={(e) =>
                      setEmailDraft((prev) => ({ ...prev, onRevision: e.target.checked }))
                    }
                    className="w-4 h-4 accent-primary"
                  />
                  <span className="text-ink-secondary">Kirim saat verifikasi meminta revisi</span>
                </label>
              </div>

              <div className="space-y-2">
                <label className="block text-[12px] text-ink-secondary">
                  Alamat Reply-To (opsional)
                </label>
                <input
                  type="email"
                  value={emailDraft.replyTo}
                  disabled={!canEditOperational}
                  onChange={(e) => setEmailDraft((prev) => ({ ...prev, replyTo: e.target.value }))}
                  placeholder="dispatch@perusahaan.co.id"
                  className="w-full h-9 px-3 border border-border rounded-[6px] text-[13px] text-ink"
                />
                {isSuperadmin && (
                  <div className="flex items-center gap-2 pt-1">
                    <input
                      type="email"
                      value={testEmailTo}
                      onChange={(e) => setTestEmailTo(e.target.value)}
                      placeholder="Email tujuan uji"
                      className="flex-1 h-8 px-2.5 border border-border rounded-[6px] text-[12px] text-ink"
                    />
                    <button
                      type="button"
                      disabled={sendingTestEmail}
                      onClick={() => void handleSendTestEmail()}
                      className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" strokeWidth={1.75} />
                      <span>{sendingTestEmail ? 'Mengirim...' : 'Kirim Email Uji'}</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </section>

          {/* Template WA */}
          <section className="bg-white border border-border rounded-[6px] overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[14px] font-semibold text-ink">Template WhatsApp</h3>
                <p className="text-[12px] text-ink-secondary">
                  Variabel tersedia: {'{{wo_number}}'}, {'{{customer_name}}'}, {'{{appointment_date}}'},{' '}
                  {'{{slot_time}}'}, {'{{contractor}}'}, {'{{area}}'}, {'{{installer}}'}.
                </p>
              </div>
              {canEditOperational && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleAddWaTemplate}
                    className="h-8 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Tambah</span>
                  </button>
                  <button
                    type="button"
                    disabled={savingWa}
                    onClick={() => void handleSaveWaTemplates()}
                    className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>{savingWa ? 'Menyimpan...' : 'Simpan Template'}</span>
                  </button>
                </div>
              )}
            </div>

            {waDraft.length === 0 ? (
              <div className="p-6 text-center text-[13px] text-ink-secondary">
                Belum ada template WhatsApp tersimpan di settings.
              </div>
            ) : (
              <div className="divide-y divide-secondary">
                {waDraft.map((tpl, idx) => (
                  <div key={tpl.id} className="p-4 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <input
                        type="text"
                        value={tpl.name}
                        disabled={!canEditOperational}
                        onChange={(e) =>
                          setWaDraft((prev) =>
                            prev.map((item, i) =>
                              i === idx ? { ...item, name: e.target.value } : item,
                            ),
                          )
                        }
                        className="h-8 px-2.5 border border-border rounded-[6px] text-[13px] font-medium text-ink w-64 max-w-full"
                      />
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-[12px] text-ink-secondary cursor-pointer">
                          <input
                            type="checkbox"
                            checked={tpl.active}
                            disabled={!canEditOperational}
                            onChange={(e) =>
                              setWaDraft((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, active: e.target.checked } : item,
                                ),
                              )
                            }
                            className="w-3.5 h-3.5 accent-primary"
                          />
                          <span>Aktif</span>
                        </label>
                        {canEditOperational && (
                          <button
                            type="button"
                            onClick={() =>
                              setWaDraft((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="h-7 px-2 border border-border bg-white hover:border-status-cancel hover:text-status-cancel rounded-[4px] text-[12px] text-ink-secondary cursor-pointer"
                          >
                            Hapus
                          </button>
                        )}
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={tpl.body}
                      disabled={!canEditOperational}
                      onChange={(e) =>
                        setWaDraft((prev) =>
                          prev.map((item, i) =>
                            i === idx ? { ...item, body: e.target.value } : item,
                          ),
                        )
                      }
                      className="w-full px-3 py-2 border border-border rounded-[6px] text-[13px] text-ink"
                    />
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Menu & Kolom per Peran */}
      {tab === 'menu_columns' && (
        <MenuColumnsEditor
          key={`${settings.menuConfig.superadmin.length}-${settings.columnConfig.superadmin.length}`}
          menuConfig={settings.menuConfig}
          columnConfig={settings.columnConfig}
          canEdit={isSuperadmin}
          actorUserId={user.id}
          onSaved={(nextMenu, nextColumn) => {
            patchSettingsLocal({ menuConfig: nextMenu, columnConfig: nextColumn });
          }}
          onFeedback={showFeedback}
        />
      )}

      {/* TAB 5: Suara Notifikasi */}
      {tab === 'sound' && (
        <section className="bg-white border border-border rounded-[6px] p-5 max-w-2xl space-y-4">
          <div>
            <h3 className="text-[14px] font-semibold text-ink">Suara Notifikasi</h3>
            <p className="text-[12px] text-ink-secondary">
              Dimainkan otomatis saat notifikasi baru masuk pada ikon lonceng di header. Status aktif
              saat ini: {effectiveSound.enabled ? 'Aktif' : 'Senyap'} · Nada {effectiveSound.preset} ·{' '}
              Volume {effectiveSound.volume}%
              {hasLocalSoundOverride ? ' (override perangkat lokal)' : ' (mengikuti default global)'}.
            </p>
          </div>

          <div className="space-y-4 text-[13px]">
            <label className="flex items-center gap-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={soundDraft.enabled}
                onChange={(e) =>
                  setSoundDraft((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="w-4 h-4 accent-primary"
              />
              <span className="font-medium text-ink">Aktifkan suara chime notifikasi</span>
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1">Pilihan Nada</label>
                <select
                  value={soundDraft.preset}
                  onChange={(e) =>
                    setSoundDraft((prev) => ({ ...prev, preset: e.target.value as SoundPreset }))
                  }
                  className="w-full h-9 px-2.5 border border-border rounded-[6px] bg-white text-ink"
                >
                  <option value="ringkas">Ringkas (1 nada lembut)</option>
                  <option value="jelas">Jelas (2 nada tegas)</option>
                  <option value="lembut">Lembut (harmoni hangat)</option>
                </select>
              </div>
              <div>
                <label className="block text-[12px] text-ink-secondary mb-1 tabular-nums">
                  Volume ({soundDraft.volume}%)
                </label>
                <input
                  type="range"
                  min={10}
                  max={100}
                  step={5}
                  value={soundDraft.volume}
                  onChange={(e) =>
                    setSoundDraft((prev) => ({ ...prev, volume: Number(e.target.value) }))
                  }
                  className="w-full accent-primary mt-2"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => playNotificationChime(soundDraft.preset, soundDraft.volume)}
              className="h-9 px-3.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Volume2 className="w-4 h-4" strokeWidth={1.75} />
              <span>Tes Suara</span>
            </button>
            <button
              type="button"
              onClick={handleSaveSoundLocal}
              className="h-9 px-3.5 border border-primary text-primary bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium cursor-pointer"
            >
              Simpan di Perangkat Ini
            </button>
            {hasLocalSoundOverride && (
              <button
                type="button"
                onClick={() => {
                  setLocalSoundOverride(null);
                  showFeedback('success', 'Kembali mengikuti suara default global.');
                }}
                className="h-9 px-3 border border-border bg-white rounded-[6px] text-[13px] text-ink-secondary cursor-pointer"
              >
                Ikuti Global
              </button>
            )}
            {canEditOperational && (
              <button
                type="button"
                disabled={savingSoundGlobal}
                onClick={() => void handleSaveSoundGlobal()}
                className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:opacity-60 text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Save className="w-4 h-4" strokeWidth={1.75} />
                <span>{savingSoundGlobal ? 'Menyimpan...' : 'Simpan Default Global'}</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* TAB 6: Tampilan */}
      {tab === 'appearance' && (
        <section className="bg-white border border-border rounded-[6px] p-5 max-w-2xl">
          <ThemePreferenceToggle idPrefix="settings" />
        </section>
      )}

      {/* TAB 7: Kelola Sesi */}
      {tab === 'sessions' && (
        <SessionPanel
          user={user}
          accessToken={accessToken}
          onSignOutAllDevices={signOutAllDevices}
          onFeedback={showFeedback}
        />
      )}

      {/* TAB 7: Kesehatan Sistem */}
      {tab === 'health' && <SystemHealthPanel />}
    </div>
  );
}
