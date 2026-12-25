import { ArrowLeft, Info } from 'lucide-react';
import { StatusText } from '../StatusText';
import type { WorkOrderRow } from '../../types/app';
import { getInitials } from './chatUtils';

interface ChatHeaderProps {
  woId: string;
  workOrder: WorkOrderRow | null;
  counterpartName: string;
  isOnline: boolean;
  compact?: boolean;
  woStatusLabel?: string;
  woStatusClassName?: string;
  onBack?: () => void;
  onOpenWoInfo?: () => void;
}

export function ChatHeader({
  woId,
  workOrder,
  counterpartName,
  isOnline,
  compact = false,
  woStatusLabel,
  woStatusClassName,
  onBack,
  onOpenWoInfo,
}: ChatHeaderProps) {
  const woNumber = workOrder?.ticketCode || woId.slice(0, 8);
  const displayName = counterpartName || woNumber || 'Percakapan WO';
  const customerLabel = workOrder?.customerName?.trim() || '—';
  const areaLabel = workOrder?.area?.trim() || '—';
  const fatLabel = workOrder?.fatCode?.trim() || '—';
  const statusLabel = workOrder?.status?.trim() || '';
  const badgeLabel = woStatusLabel?.trim() || statusLabel;

  return (
    <header
      className={`bg-white border-b border-slate-200 shrink-0 ${
        compact ? 'pt-[env(safe-area-inset-top)]' : ''
      }`}
    >
      <div className="px-3 sm:px-4 pt-2.5 pb-1.5 flex items-center justify-between gap-2.5">
        <div className="min-w-0 flex items-center gap-2.5 flex-1">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={compact ? 'Tutup LiveChat' : 'Kembali ke daftar percakapan'}
              className={`${
                compact ? 'inline-flex' : 'inline-flex lg:hidden'
              } min-w-[40px] min-h-[40px] items-center justify-center rounded-full border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 shrink-0 cursor-pointer transition-colors`}
            >
              <ArrowLeft className="w-4 h-4" strokeWidth={1.9} />
            </button>
          )}

          <div className="relative shrink-0" aria-hidden="true">
            <div className="w-9 h-9 rounded-full bg-[#15233E] text-[#F1F5F9] inline-flex items-center justify-center text-[12px] font-semibold font-display">
              {getInitials(displayName)}
            </div>
            <span
              className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-white ${
                isOnline ? 'bg-emerald-500' : 'bg-slate-300'
              }`}
            />
          </div>

          <div className="min-w-0 flex-1">
            <h3 className="text-[14px] font-semibold font-display text-slate-900 truncate leading-tight">
              {displayName}
            </h3>
            <p className="text-[11.5px] mt-0.5 leading-tight">
              <span className={isOnline ? 'text-emerald-700 font-medium' : 'text-slate-600'}>
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </p>
          </div>
        </div>

        {onOpenWoInfo && (
          <button
            type="button"
            onClick={onOpenWoInfo}
            disabled={!workOrder}
            aria-label={
              workOrder
                ? `Lihat informasi Work Order ${workOrder.ticketCode}`
                : 'Informasi Work Order tidak tersedia'
            }
            className="min-w-[36px] min-h-[36px] sm:min-h-[38px] px-2 sm:px-3 border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed rounded-[10px] text-[12px] font-medium text-slate-700 inline-flex items-center justify-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            <Info className="w-4 h-4 text-[#2563EB] shrink-0" strokeWidth={1.85} />
            <span className="hidden sm:inline">Info WO</span>
          </button>
        )}
      </div>

      {/* Baris terpisah nomor WO & badge status agar nomor WO tidak pernah terpotong */}
      <div className="px-3 sm:px-4 pb-2 flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 min-w-0">
        <span
          data-testid="livechat-wo-number"
          className="font-mono text-[12px] font-semibold text-slate-700 tabular-nums break-words"
        >
          {woNumber}
        </span>

        {compact && badgeLabel && (
          <span
            data-testid="livechat-wo-status-badge"
            className={
              woStatusClassName
                ? `${woStatusClassName} chat-wo-status-badge-compact`
                : 'neon-badge chat-wo-status-badge-compact neon-neutral'
            }
          >
            {badgeLabel}
          </span>
        )}
      </div>

      {/* Strip satu baris konteks WO */}
      <div className="px-3 sm:px-4 py-1.5 border-t border-slate-100 bg-slate-50/80 flex items-center justify-between gap-2 min-w-0">
        <div className="flex items-center gap-1.5 text-[11.5px] text-slate-600 min-w-0 truncate">
          <span className="font-medium text-slate-800 truncate">{customerLabel}</span>
          <span className="text-slate-300 shrink-0" aria-hidden="true">·</span>
          <span className="truncate shrink-0 max-w-[110px] sm:max-w-[160px]">{areaLabel}</span>
          <span className="text-slate-300 shrink-0" aria-hidden="true">·</span>
          <span className="font-mono text-[11px] text-slate-600 tabular-nums shrink-0">
            FAT {fatLabel}
          </span>
        </div>
        {!compact && statusLabel && <StatusText status={statusLabel} />}
      </div>
    </header>
  );
}
