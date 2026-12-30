import { useEffect, useState, type FormEvent } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { getTodayIsoWIB } from '../lib/date';
import { normalizePhone62 } from '../lib/importWo';
import {
  STREET_ALT_LABEL,
  STREET_ALT_MAX_LENGTH,
  buildWorkOrderSummary,
  copyTextToClipboard,
  createSamedayWorkOrder,
  fetchContractorsDirectory,
} from '../lib/workOrders';
import type { ContractorRecord, SamedayWoInput, WorkOrderRow } from '../types/app';

interface FormSamedayPageProps {
  onNavigate?: (path: string) => void;
}

const SLOT_SUGGESTIONS = ['08:00-11:00', '09:00-12:00', '11:00-14:00', '13:00-16:00', '16:00-19:00'];

function createInitialForm(): SamedayWoInput {
  return {
    wo_number: '',
    appointment_date: getTodayIsoWIB(),
    slot_time: '',
    customer_id: '',
    customer_name: '',
    phone1: '',
    phone2: '',
    phone3: '',
    contractor_id: '',
    contractor: '',
    area: '',
    street: '',
    street_alt: '',
    cluster_name: '',
    fdt_code: '',
    fat_code: '',
    category: '',
  };
}

export function FormSamedayPage({ onNavigate }: FormSamedayPageProps) {
  const { user } = useAuth();
  const [form, setForm] = useState<SamedayWoInput>(() => createInitialForm());
  const [contractors, setContractors] = useState<ContractorRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [createdOrder, setCreatedOrder] = useState<WorkOrderRow | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchContractorsDirectory().then((res) => {
      if (!active) return;
      if (res.error) {
        setError(res.error);
        return;
      }
      setContractors(res.items);
    });
    return () => {
      active = false;
    };
  }, []);

  if (user?.role !== 'dispatch') {
    return (
      <section className="bg-white border border-border rounded-[6px] p-6 max-w-2xl">
        <h2 className="text-[15px] font-semibold text-ink mb-1">
          Akses Dibatasi
        </h2>
        <p className="text-[13px] text-ink-secondary">
          Form Sameday hanya dapat diakses dan dikirim oleh pengguna dengan peran{' '}
          <span className="font-medium text-ink">dispatch</span>.
        </p>
      </section>
    );
  }

  const updateField = <K extends keyof SamedayWoInput>(key: K, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const woNumber = form.wo_number.trim();
    const customerName = form.customer_name.trim();
    const appointmentDate = form.appointment_date.trim();

    if (!woNumber) {
      setError('WO Number wajib diisi.');
      return;
    }
    if (!appointmentDate) {
      setError('Tanggal jadwal (appointment_date) wajib diisi.');
      return;
    }
    if (!customerName) {
      setError('Nama pelanggan wajib diisi.');
      return;
    }

    for (const [label, val] of [
      ['Telepon 1', form.phone1],
      ['Telepon 2', form.phone2],
      ['Telepon 3', form.phone3],
    ] as const) {
      if (val.trim()) {
        const normalized = normalizePhone62(val);
        if (!normalized || normalized.length < 9 || normalized.length > 16) {
          setError(`Format ${label} tidak valid (${val}).`);
          return;
        }
      }
    }

    setError(null);
    setSubmitting(true);
    const res = await createSamedayWorkOrder(form);
    setSubmitting(false);

    if (!res.ok) {
      setError(res.error || 'Gagal menyimpan WO Sameday.');
      return;
    }

    setCreatedOrder(res.row);
    setCopied(false);
    setForm(createInitialForm());
  };

  const handleCopySummary = async () => {
    if (!createdOrder) return;
    const ok = await copyTextToClipboard(buildWorkOrderSummary(createdOrder));
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    }
  };

  return (
    <div className="space-y-4 max-w-4xl">
      {createdOrder && (
        <section className="bg-status-done-bg border border-status-done-border rounded-[6px] p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-[14px] font-semibold text-status-done">
              Tiket Sameday berhasil dibuat
            </h2>
            <p className="text-[13px] text-status-done tabular-nums">
              {createdOrder.ticketCode} · {createdOrder.customerName || '—'} · source: sameday
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopySummary()}
              className="h-8 px-3 border border-status-done-border bg-white hover:bg-status-done-bg rounded-[6px] text-[13px] font-medium text-status-done inline-flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Tersalin</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
                  <span>Salin Ringkasan WO</span>
                </>
              )}
            </button>
            {onNavigate && (
              <button
                type="button"
                onClick={() => onNavigate('/tiket-wo')}
                className="h-8 px-3 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink cursor-pointer"
              >
                Lihat Tiket WO
              </button>
            )}
            <button
              type="button"
              onClick={() => setCreatedOrder(null)}
              className="h-8 px-3 bg-status-done hover:bg-status-done rounded-[6px] text-[13px] font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" strokeWidth={1.75} />
              <span>Input Baru</span>
            </button>
          </div>
        </section>
      )}

      <section className="bg-white border border-border rounded-[6px]">
        <div className="px-4 py-3 border-b border-border flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-[14px] font-semibold text-ink">
              Input Work Order Sameday
            </h2>
            <p className="text-[12px] text-ink-muted mt-0.5">
              Peran: dispatch · Disimpan ke tabel work_orders dengan source = sameday
            </p>
          </div>
          <span className="text-[12px] text-ink-secondary tabular-nums">
            Hari ini (WIB): {getTodayIsoWIB()}
          </span>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="p-4 space-y-5">
          {error && (
            <div className="text-[13px] text-status-cancel bg-status-cancel-bg border border-status-cancel-border rounded-[6px] px-3 py-2">
              {error}
            </div>
          )}

          {/* Bagian Jadwal & Tiket */}
          <div className="space-y-3">
            <h3 className="text-[12px] font-semibold text-ink-muted">
              Informasi Tiket & Jadwal
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label htmlFor="sd-wo" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  WO Number *
                </label>
                <input
                  id="sd-wo"
                  type="text"
                  required
                  value={form.wo_number}
                  onChange={(e) => updateField('wo_number', e.target.value)}
                  placeholder="Contoh: WO-20261221-001"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="sd-date" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Appointment Date (WIB) *
                </label>
                <input
                  id="sd-date"
                  type="date"
                  required
                  value={form.appointment_date}
                  onChange={(e) => updateField('appointment_date', e.target.value)}
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="sd-slot" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Slot Time
                </label>
                <input
                  id="sd-slot"
                  list="sd-slot-options"
                  type="text"
                  value={form.slot_time}
                  onChange={(e) => updateField('slot_time', e.target.value)}
                  placeholder="09:00-12:00"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
                <datalist id="sd-slot-options">
                  {SLOT_SUGGESTIONS.map((slot) => (
                    <option key={slot} value={slot} />
                  ))}
                </datalist>
              </div>

              <div>
                <label htmlFor="sd-category" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Kategori Tiket
                </label>
                <input
                  id="sd-category"
                  type="text"
                  value={form.category}
                  onChange={(e) => updateField('category', e.target.value)}
                  placeholder="Contoh: Installation"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px]"
                />
              </div>
            </div>
          </div>

          {/* Bagian Pelanggan */}
          <div className="space-y-3 pt-2 border-t border-border">
            <h3 className="text-[12px] font-semibold text-ink-muted">
              Data Pelanggan & Kontak
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div className="sm:col-span-2 lg:col-span-2">
                <label htmlFor="sd-name" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Nama Pelanggan *
                </label>
                <input
                  id="sd-name"
                  type="text"
                  required
                  value={form.customer_name}
                  onChange={(e) => updateField('customer_name', e.target.value)}
                  placeholder="Nama lengkap pelanggan"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px]"
                />
              </div>

              <div>
                <label htmlFor="sd-cust-id" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  ID Pelanggan
                </label>
                <input
                  id="sd-cust-id"
                  type="text"
                  value={form.customer_id}
                  onChange={(e) => updateField('customer_id', e.target.value)}
                  placeholder="Opsional"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="sd-phone1" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Telepon 1
                </label>
                <input
                  id="sd-phone1"
                  type="tel"
                  value={form.phone1}
                  onChange={(e) => updateField('phone1', e.target.value)}
                  placeholder="08xx / 628xx"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="sd-phone2" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Telepon 2
                </label>
                <input
                  id="sd-phone2"
                  type="tel"
                  value={form.phone2}
                  onChange={(e) => updateField('phone2', e.target.value)}
                  placeholder="Opsional"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="sd-phone3" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Telepon 3
                </label>
                <input
                  id="sd-phone3"
                  type="tel"
                  value={form.phone3}
                  onChange={(e) => updateField('phone3', e.target.value)}
                  placeholder="Opsional"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>
            </div>
          </div>

          {/* Bagian Lokasi & Penugasan */}
          <div className="space-y-3 pt-2 border-t border-border">
            <h3 className="text-[12px] font-semibold text-ink-muted">
              Lokasi, Jaringan & Kontraktor
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label htmlFor="sd-contractor" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Kontraktor
                </label>
                <select
                  id="sd-contractor"
                  value={form.contractor_id ?? ''}
                  onChange={(e) => {
                    const selectedId = e.target.value;
                    const match = contractors.find((c) => c.id === selectedId);
                    setForm((prev) => ({
                      ...prev,
                      contractor_id: selectedId,
                      contractor: match?.name ?? '',
                    }));
                  }}
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px]"
                >
                  <option value="">Pilih kontraktor (opsional)</option>
                  {contractors.map((ct) => (
                    <option key={ct.id} value={ct.id}>
                      {ct.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sd-area" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Area
                </label>
                <input
                  id="sd-area"
                  type="text"
                  value={form.area}
                  onChange={(e) => updateField('area', e.target.value)}
                  placeholder="Nama area"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px]"
                />
              </div>

              <div>
                <label htmlFor="sd-cluster" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Cluster
                </label>
                <input
                  id="sd-cluster"
                  type="text"
                  value={form.cluster_name}
                  onChange={(e) => updateField('cluster_name', e.target.value)}
                  placeholder="Opsional"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-2">
                <label htmlFor="sd-street" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  Alamat Utama
                </label>
                <input
                  id="sd-street"
                  type="text"
                  value={form.street}
                  onChange={(e) => updateField('street', e.target.value)}
                  placeholder="Nama jalan, nomor rumah, RT/RW"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px]"
                />
              </div>

              <div className="sm:col-span-2 lg:col-span-3">
                <label htmlFor="sd-street-alt" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  {STREET_ALT_LABEL} <span className="font-normal text-ink-muted">(opsional)</span>
                </label>
                <textarea
                  id="sd-street-alt"
                  rows={3}
                  maxLength={STREET_ALT_MAX_LENGTH}
                  value={form.street_alt}
                  onChange={(e) => updateField('street_alt', e.target.value)}
                  placeholder="Contoh: Gedung, nama jalan tambahan, nomor rumah, patokan lokasi, titik masuk, atau petunjuk menemukan pelanggan"
                  className="neu-input w-full min-h-[84px] py-2 px-2.5 text-[13px] leading-relaxed resize-y"
                />
                <p className="mt-1 text-[11px] text-ink-muted">
                  Terpisah dari Alamat Utama dan tidak akan menimpa data alamat pelanggan.
                </p>
              </div>

              <div>
                <label htmlFor="sd-fdt" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  FDT Code
                </label>
                <input
                  id="sd-fdt"
                  type="text"
                  value={form.fdt_code}
                  onChange={(e) => updateField('fdt_code', e.target.value)}
                  placeholder="Opsional"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>

              <div>
                <label htmlFor="sd-fat" className="block text-[12px] font-medium text-ink-secondary mb-1">
                  FAT Code
                </label>
                <input
                  id="sd-fat"
                  type="text"
                  value={form.fat_code}
                  onChange={(e) => updateField('fat_code', e.target.value)}
                  placeholder="Opsional"
                  className="neu-input w-full min-h-[44px] sm:min-h-[38px] px-2.5 text-[13px] tabular-nums"
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
            <p className="text-[12px] text-ink-muted">
              Nomor telepon otomatis dinormalisasi ke format 62 saat disimpan.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setForm(createInitialForm());
                  setError(null);
                }}
                className="h-9 px-3.5 border border-border bg-white hover:bg-hover rounded-[6px] text-[13px] font-medium text-ink-secondary cursor-pointer"
              >
                Reset
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="h-9 px-4 bg-primary hover:bg-primary-hover disabled:opacity-50 disabled:cursor-not-allowed rounded-[6px] text-[13px] font-medium text-white cursor-pointer"
              >
                {submitting ? 'Menyimpan...' : 'Simpan WO Sameday'}
              </button>
            </div>
          </div>
        </form>
      </section>
    </div>
  );
}
