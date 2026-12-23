import { Calendar, Clock, Lock, RotateCcw, Tag, UserCheck } from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB } from '../../../lib/date';
import type { WorkOrderRow } from '../../../types/app';
import { formatClockTimer, getWoStatusMeta } from './woDetailUtils';

interface WoSummaryCardProps {
  order: WorkOrderRow;
  installerName: string;
  checkinStartIso: string | null;
  nowMs: number;
}

export function WoSummaryCard({
  order,
  installerName,
  checkinStartIso,
  nowMs,
}: WoSummaryCardProps) {
  const statusMeta = getWoStatusMeta(order);
  const mitraArea = [order.contractor, order.area].filter(Boolean).join(' · ');

  const infoItems: Array<{
    label: string;
    value: string;
    icon: typeof Calendar;
    mono?: boolean;
  }> = [
    ...(order.scheduledAt
      ? [{ label: 'Jadwal', value: formatDateWIB(order.scheduledAt), icon: Calendar, mono: true }]
      : []),
    ...(order.slotTime
      ? [{ label: 'Slot Waktu', value: order.slotTime, icon: Clock, mono: true }]
      : []),
    ...(order.serviceType
      ? [{ label: 'Kategori', value: order.serviceType, icon: Tag }]
      : []),
    ...(checkinStartIso
      ? [
          {
            label: 'Waktu Mulai',
            value: formatDateTimeWIB(checkinStartIso),
            icon: Clock,
            mono: true,
          },
        ]
      : []),
    {
      label: 'Teknisi',
      value: order.installer || installerName,
      icon: UserCheck,
    },
  ];

  return (
    <section
      aria-label="Informasi Work Order"
      className="rounded-2xl bg-white border border-[#E8DDFF] p-4 space-y-4"
    >
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <span
            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-bold ${statusMeta.className}`}
          >
            {statusMeta.label}
          </span>
          {statusMeta.revision && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#F5C2C2] bg-[#FEF2F2] text-[#BA1A1A] text-[11px] font-bold">
              <RotateCcw className="w-3 h-3" strokeWidth={2} />
              <span>Revisi</span>
            </span>
          )}
          {statusMeta.locked && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border border-[#E8DDFF] bg-[#FAF5FF] text-[#655C70] text-[11px] font-bold">
              <Lock className="w-3 h-3" strokeWidth={2} />
              <span>Terkunci</span>
            </span>
          )}
        </div>

        <div>
          <p className="font-mono text-[22px] sm:text-[26px] font-bold text-[#35105E] tracking-tight tabular-nums break-all leading-tight">
            {order.ticketCode}
          </p>
          {mitraArea && (
            <p className="text-[13px] font-medium text-[#655C70] mt-0.5">{mitraArea}</p>
          )}
        </div>
      </div>

      {/* Durasi Kerja Timer */}
      <div className="rounded-xl bg-[#FAF5FF] border border-[#E8DDFF] px-3.5 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold tracking-wide text-[#655C70]">DURASI KERJA</p>
          <p className="text-[12px] text-[#655C70] truncate">
            {checkinStartIso ? 'Berjalan sejak check-in' : 'Dimulai saat check-in foto rumah'}
          </p>
        </div>
        <p
          className={`font-mono text-[20px] sm:text-[22px] font-bold tabular-nums shrink-0 ${
            checkinStartIso ? 'text-[#7135B5]' : 'text-[#655C70]'
          }`}
        >
          {formatClockTimer(checkinStartIso, nowMs)}
        </p>
      </div>

      {/* Grid Info Work Order (field yang tidak ada di NewC disembunyikan) */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-1 border-t border-[#E8DDFF]">
        {infoItems.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="min-w-0 space-y-0.5 pt-2">
              <p className="text-[11px] font-medium text-[#655C70] flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 text-[#7135B5] shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
              </p>
              <p
                className={`text-[13px] font-semibold text-[#1F1638] break-words ${
                  item.mono ? 'font-mono tabular-nums' : ''
                }`}
              >
                {item.value}
              </p>
            </div>
          );
        })}
      </div>
    </section>
  );
}
