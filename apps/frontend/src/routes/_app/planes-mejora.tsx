import { createFileRoute } from '@tanstack/react-router';
import { ImprovementPlansPage } from '@/features/improvement';
import { guardPermission } from '@/lib/permission-guard';

export const Route = createFileRoute('/_app/planes-mejora')({
  beforeLoad: () => guardPermission('plan_mejora.ver'),
  component: ImprovementPlansRouteComponent,
});

function ImprovementPlansRouteComponent() {
  return <ImprovementPlansPage />;
}
