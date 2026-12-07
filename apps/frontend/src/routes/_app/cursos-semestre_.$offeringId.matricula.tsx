import { createFileRoute } from '@tanstack/react-router';
import { EnrollmentsPage } from '@/features/academic';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/cursos-semestre_/$offeringId/matricula')({
  beforeLoad: () => guardPermission('academico.ver'),
  component: EnrollmentsRouteComponent,
});

function EnrollmentsRouteComponent() {
  const { offeringId } = Route.useParams();
  return <EnrollmentsPage offeringId={offeringId} />;
}
