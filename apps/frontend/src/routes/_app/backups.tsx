import { createFileRoute } from '@tanstack/react-router';
import { BackupsPage } from '@/features/backups';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/backups')({
  beforeLoad: () => guardPermission('backup.descargar', 'GLOBAL'),
  component: BackupsRouteComponent,
});

function BackupsRouteComponent() {
  return <BackupsPage />;
}
