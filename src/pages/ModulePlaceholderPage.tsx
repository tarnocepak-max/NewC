import type { MenuItem } from '../types/app';

interface ModulePlaceholderPageProps {
  menu: MenuItem;
}

export function ModulePlaceholderPage({ menu }: ModulePlaceholderPageProps) {
  return (
    <section className="bg-white border border-border rounded-[6px] p-5 space-y-2">
      <h2 className="text-[14px] font-semibold text-ink">{menu.label}</h2>
      <p className="text-[13px] text-ink-secondary max-w-2xl">{menu.description}</p>
      <p className="text-[13px] text-ink-muted pt-2 border-t border-border">
        Modul ini disiapkan pada kerangka navigasi tahap fondasi dan akan dihubungkan ke tabel serta
        RPC Supabase pada tahap berikutnya setelah skema SQL Anda diterima.
      </p>
    </section>
  );
}
