import { createFileRoute } from '@tanstack/react-router';
import { CourseOfferingsPage } from '@/features/academic';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/cursos-semestre')({
  beforeLoad: () => guardPermission('academico.ver'),
  component: CourseOfferingsRouteComponent,
});

function CourseOfferingsRouteComponent() {
  return <CourseOfferingsPage />;
}
