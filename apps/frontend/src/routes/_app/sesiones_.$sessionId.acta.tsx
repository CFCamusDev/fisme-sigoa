import { createFileRoute } from '@tanstack/react-router';
import { MinutesPage } from '@/features/minutes';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/sesiones_/$sessionId/acta')({
  beforeLoad: () => guardPermission('acta.ver'),
  component: SessionMinutesRouteComponent,
});

function SessionMinutesRouteComponent() {
  const { sessionId } = Route.useParams();
  return <MinutesPage sessionId={sessionId} />;
}
