import { createFileRoute } from '@tanstack/react-router';
import { MyCoursesPage } from '@/features/academic';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/mis-cursos')({
  beforeLoad: () => guardPermission('academico.ver', 'OWN'),
  component: MyCoursesRouteComponent,
});

function MyCoursesRouteComponent() {
  return <MyCoursesPage />;
}
