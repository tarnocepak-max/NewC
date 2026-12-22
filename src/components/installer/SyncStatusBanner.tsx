import { useState } from 'react';
import { RefreshCw, Trash2, WifiOff } from 'lucide-react';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import { formatDateTimeWIB } from '../../lib/date';
import { discardQueuedReport, discardQueuedUpload } from '../../lib/installerOps';

export function SyncStatusBanner() {
  const { isOnline, syncSnapshot, pendingCount, triggerSync } = useInstallerRuntime();
  const [expanded, setExpanded] = useState(false);

  if (isOnline && pendingCount === 0 && !syncSnapshot.syncing) {
    return null;
  }

  return (
    <section
      aria-label="Status Sinkronisasi Offline"
      className={`border rounded-[6px] p-3 text-[13px] space-y-2 ${
        !isOnline
          ? 'bg-status-pending-bg border-status-pending-border text-status-pending'
          : syncSnapshot.lastError
            ? 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
            : 'bg-secondary border-lilac-soft text-deep'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2">
          {!isOnline && <WifiOff className="w-4 h-4 shrink-0" strokeWidth={1.75} />}
          <div className="min-w-0">
            <p className="font-medium truncate">
              {!isOnline
                ? 'Sedang offline'
                : syncSnapshot.syncing
                  ? 'Menyinkronkan antrean...'
                  : `${pendingCount} item menunggu sinkron`}
            </p>
            <p className="text-[12px] opacity-90 tabular-nums">
              {syncSnapshot.uploads.length} foto/berkas · {syncSnapshot.reports.length} laporan
              {syncSnapshot.lastSyncAt
                ? ` · Terakhir ${formatDateTimeWIB(syncSnapshot.lastSyncAt)}`
                : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {pendingCount > 0 && (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="min-h-[36px] px-2.5 rounded-[6px] border border-current/25 bg-white/70 text-[12px] font-medium cursor-pointer whitespace-nowrap"
            >
              {expanded ? 'Tutup' : 'Detail'}
            </button>
          )}
          {pendingCount > 0 && isOnline && (
            <button
              type="button"
              disabled={syncSnapshot.syncing}
              onClick={() => void triggerSync()}
              className="min-h-[36px] px-2.5 rounded-[6px] bg-primary hover:bg-primary-hover disabled:opacity-50 text-white text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${syncSnapshot.syncing ? 'animate-spin' : ''}`}
                strokeWidth={1.75}
              />
              <span>Kirim Ulang</span>
            </button>
          )}
        </div>
      </div>

      {expanded && pendingCount > 0 && (
        <div className="border-t border-current/15 pt-2 space-y-1.5 text-[12px]">
          {syncSnapshot.uploads.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 bg-white/80 rounded-[6px] px-2.5 py-2 text-ink"
            >
              <div className="min-w-0">
                <p className="font-medium truncate">
                  {item.itemType === 'signature'
                    ? `Tanda Tangan · WO ${item.woNumber}`
                    : `${item.slot || 'Foto'} · WO ${item.woNumber}`}
                </p>
                <p className="text-ink-secondary tabular-nums">
                  {item.status === 'uploading'
                    ? 'Mengunggah...'
                    : item.status === 'error'
                      ? `Gagal (${item.attempts}x): ${item.lastError || 'Coba ulang'}`
                      : 'Menunggu koneksi'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Hapus item antrean"
                onClick={() => void discardQueuedUpload(item.id)}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-ink-muted hover:text-status-cancel cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          ))}

          {syncSnapshot.reports.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 bg-white/80 rounded-[6px] px-2.5 py-2 text-ink"
            >
              <div className="min-w-0">
                <p className="font-medium truncate">
                  Laporan ({item.pResult}) · WO {item.woNumber}
                </p>
                <p className="text-ink-secondary tabular-nums">
                  {item.status === 'uploading'
                    ? 'Mengirim laporan...'
                    : item.status === 'error'
                      ? `Gagal (${item.attempts}x): ${item.lastError || 'Coba ulang'}`
                      : item.dependsOnUploadIds.length > 0
                        ? 'Menunggu foto selesai terunggah'
                        : 'Menunggu koneksi'}
                </p>
              </div>
              <button
                type="button"
                aria-label="Hapus laporan antrean"
                onClick={() => void discardQueuedReport(item.id)}
                className="min-w-[32px] min-h-[32px] flex items-center justify-center text-ink-muted hover:text-status-cancel cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
