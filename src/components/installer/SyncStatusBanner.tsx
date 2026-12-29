import { useState } from 'react';
import { CheckCircle2, RefreshCw, Trash2, WifiOff } from 'lucide-react';
import { useInstallerRuntime } from '../../context/InstallerRuntimeContext';
import {
  getQueueStatusLabel,
  useOfflineSyncFeedback,
} from '../../context/OfflineSyncFeedbackContext';
import { formatDateTimeWIB } from '../../lib/date';
import { discardQueuedReport, discardQueuedUpload } from '../../lib/installerOps';
import { Badge, Button } from '../ui';

export function SyncStatusBanner() {
  const { isOnline, syncSnapshot, pendingCount, triggerSync } = useInstallerRuntime();
  const { recentlySent, markDiscarded } = useOfflineSyncFeedback();
  const [expanded, setExpanded] = useState(false);

  const hasRecentlySent = recentlySent.length > 0;
  if (isOnline && pendingCount === 0 && !syncSnapshot.syncing && !hasRecentlySent) {
    return null;
  }

  const allSentOnly = isOnline && pendingCount === 0 && !syncSnapshot.syncing && hasRecentlySent;

  return (
    <section
      aria-label="Status Sinkronisasi Offline"
      className={`border rounded-[14px] p-3.5 text-[13px] space-y-2.5 shadow-[var(--shadow-tactile-card)] ${
        allSentOnly
          ? 'bg-status-done-bg border-status-done-border text-status-done'
          : !isOnline
            ? 'bg-status-pending-bg border-status-pending-border text-status-pending'
            : syncSnapshot.lastError
              ? 'bg-status-cancel-bg border-status-cancel-border text-status-cancel'
              : 'bg-secondary border-lilac-soft text-deep'
      }`}
    >
      <div className="flex items-center justify-between gap-2.5 flex-wrap">
        <div className="min-w-0 flex items-center gap-2.5 flex-1">
          {!isOnline && <WifiOff className="w-4 h-4 shrink-0" strokeWidth={1.75} />}
          {allSentOnly && (
            <CheckCircle2
              className="w-4.5 h-4.5 shrink-0 success-mark-pop"
              strokeWidth={2}
              aria-hidden="true"
            />
          )}
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <p className="font-display font-semibold truncate">
                {allSentOnly
                  ? `${recentlySent.length} item berhasil dikirim`
                  : !isOnline
                    ? 'Sedang offline'
                    : syncSnapshot.syncing
                      ? 'Mengirim antrean…'
                      : `${pendingCount} item menunggu sinkron`}
              </p>
              <Badge
                variant={
                  allSentOnly
                    ? 'neon-success'
                    : !isOnline
                      ? 'neon-danger'
                      : syncSnapshot.syncing
                        ? 'neon-progress'
                        : syncSnapshot.lastError
                          ? 'neon-danger'
                          : 'neon-pending'
                }
                dot={
                  isOnline &&
                  !allSentOnly &&
                  (syncSnapshot.syncing || (!syncSnapshot.lastError && pendingCount > 0))
                }
                size="compact"
              >
                {allSentOnly
                  ? 'Terkirim'
                  : !isOnline
                    ? 'Offline'
                    : syncSnapshot.syncing
                      ? 'Mengirim'
                      : syncSnapshot.lastError
                        ? 'Gagal'
                        : 'Menunggu'}
              </Badge>
            </div>
            <p className="text-[12px] opacity-90 tabular-nums">
              {allSentOnly
                ? recentlySent.map((item) => item.label).join(' · ')
                : `${syncSnapshot.uploads.length} foto/berkas · ${syncSnapshot.reports.length} laporan${
                    syncSnapshot.lastSyncAt
                      ? ` · Terakhir ${formatDateTimeWIB(syncSnapshot.lastSyncAt)}`
                      : ''
                  }`}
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
              liquidGlass
              size="sm"
              loading={syncSnapshot.syncing}
              loadingText="Mengirim…"
              onClick={() => void triggerSync()}
              leftIcon={<RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />}
            >
              Kirim Ulang
            </Button>
          )}
        </div>
      </div>

      {expanded && (pendingCount > 0 || hasRecentlySent) && (
        <div className="border-t border-current/15 pt-2.5 space-y-2 text-[12px]">
          {recentlySent.map((item) => (
            <div
              key={`sent-${item.id}`}
              className="success-mark-pop flex items-center justify-between gap-2 bg-surface/90 border border-status-done-border rounded-[10px] px-3 py-2.5 text-ink"
            >
              <div className="min-w-0">
                <p className="font-semibold truncate">{item.label}</p>
                <p className="text-status-done text-[11.5px] font-medium">
                  Berhasil dikirim ke server
                </p>
              </div>
              <Badge variant="neon-success" size="compact">
                Terkirim
              </Badge>
            </div>
          ))}

          {syncSnapshot.uploads.map((item) => {
            const statusLabel = getQueueStatusLabel(item.status);
            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 bg-surface/90 border border-border rounded-[10px] px-3 py-2.5 text-ink"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="font-semibold truncate">
                      {item.itemType === 'signature'
                        ? `Tanda Tangan · WO ${item.woNumber}`
                        : `${item.slot || 'Foto'} · WO ${item.woNumber}`}
                    </p>
                    <Badge
                      variant={
                        item.status === 'uploading'
                          ? 'neon-progress'
                          : item.status === 'error'
                            ? 'neon-danger'
                            : 'neon-pending'
                      }
                      dot={item.status === 'uploading'}
                      size="compact"
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                  <p className="text-ink-secondary tabular-nums">
                    {item.status === 'uploading'
                      ? 'Mengirim berkas ke server…'
                      : item.status === 'error'
                        ? `Gagal (${item.attempts}x): ${item.lastError || 'Coba ulang'}`
                        : 'Menunggu koneksi'}
                  </p>
                </div>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Hapus item antrean"
                  onClick={() => {
                    markDiscarded(item.id);
                    void discardQueuedUpload(item.id);
                  }}
                  className="text-ink-muted hover:text-status-cancel shrink-0"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                </Button>
              </div>
            );
          })}

          {syncSnapshot.reports.map((item) => {
            const statusLabel = getQueueStatusLabel(item.status);
            return (
              <div
                key={item.id}
                className="flex items-start justify-between gap-2 bg-surface/90 border border-border rounded-[10px] px-3 py-2.5 text-ink"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <p className="font-semibold truncate">
                      Laporan ({item.pResult}) · WO {item.woNumber}
                    </p>
                    <Badge
                      variant={
                        item.status === 'uploading'
                          ? 'neon-progress'
                          : item.status === 'error'
                            ? 'neon-danger'
                            : 'neon-pending'
                      }
                      dot={item.status === 'uploading'}
                      size="compact"
                    >
                      {statusLabel}
                    </Badge>
                  </div>
                  <p className="text-ink-secondary tabular-nums">
                    {item.status === 'uploading'
                      ? 'Mengirim laporan ke server…'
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
                  onClick={() => {
                    markDiscarded(item.id);
                    void discardQueuedReport(item.id);
                  }}
                  className="text-ink-muted hover:text-status-cancel shrink-0"
                >
                  <Trash2 className="w-4 h-4" strokeWidth={1.75} />
                </Button>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
