import { useState } from 'react';
import { RefreshCw, Trash2, WifiOff } from 'lucide-react';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import { formatDateTimeWIB } from '../../lib/date';
import { discardQueuedReport, discardQueuedUpload } from '../../lib/installerOps';
import { Badge, Button } from '../ui';

export function SyncStatusBanner() {
  const { isOnline, syncSnapshot, pendingCount, triggerSync } = useInstallerRuntime();
  const [expanded, setExpanded] = useState(false);

  if (isOnline && pendingCount === 0 && !syncSnapshot.syncing) {
    return null;
  }

  return (
    <section
      aria-label="Status Sinkronisasi Offline"
      className={`border rounded-[14px] p-3.5 text-[13px] space-y-2.5 shadow-[var(--shadow-tactile-card)] ${
        !isOnline
          ? 'bg-status-pending-bg border-status-pending-border text-status-pending'
          : syncSnapshot.lastError
            ? 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
            : 'bg-secondary border-lilac-soft text-deep'
      }`}
    >
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <div className="min-w-0 flex items-center gap-2.5 flex-1">
          {!isOnline && <WifiOff className="w-4 h-4 shrink-0" strokeWidth={1.75} />}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-display font-semibold truncate">
                {!isOnline
                  ? 'Sedang offline'
                  : syncSnapshot.syncing
                    ? 'Menyinkronkan antrean...'
                    : `${pendingCount} item menunggu sinkron`}
              </p>
              <Badge
                variant={
                  !isOnline
                    ? 'neon-danger'
                    : syncSnapshot.syncing
                      ? 'neon-progress'
                      : syncSnapshot.lastError
                        ? 'neon-danger'
                        : 'neon-pending'
                }
                dot={isOnline && (syncSnapshot.syncing || (!syncSnapshot.lastError && pendingCount > 0))}
                size="compact"
              >
                {!isOnline
                  ? 'Offline'
                  : syncSnapshot.syncing
                    ? 'Syncing'
                    : syncSnapshot.lastError
                      ? 'Error'
                      : 'Antrean'}
              </Badge>
            </div>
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
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setExpanded((prev) => !prev)}
            >
              {expanded ? 'Tutup' : 'Detail'}
            </Button>
          )}
          {pendingCount > 0 && isOnline && (
            <Button
              variant="primary"
              size="sm"
              loading={syncSnapshot.syncing}
              onClick={() => void triggerSync()}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
            >
              Kirim Ulang
            </Button>
          )}
        </div>
      </div>

      {expanded && pendingCount > 0 && (
        <div className="border-t border-current/15 pt-2.5 space-y-2 text-[12px]">
          {syncSnapshot.uploads.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 bg-surface/90 border border-border rounded-[10px] px-3 py-2.5 text-ink"
            >
              <div className="min-w-0">
                <p className="font-semibold truncate">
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
              <Button
                variant="ghost"
                size="icon"
                aria-label="Hapus item antrean"
                onClick={() => void discardQueuedUpload(item.id)}
                className="text-ink-muted hover:text-status-cancel shrink-0"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              </Button>
            </div>
          ))}

          {syncSnapshot.reports.map((item) => (
            <div
              key={item.id}
              className="flex items-start justify-between gap-2 bg-surface/90 border border-border rounded-[10px] px-3 py-2.5 text-ink"
            >
              <div className="min-w-0">
                <p className="font-semibold truncate">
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
              <Button
                variant="ghost"
                size="icon"
                aria-label="Hapus laporan antrean"
                onClick={() => void discardQueuedReport(item.id)}
                className="text-ink-muted hover:text-status-cancel shrink-0"
              >
                <Trash2 className="w-4 h-4" strokeWidth={1.75} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
