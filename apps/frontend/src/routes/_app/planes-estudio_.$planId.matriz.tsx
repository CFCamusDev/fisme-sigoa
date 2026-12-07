import { createFileRoute } from '@tanstack/react-router';
import { AlignmentMatrixPage } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/planes-estudio_/$planId/matriz')({
  beforeLoad: () => guardPermission('matriz.ver'),
  component: AlignmentMatrixRouteComponent,
});

function AlignmentMatrixRouteComponent() {
  const { planId } = Route.useParams();
  return <AlignmentMatrixPage studyPlanId={planId} />;
}
