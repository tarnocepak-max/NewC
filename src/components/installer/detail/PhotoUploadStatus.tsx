import { AlertCircle, CheckCircle2, Clock, Loader2, RefreshCw } from 'lucide-react';
import type { CheckinEntry } from './WoCheckinCard';

export type PhotoUploadVisualStatus = 'uploading' | 'success' | 'error' | 'waiting';

export function resolvePhotoUploadStatus(entry: CheckinEntry): PhotoUploadVisualStatus {
  if (entry.source === 'remote') return 'success';
  if (entry.item.status === 'uploading') return 'uploading';
  if (entry.item.status === 'error') return 'error';
  return 'waiting';
}

export function getPhotoUploadStatusLabel(status: PhotoUploadVisualStatus): string {
  switch (status) {
    case 'uploading':
      return 'Mengunggah…';
    case 'success':
      return 'Berhasil';
    case 'error':
      return 'Gagal';
    case 'waiting':
    default:
      return 'Menunggu';
  }
}

export interface PhotoUploadStatusProps {
  entry: CheckinEntry;
  caption?: string;
  isOnline?: boolean;
  syncing?: boolean;
  onRetry?: () => void;
  compact?: boolean;
  className?: string;
}

export function PhotoUploadStatus({
  entry,
  caption,
  isOnline = true,
  syncing = false,
  onRetry,
  compact = false,
  className = '',
}: PhotoUploadStatusProps) {
  const status = resolvePhotoUploadStatus(entry);
  const label = getPhotoUploadStatusLabel(status);
  const errorText = entry.source === 'queue' ? entry.item.lastError : null;

  const toneClass =
    status === 'success'
      ? 'text-status-done'
      : status === 'uploading'
        ? 'text-primary'
        : status === 'error'
          ? 'text-status-cancel'
          : 'text-status-pending';

  return (
    <div
      className={`flex items-center justify-between gap-2 min-w-0 ${
        compact ? 'px-2 py-1 text-[10.5px]' : 'px-2.5 py-1.5 text-[11px]'
      } ${className}`}
    >
      <div className="min-w-0 flex items-center gap-1.5 flex-wrap">
        <span className={`inline-flex items-center gap-1 font-semibold shrink-0 ${toneClass}`}>
          {status === 'uploading' && (
            <Loader2 className="w-3 h-3 animate-spin motion-reduce:animate-none shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          {status === 'success' && (
            <CheckCircle2 className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          {status === 'error' && (
            <AlertCircle className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          {status === 'waiting' && (
            <Clock className="w-3 h-3 shrink-0" strokeWidth={2} aria-hidden="true" />
          )}
          <span>{label}</span>
        </span>
        {caption && (
          <>
            <span aria-hidden="true" className="text-border">
              ·
            </span>
            <span className="text-ink-secondary truncate tabular-nums">{caption}</span>
          </>
        )}
        {status === 'error' && errorText && !compact && (
          <span className="w-full text-[10.5px] text-status-cancel/90 truncate" title={errorText}>
            {errorText}
          </span>
        )}
      </div>

      {status === 'error' && onRetry && (
        <button
          type="button"
          disabled={!isOnline || syncing}
          onClick={(e) => {
            e.stopPropagation();
            onRetry();
          }}
          className="btn-press inline-flex items-center gap-1 shrink-0 min-h-[28px] px-2 rounded-[7px] border border-status-cancel-border bg-status-cancel-bg text-status-cancel text-[11px] font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          <RefreshCw
            className={`w-3 h-3 ${syncing ? 'animate-spin motion-reduce:animate-none' : ''}`}
            strokeWidth={2}
            aria-hidden="true"
          />
          <span>{syncing ? 'Mengirim…' : 'Coba Lagi'}</span>
        </button>
      )}
    </div>
  );
}
