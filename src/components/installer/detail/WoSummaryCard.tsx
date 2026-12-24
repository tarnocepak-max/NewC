import { Calendar, Clock, Lock, RotateCcw, Tag, UserCheck } from 'lucide-react';
import { formatDateTimeWIB, formatDateWIB } from '../../../lib/date';
import type { WorkOrderRow } from '../../../types/app';
import { Badge, Card } from '../../ui';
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
    <Card
      as="section"
      aria-label="Informasi Work Order"
      padding="md"
      radius="md"
      className="space-y-4"
    >
      <div className="space-y-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant={statusMeta.variant} dot={statusMeta.showDot} size="default">
            {statusMeta.label}
          </Badge>
          {statusMeta.revision && statusMeta.variant !== 'neon-revision' && (
            <Badge
              variant="neon-revision"
              size="default"
              dot
              icon={<RotateCcw className="w-3 h-3" strokeWidth={2} />}
            >
              Revisi
            </Badge>
          )}
          {statusMeta.locked && (
            <Badge
              variant="neon-neutral"
              size="default"
              icon={<Lock className="w-3 h-3" strokeWidth={2} />}
            >
              Terkunci
            </Badge>
          )}
        </div>

        <div>
          <p className="font-code text-[22px] sm:text-[26px] font-bold text-primary tracking-tight tabular-nums break-all leading-tight">
            {order.ticketCode}
          </p>
          {mitraArea && (
            <p className="text-[13px] font-medium text-ink-secondary mt-0.5">{mitraArea}</p>
          )}
        </div>
      </div>

      {/* Durasi Kerja Timer */}
      <div className="rounded-[14px] bg-secondary border border-border px-3.5 py-3 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-ink-secondary">Durasi Kerja</p>
          <p className="text-[12px] text-ink-muted truncate">
            {checkinStartIso ? 'Berjalan sejak check-in' : 'Dimulai saat check-in foto rumah'}
          </p>
        </div>
        <p
          className={`font-code text-[20px] sm:text-[22px] font-bold tabular-nums shrink-0 ${
            checkinStartIso ? 'text-primary' : 'text-ink-muted'
          }`}
        >
          {formatClockTimer(checkinStartIso, nowMs)}
        </p>
      </div>

      {/* Grid Info Work Order (field yang tidak ada di NewC disembunyikan) */}
      <div className="grid grid-cols-2 gap-x-4 gap-y-3 pt-1 border-t border-border">
        {infoItems.map((item) => {
          const Icon = item.icon;
          return (
            <div key={item.label} className="min-w-0 space-y-0.5 pt-2">
              <p className="text-[11px] font-medium text-ink-secondary flex items-center gap-1.5">
                <Icon className="w-3.5 h-3.5 text-primary shrink-0" strokeWidth={1.75} />
                <span>{item.label}</span>
              </p>
              <p
                className={`text-[13px] font-semibold text-ink break-words ${
                  item.mono ? 'font-code tabular-nums' : ''
                }`}
              >
                {item.value}
              </p>
            </div>
          );
        })}
      </div>
    </Card>
  );
}
