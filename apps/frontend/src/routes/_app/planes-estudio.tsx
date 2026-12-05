import { createFileRoute } from '@tanstack/react-router';
import { StudyPlansPage } from '@/features/academic';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/planes-estudio')({
  beforeLoad: () => guardPermission('academico.ver'),
  component: StudyPlansRouteComponent,
});

function StudyPlansRouteComponent() {
  return <StudyPlansPage />;
}
