import { createFileRoute } from '@tanstack/react-router';
import { PendingReviewMeasurementsPage } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/mediciones-por-revisar')({
  beforeLoad: () => guardPermission('medicion.revisar', 'GLOBAL'),
  component: PendingReviewMeasurementsRouteComponent,
});

function PendingReviewMeasurementsRouteComponent() {
  return <PendingReviewMeasurementsPage />;
}
