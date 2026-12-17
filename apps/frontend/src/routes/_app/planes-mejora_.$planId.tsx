import { createFileRoute } from '@tanstack/react-router';
import { ImprovementPlanDetailPage } from '@/features/improvement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/planes-mejora_/$planId')({
  beforeLoad: () => guardPermission('plan_mejora.ver'),
  component: ImprovementPlanDetailRouteComponent,
});

function ImprovementPlanDetailRouteComponent() {
  const { planId } = Route.useParams();
  return <ImprovementPlanDetailPage planId={planId} />;
}
