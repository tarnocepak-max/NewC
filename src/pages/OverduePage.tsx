import { useCallback, useState } from 'react';
import { WorkOrderTable } from '../components/WorkOrderTable';
import { RescheduleExcelPanel } from '../components/RescheduleExcelPanel';
import { Badge, SlidingTabs } from '../components/ui';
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
        <SlidingTabs<OverdueTab>
          ariaLabel="Tab modul Overdue"
          variant="underline"
          value={activeTab}
          onChange={setActiveTab}
          items={[
            { id: 'queue', label: 'Antrian Overdue' },
            { id: 'excel', label: 'Reschedule Excel' },
          ]}
        />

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
            <span>Jadwal lewat (WIB) dan belum done / cancelled / verifikasi (reschedule dinilai dari jadwal baru)</span>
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
