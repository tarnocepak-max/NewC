import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { formatDateWIB } from '../lib/date';
import { normalizePhone62 } from '../lib/importWo';
import { copyTextToClipboard, fetchWorkOrders } from '../lib/workOrders';
import {
  WA_TEMPLATE_VARIABLES,
  buildWhatsAppUrl,
  createManagedWaTemplate,
  fetchManagedWaTemplates,
  logWhatsAppOpen,
  renderWaTemplate,
  saveManagedWaTemplates,
} from '../lib/whatsapp';
import type { ManagedWaTemplate, WorkOrderRow } from '../types/app';

interface WhatsAppPageProps {
  initialOrder?: WorkOrderRow | null;
}

export function WhatsAppPage({ initialOrder }: WhatsAppPageProps) {
  const { user } = useAuth();
  const canManageTemplates = user?.role === 'superadmin' || user?.role === 'dispatch';

  const [tab, setTab] = useState<'send' | 'manage'>('send');

  const [templates, setTemplates] = useState<ManagedWaTemplate[]>([]);
  const [loadingTemplates, setLoadingTemplates] = useState(true);
  const [templateError, setTemplateError] = useState<string | null>(null);

  // Send tab state
  const [selectedOrder, setSelectedOrder] = useState<WorkOrderRow | null>(initialOrder ?? null);
  const [woPickerOpen, setWoPickerOpen] = useState(false);
  const [woSearch, setWoSearch] = useState('');
  const [woResults, setWoResults] = useState<WorkOrderRow[]>([]);
  const [loadingWo, setLoadingWo] = useState(false);

  const [phoneInput, setPhoneInput] = useState('');
  const [recipientLabel, setRecipientLabel] = useState('Pelanggan');
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>('');
  const [varNama, setVarNama] = useState('');
  const [varWo, setVarWo] = useState('');
  const [varJadwal, setVarJadwal] = useState('');
  const [manualBody, setManualBody] = useState('');

  const [copied, setCopied] = useState(false);
  const [auditStatus, setAuditStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);

  // Manage CRUD tab state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formName, setFormName] = useState('');
  const [formBody, setFormBody] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [manageFeedback, setManageFeedback] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoadingTemplates(true);
    setTemplateError(null);
    const res = await fetchManagedWaTemplates();
    setTemplates(res.templates);
    setTemplateError(res.error);
    setLoadingTemplates(false);
  }, []);

  useEffect(() => {
    void loadTemplates();
  }, [loadTemplates]);

  const applyOrderFields = useCallback((order: WorkOrderRow | null) => {
    setSelectedOrder(order);
    if (!order) return;
    setVarNama(order.customerName || '');
    setVarWo(order.ticketCode || '');
    const datePart = formatDateWIB(order.scheduledAt);
    const jadwalText = [datePart !== '—' ? datePart : '', order.slotTime].filter(Boolean).join(' · ');
    setVarJadwal(jadwalText);
    const firstPhone = order.phone1 || order.phone2 || order.phone3 || '';
    if (firstPhone) {
      setPhoneInput(firstPhone);
      setRecipientLabel(order.customerName || 'Pelanggan');
    }
  }, []);

  useEffect(() => {
    if (initialOrder) {
      applyOrderFields(initialOrder);
    }
  }, [initialOrder, applyOrderFields]);

  const activeTemplates = useMemo(
    () => templates.filter((t) => t.active),
    [templates],
  );

  // Pilih otomatis template aktif pertama saat daftar dimuat
  useEffect(() => {
    if (activeTemplates.length === 0) {
      setSelectedTemplateId('');
      return;
    }
    if (!activeTemplates.some((t) => t.id === selectedTemplateId)) {
      setSelectedTemplateId(activeTemplates[0].id);
    }
  }, [activeTemplates, selectedTemplateId]);

  useEffect(() => {
    if (!woPickerOpen) return;
    let active = true;
    setLoadingWo(true);
    const timer = window.setTimeout(() => {
      void fetchWorkOrders(
        {
          search: woSearch,
          status: '',
          dateFrom: '',
          dateTo: '',
          contractor: '',
          area: '',
          slot: '',
          installer: '',
          sortBy: 'updatedAt',
          sortDir: 'desc',
          page: 1,
          pageSize: 15,
        },
      ).then((res) => {
        if (!active) return;
        setWoResults(res.rows);
        setLoadingWo(false);
      });
    }, 200);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [woPickerOpen, woSearch]);

  const selectedTemplate = useMemo(
    () => activeTemplates.find((t) => t.id === selectedTemplateId) ?? null,
    [activeTemplates, selectedTemplateId],
  );

  const finalMessage = useMemo(() => {
    if (selectedTemplate) {
      return renderWaTemplate(selectedTemplate.body, {
        nama: varNama,
        wo: varWo,
        jadwal: varJadwal,
      });
    }
    return renderWaTemplate(manualBody, {
      nama: varNama,
      wo: varWo,
      jadwal: varJadwal,
    });
  }, [selectedTemplate, manualBody, varNama, varWo, varJadwal]);

  const normalizedPhone = useMemo(
    () => (phoneInput ? normalizePhone62(phoneInput).replace(/\D/g, '') : ''),
    [phoneInput],
  );

  const waUrl = useMemo(
    () => buildWhatsAppUrl(phoneInput, finalMessage),
    [phoneInput, finalMessage],
  );

  const canOpenWhatsApp = finalMessage.trim().length > 0;

  const handleCopyMessage = async () => {
    if (!finalMessage.trim()) return;
    const ok = await copyTextToClipboard(finalMessage);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleWhatsAppClick = () => {
    setAuditStatus(null);
    void logWhatsAppOpen({
      actor: user,
      woId: selectedOrder?.id ?? null,
      woNumber: varWo || selectedOrder?.ticketCode || null,
      recipientLabel: recipientLabel || varNama || 'Manual',
      phone: phoneInput,
      templateId: selectedTemplate?.id ?? null,
      templateName: selectedTemplate?.name ?? 'Pesan Manual',
      messagePreview: finalMessage,
    }).then((res) => {
      if (res.ok) {
        setAuditStatus({
          kind: 'success',
          text: 'Aktivitas buka WhatsApp tercatat ke audit_logs.',
        });
      } else {
        setAuditStatus({
          kind: 'error',
          text: `WhatsApp dibuka, namun gagal mencatat ke audit_logs: ${res.error}`,
        });
      }
    });
  };

  // ---------- Template CRUD handlers (superadmin & dispatch only) ----------

  const resetForm = () => {
    setEditingId(null);
    setFormName('');
    setFormBody('');
    setFormActive(true);
  };

  const handleEditTemplate = (tpl: ManagedWaTemplate) => {
    setEditingId(tpl.id);
    setFormName(tpl.name);
    setFormBody(tpl.body);
    setFormActive(tpl.active);
    setManageFeedback(null);
  };

  const handleInsertVariable = (token: string) => {
    setFormBody((prev) => `${prev}${prev && !prev.endsWith(' ') && !prev.endsWith('\n') ? ' ' : ''}${token}`);
  };

  const handleSaveTemplate = async () => {
    if (!formName.trim() || !formBody.trim()) {
      setManageFeedback({ kind: 'error', text: 'Nama dan isi template wajib diisi.' });
      return;
    }

    let nextList: ManagedWaTemplate[];
    if (editingId) {
      nextList = templates.map((t) =>
        t.id === editingId
          ? { ...t, name: formName.trim(), body: formBody, active: formActive }
          : t,
      );
    } else {
      const newItem = createManagedWaTemplate({
        name: formName,
        body: formBody,
        active: formActive,
      });
      nextList = [...templates, newItem];
    }

    setSavingTemplate(true);
    setManageFeedback(null);
    const res = await saveManagedWaTemplates(nextList, user);
    setSavingTemplate(false);

    if (!res.ok) {
      setManageFeedback({ kind: 'error', text: `Gagal menyimpan template: ${res.error}` });
      return;
    }

    setTemplates(nextList);
    setManageFeedback({
      kind: 'success',
      text: editingId ? 'Template diperbarui di settings.wa_templates.' : 'Template baru ditambahkan ke settings.wa_templates.',
    });
    resetForm();
  };

  const handleToggleActive = async (tpl: ManagedWaTemplate) => {
    const nextList = templates.map((t) =>
      t.id === tpl.id ? { ...t, active: !t.active } : t,
    );
    setSavingTemplate(true);
    setManageFeedback(null);
    const res = await saveManagedWaTemplates(nextList, user);
    setSavingTemplate(false);

    if (!res.ok) {
      setManageFeedback({ kind: 'error', text: `Gagal mengubah status template: ${res.error}` });
      return;
    }
    setTemplates(nextList);
    setManageFeedback({
      kind: 'success',
      text: `Template "${tpl.name}" sekarang ${!tpl.active ? 'aktif' : 'nonaktif'}.`,
    });
  };

  const handleDeleteTemplate = async (id: string) => {
    const nextList = templates.filter((t) => t.id !== id);
    setSavingTemplate(true);
    setManageFeedback(null);
    const res = await saveManagedWaTemplates(nextList, user);
    setSavingTemplate(false);
    setConfirmDeleteId(null);

    if (!res.ok) {
      setManageFeedback({ kind: 'error', text: `Gagal menghapus template: ${res.error}` });
      return;
    }
    setTemplates(nextList);
    if (editingId === id) resetForm();
    setManageFeedback({ kind: 'success', text: 'Template berhasil dihapus.' });
  };

  const managePreviewText = useMemo(
    () =>
      renderWaTemplate(formBody || 'Halo {nama}, jadwal instalasi WO {wo} pada {jadwal}.', {
        nama: varNama || 'Budi Santoso',
        wo: varWo || 'WO-20261221-001',
        jadwal: varJadwal || '21 Des 2026 · 09:00-11:00',
      }),
    [formBody, varNama, varWo, varJadwal],
  );

  const woPhoneChoices = useMemo(() => {
    if (!selectedOrder) return [];
    const list: Array<{ label: string; phone: string }> = [];
    if (selectedOrder.phone1) list.push({ label: 'Telp 1', phone: selectedOrder.phone1 });
    if (selectedOrder.phone2) list.push({ label: 'Telp 2', phone: selectedOrder.phone2 });
    if (selectedOrder.phone3) list.push({ label: 'Telp 3', phone: selectedOrder.phone3 });
    return list;
  }, [selectedOrder]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-[16px] font-semibold text-ink">WhatsApp & Template</h2>
          <p className="text-[12px] text-ink-muted">
            Gunakan template settings.wa_templates dengan variabel {'{nama}'}, {'{wo}'}, dan {'{jadwal}'}. Setiap tautan dibuka lewat wa.me dan dicatat ke audit_logs.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadTemplates()}
          className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1.5 whitespace-nowrap self-start sm:self-auto cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Muat Ulang</span>
        </button>
      </div>

      {/* Tab Bar */}
      {canManageTemplates && (
        <div className="border-b border-border flex items-center gap-5">
          <button
            type="button"
            onClick={() => setTab('send')}
            className={`py-2 text-[13px] font-medium border-b-2 whitespace-nowrap cursor-pointer ${
              tab === 'send'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Kirim Pesan
          </button>
          <button
            type="button"
            onClick={() => setTab('manage')}
            className={`py-2 text-[13px] font-medium border-b-2 whitespace-nowrap cursor-pointer tabular-nums ${
              tab === 'manage'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Kelola Template ({templates.length})
          </button>
        </div>
      )}

      {templateError && (
        <div className="text-[12px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-3 py-2">
          Gagal membaca settings.wa_templates: {templateError}
        </div>
      )}

      {/* TAB 1: Kirim Pesan via wa.me */}
      {tab === 'send' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-start">
          <section className="border border-border bg-white rounded-[6px] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-ink">Tujuan & Variabel</h3>
              <button
                type="button"
                onClick={() => setWoPickerOpen(true)}
                className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Search className="w-3 h-3" strokeWidth={1.75} />
                <span>{selectedOrder ? 'Ganti WO' : 'Pilih dari WO'}</span>
              </button>
            </div>

            {selectedOrder && (
              <div className="border border-border bg-secondary rounded-[6px] px-3 py-2 text-[12px] flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-ink tabular-nums truncate">
                    {selectedOrder.ticketCode} · {selectedOrder.customerName || '—'}
                  </p>
                  <p className="text-ink-muted truncate">
                    {selectedOrder.area || '—'} · {formatDateWIB(selectedOrder.scheduledAt)} {selectedOrder.slotTime}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedOrder(null)}
                  aria-label="Lepas WO terpilih"
                  className="text-ink-muted hover:text-ink shrink-0 cursor-pointer"
                >
                  <X className="w-4 h-4" strokeWidth={1.75} />
                </button>
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="wa-phone" className="block text-[12px] font-medium text-ink-secondary">
                Nomor WhatsApp Tujuan
              </label>
              <input
                id="wa-phone"
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="0812xxxxxxxx atau 62812xxxxxxxx"
                className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
              />
              {woPhoneChoices.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {woPhoneChoices.map((ch) => (
                    <button
                      key={ch.label + ch.phone}
                      type="button"
                      onClick={() => {
                        setPhoneInput(ch.phone);
                        setRecipientLabel(`${selectedOrder?.customerName || 'Pelanggan'} (${ch.label})`);
                      }}
                      className="h-6 px-2 text-[11px] border border-border bg-white hover:bg-hover rounded-[5px] text-ink-secondary tabular-nums cursor-pointer"
                    >
                      {ch.label}: {ch.phone}
                    </button>
                  ))}
                </div>
              )}
              {normalizedPhone && (
                <p className="text-[11px] text-ink-muted tabular-nums">
                  Format wa.me: {normalizedPhone}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="wa-template" className="block text-[12px] font-medium text-ink-secondary">
                Template Aktif
              </label>
              {loadingTemplates ? (
                <div className="h-9 rounded-[6px] skeleton-shimmer" />
              ) : (
                <select
                  id="wa-template"
                  value={selectedTemplateId}
                  onChange={(e) => setSelectedTemplateId(e.target.value)}
                  className="w-full h-9 px-2.5 text-[13px] bg-white border border-border rounded-[6px] text-ink"
                >
                  {activeTemplates.map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                  <option value="">Pesan manual (tanpa template)</option>
                </select>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="wa-var-nama" className="block text-[11px] text-ink-muted mb-1">
                  Variabel {'{nama}'}
                </label>
                <input
                  id="wa-var-nama"
                  type="text"
                  value={varNama}
                  onChange={(e) => setVarNama(e.target.value)}
                  placeholder="Nama pelanggan"
                  className="w-full h-8 px-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink"
                />
              </div>
              <div>
                <label htmlFor="wa-var-wo" className="block text-[11px] text-ink-muted mb-1">
                  Variabel {'{wo}'}
                </label>
                <input
                  id="wa-var-wo"
                  type="text"
                  value={varWo}
                  onChange={(e) => setVarWo(e.target.value)}
                  placeholder="Nomor WO"
                  className="w-full h-8 px-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="wa-var-jadwal" className="block text-[11px] text-ink-muted mb-1">
                  Variabel {'{jadwal}'}
                </label>
                <input
                  id="wa-var-jadwal"
                  type="text"
                  value={varJadwal}
                  onChange={(e) => setVarJadwal(e.target.value)}
                  placeholder="Tanggal & slot"
                  className="w-full h-8 px-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink"
                />
              </div>
            </div>

            {!selectedTemplate && (
              <div className="space-y-1">
                <label htmlFor="wa-manual-body" className="block text-[12px] font-medium text-ink-secondary">
                  Isi Pesan Manual
                </label>
                <textarea
                  id="wa-manual-body"
                  rows={4}
                  value={manualBody}
                  onChange={(e) => setManualBody(e.target.value)}
                  placeholder="Halo {nama}, kami akan melakukan instalasi untuk WO {wo} pada {jadwal}."
                  className="w-full px-2.5 py-2 text-[13px] bg-white border border-border rounded-[6px] text-ink resize-y"
                />
              </div>
            )}
          </section>

          {/* Pratinjau & Aksi Buka wa.me */}
          <section className="border border-border bg-white rounded-[6px] p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[13px] font-semibold text-ink">Pratinjau Pesan</h3>
              <button
                type="button"
                disabled={!canOpenWhatsApp}
                onClick={() => void handleCopyMessage()}
                className="h-7 px-2.5 border border-border bg-white hover:bg-hover disabled:opacity-50 rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-status-done" strokeWidth={1.75} /> : <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />}
                <span>{copied ? 'Tersalin' : 'Salin Teks'}</span>
              </button>
            </div>

            <div className="border border-border bg-secondary rounded-[6px] p-3.5 min-h-[160px] text-[13px] text-ink whitespace-pre-wrap break-words">
              {finalMessage.trim() || 'Pratinjau pesan akan tampil di sini.'}
            </div>

            {auditStatus && (
              <div
                className={`text-[12px] border rounded-[6px] px-3 py-2 ${
                  auditStatus.kind === 'success'
                    ? 'bg-status-done-bg border-status-done-border text-status-done'
                    : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
                }`}
              >
                {auditStatus.text}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2">
              {canOpenWhatsApp ? (
                <a
                  href={waUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={handleWhatsAppClick}
                  className="h-9 px-4 bg-status-done hover:bg-status-done text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <span>Buka WhatsApp (wa.me)</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                </a>
              ) : (
                <button
                  type="button"
                  disabled
                  className="h-9 px-4 bg-status-done opacity-50 text-white rounded-[6px] text-[13px] font-medium inline-flex items-center gap-2 cursor-not-allowed"
                >
                  <span>Buka WhatsApp (wa.me)</span>
                  <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {/* TAB 2: Editor CRUD Template (superadmin & dispatch only) */}
      {tab === 'manage' && canManageTemplates && (
        <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] gap-4 items-start">
          {/* Daftar Template */}
          <section className="neu-panel-light overflow-hidden">
            <div className="px-4 py-3 border-b-[1.5px] border-[var(--neu-border)] flex items-center justify-between gap-2 bg-[var(--neu-surface-header)]">
              <h3 className="text-[13px] font-semibold text-ink">
                Daftar Template (settings.wa_templates)
              </h3>
              <button
                type="button"
                onClick={resetForm}
                className="h-7 px-2.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
                <span>Template Baru</span>
              </button>
            </div>

            {manageFeedback && (
              <div
                className={`mx-4 mt-3 text-[12px] border rounded-[6px] px-3 py-2 ${
                  manageFeedback.kind === 'success'
                    ? 'bg-status-done-bg border-status-done-border text-status-done'
                    : 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
                }`}
              >
                {manageFeedback.text}
              </div>
            )}

            {loadingTemplates ? (
              <div className="p-6 text-center text-[13px] text-ink-muted">Memuat template...</div>
            ) : templates.length === 0 ? (
              <div className="p-8 text-center text-[13px] text-ink-muted">
                Belum ada template WhatsApp. Buat template pertama di panel kanan.
              </div>
            ) : (
              <div className="neu-list-light">
                {templates.map((tpl) => (
                  <div key={tpl.id} className="p-4 space-y-2 hover:bg-[var(--neu-surface-hover)]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[13px] font-semibold text-ink truncate">
                          {tpl.name}
                        </span>
                        <span className="text-border" aria-hidden="true">·</span>
                        <span
                          className={`text-[11px] font-medium ${
                            tpl.active ? 'text-status-done' : 'text-ink-muted'
                          }`}
                        >
                          {tpl.active ? 'Aktif' : 'Nonaktif'}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          disabled={savingTemplate}
                          onClick={() => void handleToggleActive(tpl)}
                          className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[6px] text-[11px] font-medium text-ink-secondary cursor-pointer"
                        >
                          {tpl.active ? 'Nonaktifkan' : 'Aktifkan'}
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditTemplate(tpl)}
                          aria-label={`Edit template ${tpl.name}`}
                          className="h-7 px-2 border border-border bg-white hover:bg-hover rounded-[6px] text-[11px] text-ink-secondary inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" strokeWidth={1.75} />
                          <span>Edit</span>
                        </button>
                        {confirmDeleteId === tpl.id ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              disabled={savingTemplate}
                              onClick={() => void handleDeleteTemplate(tpl.id)}
                              className="h-7 px-2 bg-status-cancel text-white rounded-[6px] text-[11px] font-medium cursor-pointer"
                            >
                              Ya, Hapus
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-7 px-2 border border-border bg-white rounded-[6px] text-[11px] text-ink-secondary cursor-pointer"
                            >
                              Batal
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(tpl.id)}
                            aria-label={`Hapus template ${tpl.name}`}
                            className="h-7 w-7 border border-border bg-white hover:bg-status-cancel-bg hover:text-status-cancel rounded-[6px] inline-flex items-center justify-center text-ink-muted cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-[12px] text-ink-secondary whitespace-pre-wrap break-words">
                      {tpl.body}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Form Tambah / Edit Template */}
          <section className="border border-border bg-white rounded-[6px] p-4 space-y-3">
            <h3 className="text-[13px] font-semibold text-ink">
              {editingId ? 'Edit Template' : 'Tambah Template Baru'}
            </h3>

            <div className="space-y-1">
              <label htmlFor="tpl-name" className="block text-[12px] font-medium text-ink-secondary">
                Nama Template
              </label>
              <input
                id="tpl-name"
                type="text"
                value={formName}
                onChange={(e) => setFormName(e.target.value)}
                placeholder="Mis. Konfirmasi Jadwal Instalasi"
                className="w-full h-8 px-2.5 text-[12px] bg-white border border-border rounded-[6px] text-ink"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="tpl-body" className="block text-[12px] font-medium text-ink-secondary">
                  Isi Pesan
                </label>
                <div className="flex items-center gap-1">
                  {WA_TEMPLATE_VARIABLES.map((v) => (
                    <button
                      key={v.token}
                      type="button"
                      onClick={() => handleInsertVariable(v.token)}
                      className="h-6 px-1.5 border border-border bg-secondary hover:bg-secondary hover:text-primary rounded-[5px] text-[11px] font-mono cursor-pointer"
                    >
                      {v.token}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                id="tpl-body"
                rows={5}
                value={formBody}
                onChange={(e) => setFormBody(e.target.value)}
                placeholder="Halo {nama}, tim teknisi akan mengunjungi lokasi Anda untuk WO {wo} pada jadwal {jadwal}."
                className="w-full px-2.5 py-2 text-[12px] bg-white border border-border rounded-[6px] text-ink resize-y"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-[12px] text-ink-secondary cursor-pointer">
              <input
                type="checkbox"
                checked={formActive}
                onChange={(e) => setFormActive(e.target.checked)}
                className="accent-primary"
              />
              <span>Aktif (dapat dipilih semua peran)</span>
            </label>

            <div className="space-y-1 pt-2 border-t border-border">
              <p className="text-[11px] font-medium text-ink-muted">Pratinjau Contoh</p>
              <div className="border border-border bg-secondary rounded-[6px] p-2.5 text-[12px] text-ink whitespace-pre-wrap break-words">
                {managePreviewText}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[12px] font-medium text-ink-secondary cursor-pointer"
                >
                  Batal Edit
                </button>
              )}
              <button
                type="button"
                disabled={savingTemplate}
                onClick={() => void handleSaveTemplate()}
                className="h-8 px-3 bg-primary hover:bg-primary-hover disabled:opacity-50 text-white rounded-[6px] text-[12px] font-medium cursor-pointer"
              >
                {savingTemplate ? 'Menyimpan...' : editingId ? 'Simpan Perubahan' : 'Simpan Template'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Modal Pilih WO */}
      {woPickerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Pilih Work Order"
          className="fixed inset-0 z-modal bg-black/30 flex items-center justify-center p-4"
          onClick={() => setWoPickerOpen(false)}
        >
          <div
            className="w-full max-w-lg bg-white border border-border rounded-[6px] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <h3 className="text-[14px] font-semibold text-ink">Pilih Work Order</h3>
              <button
                type="button"
                onClick={() => setWoPickerOpen(false)}
                aria-label="Tutup dialog"
                className="w-7 h-7 inline-flex items-center justify-center border border-border rounded-[6px] text-ink-secondary cursor-pointer"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            <div className="p-3 border-b border-border">
              <input
                type="text"
                autoFocus
                value={woSearch}
                onChange={(e) => setWoSearch(e.target.value)}
                placeholder="Cari nomor WO atau nama pelanggan..."
                className="mj-search-morph w-full h-8 px-2.5 text-[12px] border border-border rounded-[6px] text-ink"
              />
            </div>
            <div className="max-h-[320px] overflow-y-auto divide-y divide-border">
              {loadingWo ? (
                <div className="p-6 text-center text-[12px] text-ink-muted">Mencari Work Order...</div>
              ) : woResults.length === 0 ? (
                <div className="p-6 text-center text-[12px] text-ink-muted">Tidak ada Work Order ditemukan.</div>
              ) : (
                woResults.map((wo) => (
                  <button
                    key={wo.id}
                    type="button"
                    onClick={() => {
                      applyOrderFields(wo);
                      setWoPickerOpen(false);
                    }}
                    className="w-full text-left px-4 py-2.5 hover:bg-hover cursor-pointer"
                  >
                    <p className="text-[13px] font-semibold text-ink tabular-nums">
                      {wo.ticketCode} · {wo.customerName || '—'}
                    </p>
                    <p className="text-[12px] text-ink-muted truncate tabular-nums">
                      {[wo.phone1, wo.area, formatDateWIB(wo.scheduledAt), wo.slotTime].filter(Boolean).join(' · ')}
                    </p>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
