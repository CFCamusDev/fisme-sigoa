import { createFileRoute } from '@tanstack/react-router';
import { DashboardPage } from '@/features/reportes';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/dashboard')({
  beforeLoad: () => guardPermission('reporte.ver', 'OWN'),
  component: DashboardRouteComponent,
});

function DashboardRouteComponent() {
  return <DashboardPage />;
}
