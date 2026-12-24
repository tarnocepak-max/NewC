import { useCallback, useState } from 'react';
import { WorkOrderTable } from '../components/WorkOrderTable';
import { RescheduleExcelPanel } from '../components/RescheduleExcelPanel';
import { Badge } from '../components/ui';
import { formatOverdueDuration, getOverdueDaysWIB } from '../lib/date';
import type { WorkOrderRow } from '../types/app';

type OverdueTab = 'queue' | 'excel';

interface OverduePageProps {
  onNavigate?: (path: string) => void;
}

export function OverduePage({ onNavigate }: OverduePageProps) {
  const [activeTab, setActiveTab] = useState<OverdueTab>('queue');
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [overdueTotal, setOverdueTotal] = useState<number | null>(null);
  const [maxOverdueDays, setMaxOverdueDays] = useState(0);

  const handleDataLoaded = useCallback((rows: WorkOrderRow[], total: number) => {
    setOverdueTotal(total);
    let maxDays = 0;
    for (const row of rows) {
      const days = getOverdueDaysWIB(row.scheduledAt, row.status);
      if (days > maxDays) maxDays = days;
    }
    setMaxOverdueDays(maxDays);
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border">
        <nav aria-label="Tab modul Overdue" className="flex items-center gap-6">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`min-h-[44px] md:min-h-0 py-2.5 text-[13px] font-display font-semibold border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'queue'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Antrian Overdue
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('excel')}
            className={`min-h-[44px] md:min-h-0 py-2.5 text-[13px] font-display font-semibold border-b-2 whitespace-nowrap cursor-pointer ${
              activeTab === 'excel'
                ? 'border-primary text-primary'
                : 'border-transparent text-ink-muted hover:text-ink'
            }`}
          >
            Reschedule Excel
          </button>
        </nav>

        <div className="text-[12px] text-ink-secondary pb-2 tabular-nums">
          {overdueTotal !== null ? (
            <>
              <Badge variant="neon-danger" size="compact">
                {overdueTotal} tiket overdue
              </Badge>
              {maxOverdueDays > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>Terlama di halaman: {formatOverdueDuration(maxOverdueDays)}</span>
                </>
              )}
            </>
          ) : (
            <span>Jadwal lewat (WIB) dan belum approved / cancelled</span>
          )}
        </div>
      </div>

      {activeTab === 'queue' ? (
        <WorkOrderTable
          title="Antrian Overdue"
          defaultPageSize={25}
          exportPrefix="MoraJaws_Overdue"
          mode="overdue"
          enableReschedule
          refreshSignal={refreshSignal}
          onDataLoaded={handleDataLoaded}
          onNavigate={onNavigate}
        />
      ) : (
        <RescheduleExcelPanel
          onExecuted={() => setRefreshSignal((prev) => prev + 1)}
          onNavigate={onNavigate}
        />
      )}
    </div>
  );
}
