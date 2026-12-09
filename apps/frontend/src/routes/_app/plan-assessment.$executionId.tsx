import { createFileRoute } from '@tanstack/react-router';
import { PlanAssessmentPage } from '@/features/measurement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/plan-assessment/$executionId')({
  beforeLoad: () => guardPermission('plan_assessment.ver'),
  component: PlanAssessmentRouteComponent,
});

function PlanAssessmentRouteComponent() {
  const { executionId } = Route.useParams();
  return <PlanAssessmentPage executionId={executionId} />;
}
