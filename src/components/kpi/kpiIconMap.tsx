import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Layers,
  LoaderCircle,
  PauseCircle,
  UserCheck,
  UserMinus,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export interface KpiIconConfig {
  Icon: LucideIcon;
  iconBgClass: string;
  iconTextClass: string;
  valueTextClass: string;
}

export const kpiIconMap: Record<string, KpiIconConfig> = {
  total: {
    Icon: Layers,
    iconBgClass: 'bg-primary-soft/90 border-primary/20',
    iconTextClass: 'text-primary',
    valueTextClass: 'text-ink',
  },
  tugas: {
    Icon: Wrench,
    iconBgClass: 'bg-primary-soft/90 border-primary/20',
    iconTextClass: 'text-primary',
    valueTextClass: 'text-ink',
  },
  belum_assign: {
    Icon: UserMinus,
    iconBgClass: 'bg-status-pending-bg border-status-pending-border',
    iconTextClass: 'text-status-pending',
    valueTextClass: 'text-status-pending',
  },
  proses: {
    Icon: LoaderCircle,
    iconBgClass: 'bg-status-info-bg border-status-info-border',
    iconTextClass: 'text-status-info',
    valueTextClass: 'text-status-info',
  },
  verifikasi: {
    Icon: ClipboardCheck,
    iconBgClass: 'bg-status-pending-bg border-status-pending-border',
    iconTextClass: 'text-status-pending',
    valueTextClass: 'text-status-pending',
  },
  done: {
    Icon: CheckCircle2,
    iconBgClass: 'bg-status-done-bg border-status-done-border',
    iconTextClass: 'text-status-done',
    valueTextClass: 'text-status-done',
  },
  selesai: {
    Icon: CheckCircle2,
    iconBgClass: 'bg-status-done-bg border-status-done-border',
    iconTextClass: 'text-status-done',
    valueTextClass: 'text-status-done',
  },
  sisa: {
    Icon: Clock3,
    iconBgClass: 'bg-status-info-bg border-status-info-border',
    iconTextClass: 'text-status-info',
    valueTextClass: 'text-status-info',
  },
  revisi: {
    Icon: AlertTriangle,
    iconBgClass: 'bg-status-cancel-bg border-status-cancel-border',
    iconTextClass: 'text-status-cancel',
    valueTextClass: 'text-status-cancel',
  },
  pending: {
    Icon: PauseCircle,
    iconBgClass: 'bg-status-pending-bg border-status-pending-border',
    iconTextClass: 'text-status-pending',
    valueTextClass: 'text-status-pending',
  },
  belum_checkin: {
    Icon: UserCheck,
    iconBgClass: 'bg-status-cancel-bg border-status-cancel-border',
    iconTextClass: 'text-status-cancel',
    valueTextClass: 'text-status-cancel',
  },
  online: {
    Icon: Users,
    iconBgClass: 'bg-secondary border-lilac-soft/60',
    iconTextClass: 'text-primary',
    valueTextClass: 'text-primary',
  },
};

export function getKpiIconConfig(id: string): KpiIconConfig {
  return (
    kpiIconMap[id] ?? {
      Icon: Layers,
      iconBgClass: 'bg-secondary border-border',
      iconTextClass: 'text-ink-secondary',
      valueTextClass: 'text-ink',
    }
  );
}
