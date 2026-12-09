import { createFileRoute } from '@tanstack/react-router';
import { CoursesPage } from '@/features/academic';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/planes-estudio_/$planId/cursos')({
  beforeLoad: () => guardPermission('academico.ver'),
  component: CoursesRouteComponent,
});

function CoursesRouteComponent() {
  const { planId } = Route.useParams();
  return <CoursesPage studyPlanId={planId} />;
}
