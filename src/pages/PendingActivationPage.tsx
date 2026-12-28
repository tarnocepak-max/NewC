import { useState } from 'react';
import { LogOut, RefreshCw } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { MoraJawsBrand } from '../components/MoraJawsBrand';

export function PendingActivationPage() {
  const { user, signOut, refreshProfile } = useAuth();
  const [checking, setChecking] = useState(false);

  const handleRecheck = async () => {
    setChecking(true);
    await refreshProfile();
    setChecking(false);
  };

  return (
    <div className="min-h-[100dvh] mj-auth-wallpaper flex flex-col justify-center items-center px-4 py-8">
      <div className="w-full max-w-[420px] bg-white border border-border rounded-[6px] p-6 space-y-4">
        <div>
          <MoraJawsBrand
            variant="horizontal"
            size="gate"
            tone="light"
            reflection={false}
            animated={false}
            className="mb-1.5"
          />
          <h1 className="mt-1 text-[18px] font-semibold text-ink leading-6">
            Menunggu aktivasi
          </h1>
          <p className="mt-2 text-[13px] text-ink-secondary leading-5">
            Akun Anda sudah terdaftar namun belum diaktifkan oleh superadmin. Silakan hubungi
            superadmin untuk aktivasi peran operasional Anda.
          </p>
        </div>

        <div className="border-t border-b border-border py-3 space-y-1.5 text-[13px]">
          <div className="flex items-center justify-between gap-3">
            <span className="text-ink-muted">Email</span>
            <span className="text-ink truncate">{user?.email || '—'}</span>
          </div>
          {user?.fullName && (
            <div className="flex items-center justify-between gap-3">
              <span className="text-ink-muted">Nama</span>
              <span className="text-ink truncate">{user.fullName}</span>
            </div>
          )}
          <div className="flex items-center justify-between gap-3">
            <span className="text-ink-muted">Status akun</span>
            <span className="font-medium text-status-pending">Nonaktif · Menunggu aktivasi</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={checking}
            onClick={() => void handleRecheck()}
            className="flex-1 h-9 px-3 bg-primary hover:bg-primary-hover disabled:bg-lilac text-white text-[13px] font-medium rounded-[6px] inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checking ? 'animate-spin' : ''}`} strokeWidth={1.75} />
            <span>{checking ? 'Memeriksa...' : 'Cek Status'}</span>
          </button>
          <button
            type="button"
            onClick={() => void signOut()}
            className="h-9 px-3 border border-border bg-white hover:bg-hover text-ink-secondary text-[13px] font-medium rounded-[6px] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Keluar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
