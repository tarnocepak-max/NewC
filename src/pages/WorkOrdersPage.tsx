import { WorkOrderTable } from '../components/WorkOrderTable';

interface WorkOrdersPageProps {
  title?: string;
  forceCardLayout?: boolean;
}

export function WorkOrdersPage({
  title = 'Daftar Tiket WO',
  forceCardLayout = false,
}: WorkOrdersPageProps) {
  return (
    <WorkOrderTable
      title={title}
      defaultPageSize={25}
      exportPrefix="MoraJaws_TiketWO"
      forceCardLayout={forceCardLayout}
      defaultTodayActive
      enableEnterMotion
    />
  );
}
