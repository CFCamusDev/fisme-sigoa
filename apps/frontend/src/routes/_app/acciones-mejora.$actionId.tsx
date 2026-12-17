import { createFileRoute } from '@tanstack/react-router';
import { ImprovementActionDetailPage } from '@/features/improvement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/acciones-mejora/$actionId')({
  beforeLoad: () => guardPermission('accion_mejora.ver', 'OWN'),
  component: ImprovementActionDetailRouteComponent,
});

function ImprovementActionDetailRouteComponent() {
  const { actionId } = Route.useParams();
  return <ImprovementActionDetailPage actionId={actionId} />;
}
